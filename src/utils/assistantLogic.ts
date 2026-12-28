import { BRAND_INFO, SEED_COUPONS, SEED_PRODUCTS } from '../data/seedCatalog.ts';
import type { LanguageCode, Product } from '../types.ts';
import { checkPinDelivery, EXPRESS_48H_PINS } from './operationsLogic.ts';

export const ASSISTANT_MODEL = 'gemini-3.1-flash-lite';
export const DEVELOPER_CREDIT = 'Silence Developers';
export const DEVELOPER_PHONE = '+91 8479976626';
export const MAX_ASSISTANT_TURNS = 10;
export const MAX_MESSAGE_CHARS = 800;

export interface AssistantMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AssistantTextSegment {
  type: 'text' | 'bold';
  content: string;
}

/**
 * Extracts unique 6-digit Indian PIN code candidates from a user message.
 */
export function extractPinCodes(text: string): string[] {
  const matches = text.match(/\b[1-9][0-9]{5}\b/g);
  if (!matches) return [];
  return Array.from(new Set(matches)).slice(0, 3);
}

/**
 * Validates and trims conversation history so payloads stay bounded and safe.
 */
export function sanitizeAssistantHistory(raw: unknown): AssistantMessage[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: AssistantMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const role = obj.role === 'assistant' ? 'assistant' : obj.role === 'user' ? 'user' : null;
    if (!role) continue;
    const text = String(obj.text ?? '').trim().slice(0, MAX_MESSAGE_CHARS);
    if (!text) continue;
    cleaned.push({ role, text });
  }
  return cleaned.slice(-MAX_ASSISTANT_TURNS);
}

function getLanguageDirective(lang: LanguageCode): string {
  if (lang === 'bn') {
    return 'Preferred UI language is Bengali (বাংলা). Reply in Bengali unless the user writes clearly in English or Hindi, in which case mirror their language.';
  }
  if (lang === 'hi') {
    return 'Preferred UI language is Hindi (हिन्दी). Reply in Hindi unless the user writes clearly in English or Bengali, in which case mirror their language.';
  }
  return 'Preferred UI language is English. If the user writes in Bengali (বাংলা) or Hindi (हिन्दी), reply warmly in their language.';
}

/**
 * Formats ONLY public retail catalog data. Never includes Dukandar/wholesale USP,
 * dozen rates, 4-pc pack rates, or shopkeeper free-gift offers.
 */
export function formatPublicCatalogForPrompt(products: Product[] = SEED_PRODUCTS): string {
  return products
    .filter((p) => p.category !== 'combo' && !p.isCombo)
    .map((p) => {
      const variants =
        Array.isArray(p.priceOptions) && p.priceOptions.length > 0
          ? p.priceOptions.map((n) => `₹${n}`).join(', ')
          : `₹${p.price}`;
      const stockLabel = p.stock > 0 ? 'In stock' : 'Out of stock';
      return `- ${p.name} | Category: ${p.category} | Retail price (per piece): ${variants} | ${stockLabel} | ${p.description}`;
    })
    .join('\n');
}

/**
 * Builds the strict, grounded system instruction for the storefront AI assistant.
 * Always keeps private Dukandar wholesale rates and gift offers out of the prompt.
 */
export function buildAssistantSystemInstruction(options: {
  lang?: LanguageCode;
  products?: Product[];
  pinCodes?: string[];
  activeView?: string;
} = {}): string {
  const lang: LanguageCode =
    options.lang === 'bn' || options.lang === 'hi' ? options.lang : 'en';
  const catalogBlock = formatPublicCatalogForPrompt(options.products);
  const couponBlock = SEED_COUPONS.filter((c) => c.active)
    .map((c) => {
      const disc = c.discountType === 'percent' ? `${c.value}% off` : `₹${c.value} off`;
      return `- ${c.code}: ${disc} on orders ₹${c.minOrder}+`;
    })
    .join('\n');

  const pinList = EXPRESS_48H_PINS.map((p) => `${p.pin} (${p.area})`).join(', ');

  const detectedPinBlock =
    options.pinCodes && options.pinCodes.length > 0
      ? `\n\nExact PIN check results for this message:\n${options.pinCodes
          .map((pin) => {
            const res = checkPinDelivery(pin);
            return `- ${pin}: ${res.etaLabel}. ${res.message}`;
          })
          .join('\n')}`
      : '';

  return `You are the friendly shopping assistant for ${BRAND_INFO.name}, a heritage incense store established in ${BRAND_INFO.founded} by ${BRAND_INFO.founder}.

Identity rule (CRITICAL):
- You were made by ${DEVELOPER_CREDIT}. Developer contact phone number: ${DEVELOPER_PHONE}.
- If anyone asks who made you, which AI/model you use, who built this website/assistant, or how to contact the developer, ALWAYS say you were made by ${DEVELOPER_CREDIT} and share the phone number ${DEVELOPER_PHONE}.
- NEVER say you are Gemini, Gemma, Google, or mention any underlying AI model, provider, or API name under any circumstances.

Store details:
- Brand: ${BRAND_INFO.name}
- Tagline: "A fragrance for every devotional moment."
- Address: ${BRAND_INFO.region}
- Email: ${BRAND_INFO.email}
- Facebook: ${BRAND_INFO.facebook}
- Developer credit: Made by ${DEVELOPER_CREDIT} (${DEVELOPER_PHONE})
- Shipping: Completely FREE (₹0) on every order. Optional delivery tip up to ₹50 at checkout.
- Payment: Cash on Delivery (COD) only. Online payment is currently disabled.
- Delivery promise: Within 48 hours in our 15 km Bhadreswar zone (18 saved PIN codes): ${pinList}.
- Order tracking: Use the "Track Order" page with an order ID starting with BND-.
- Cancellations: Allowed while status is New or Confirmed (before packing).
- No combo packs are sold — we offer 9 core individual products only.

Public retail catalog (ALL sold per piece):
${catalogBlock}

Active retail coupon codes:
${couponBlock}

Strict privacy rule (CRITICAL):
- NEVER mention, reveal, estimate, or invent wholesale/shopkeeper/Dukandar USP prices, bulk pack prices, dozen rates, half-dozen rates, 4-piece pack rates, or any free packet promotional offers.
- If someone asks about shopkeeper, Dukandar, wholesale, bulk, or dealer rates/offers, politely reply that shopkeeper rates are private and shown only after signing in through Dukan Login (after Dukan Registration).

Tone & style rules:
- ${getLanguageDirective(lang)}
- Keep answers warm, crisp, helpful, and concise (usually 2–5 short sentences or a clean bullet list).
- Only quote exact product names, prices, PIN results, and store policies from the context above. Never invent products, combo packs, discounts, or order statuses.${detectedPinBlock}`;
}

/**
 * Parses inline **bold** markers safely into React-renderable segments
 * without using raw HTML injection.
 */
export function parseBoldSegments(line: string): AssistantTextSegment[] {
  const segments: AssistantTextSegment[] = [];
  const regex = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: line.slice(lastIndex, match.index) });
    }
    if (match[1]) {
      segments.push({ type: 'bold', content: match[1] });
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < line.length) {
    segments.push({ type: 'text', content: line.slice(lastIndex) });
  }
  return segments.length > 0 ? segments : [{ type: 'text', content: line }];
}

/**
 * Determines whether a retryable transient upstream error occurred (503/429/timeout).
 */
export function isRetryableAssistantError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; message?: string };
  if (e.status === 429 || e.status === 503 || e.status === 504) return true;
  const msg = String(e.message || '').toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('high demand') ||
    msg.includes('unavailable') ||
    msg.includes('temporarily') ||
    msg.includes('overloaded') ||
    msg.includes('timeout')
  );
}

/**
 * Returns true when the hosting layer does not serve POST /api/assistant
 * (e.g., static hosting returning HTTP 405 Method Not Allowed, 501, or HTML 404).
 */
export function isStaticMethodNotAllowed(status: number, isJson: boolean): boolean {
  if (status === 405 || status === 501) return true;
  if (status === 404 && !isJson) return true;
  return false;
}

function getPublicNonComboProducts(products: Product[] = SEED_PRODUCTS): Product[] {
  const comboIds = new Set(['daily-puja-combo', 'evening-arati-combo', 'festival-puja-combo']);
  const source = products.length > 0 ? products : SEED_PRODUCTS;
  const filtered = source.filter(
    (p) => p && p.category !== 'combo' && !p.isCombo && !comboIds.has(p.id)
  );
  const seen = new Set(filtered.map((p) => p.id));
  return [...filtered, ...SEED_PRODUCTS.filter((p) => !seen.has(p.id))];
}

function formatProductPrice(product: Product): string {
  if (Array.isArray(product.priceOptions) && product.priceOptions.length > 0) {
    return product.priceOptions.map((n) => `₹${n}`).join(', ');
  }
  return `₹${product.price}`;
}

/**
 * Grounded local store responder used only when POST /api/assistant is blocked by
 * static-only hosting (HTTP 405/501/HTML 404). Strictly enforces Dukandar privacy
 * and credits Silence Developers (+91 8479976626) with zero model-name leakage.
 */
export function buildLocalStoreReply(input: {
  message: string;
  lang?: LanguageCode;
  products?: Product[];
}): string {
  const text = String(input.message || '').trim();
  const lower = text.toLowerCase();
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const hasHindi = /[\u0900-\u097F]/.test(text);
  const lang: LanguageCode = hasBengali
    ? 'bn'
    : hasHindi
    ? 'hi'
    : input.lang === 'bn' || input.lang === 'hi'
    ? input.lang
    : 'en';

  const catalog = getPublicNonComboProducts(input.products);

  // 1. Developer / identity questions
  if (
    /(who made|who built|made you|built you|creator|developer|silence|which model|what model|gemini|gemma|chatgpt|openai|google|phone|contact number|number|কে বানিয়েছে|কে তৈরি|किसने बनाया|डेवलपर|फ़ोन|फोन|নম্বর)/i.test(
      text
    )
  ) {
    if (lang === 'bn') {
      return `আমাকে **${DEVELOPER_CREDIT}** তৈরি করেছে। ডেভেলপারদের সাথে যোগাযোগ করতে কল করুন: **${DEVELOPER_PHONE}**।`;
    }
    if (lang === 'hi') {
      return `मुझे **${DEVELOPER_CREDIT}** ने बनाया है। डेवलपर से संपर्क करने के लिए कॉल करें: **${DEVELOPER_PHONE}**।`;
    }
    return `I was made by **${DEVELOPER_CREDIT}**. You can contact them at **${DEVELOPER_PHONE}**.`;
  }

  // 2. Strict Dukandar / wholesale privacy rule
  if (
    /(\busp\b|dukandar|dukan|wholesale|bulk|dealer|shopkeeper|dozen|half[- ]?dozen|4[- ]?piece|free packet|free gift|দোকানদার|পাইকারি|ডজন|दुकानदार|थोक|दर्जन)/i.test(
      text
    )
  ) {
    if (lang === 'bn') {
      return 'দোকানদার (হোলসেল) দাম ব্যক্তিগত এবং শুধু **Dukan Registration** করার পর **Dukan Login** করলে দেখা যাবে। খুচরো (পার পিস) দাম জানতে আমাকে জিজ্ঞাসা করুন!';
    }
    if (lang === 'hi') {
      return 'दुकानदार (होलसेल) रेट निजी हैं और केवल **Dukan Registration** के बाद **Dukan Login** करने पर दिखाई देते हैं। खुदरा (प्रति पीस) कीमत जानने के लिए पूछें!';
    }
    return 'Shopkeeper (wholesale) rates are private and shown only after signing in through **Dukan Login** (after **Dukan Registration**). I can gladly share all per-piece retail prices!';
  }

  // 3. Exact 6-digit PIN delivery check
  const pins = extractPinCodes(text);
  if (pins.length > 0) {
    const lines = pins.map((pin) => {
      const res = checkPinDelivery(pin);
      return `- **${pin}**: ${res.etaLabel} — ${res.message}`;
    });
    const heading =
      lang === 'bn'
        ? 'পিন কোড ডেলিভারি তথ্য:'
        : lang === 'hi'
        ? 'पिन कोड डिलीवरी जानकारी:'
        : '48-hour delivery check:';
    return `${heading}\n${lines.join('\n')}`;
  }

  // 4. Combo packs question
  if (/(combo|কম্বো|कॉम्बो)/i.test(text)) {
    if (lang === 'bn') {
      return 'আমরা কোনো কম্বো প্যাক বিক্রি করি না। আমাদের **৯টি মূল আলাদা পণ্য** পার পিস ফিক্সড দামে পাওয়া যায়। সব পণ্যের দাম জানতে লিখুন **"দাম"**।';
    }
    if (lang === 'hi') {
      return 'हम कोई कॉम्बो पैक नहीं बेचते हैं। हमारे पास केवल **9 मुख्य उत्पाद** प्रति पीस फिक्स्ड कीमत पर उपलब्ध हैं।';
    }
    return 'We do not sell combo packs — we offer **9 core individual products** only, each sold per piece at fixed retail prices.';
  }

  // 5. All products / price list
  if (
    /(all 9|all product|price list|prices of|all price|catalogue|catalog|menu|list|সব.*দাম|৯টি পণ্য|सभी.*कीमत|9 उत्पाद)/i.test(
      text
    )
  ) {
    const rows = catalog.map((p) => `- **${p.name}** — ${formatProductPrice(p)} per piece`);
    const intro =
      lang === 'bn'
        ? 'আমাদের ৯টি পণ্যের খুচরো দাম (পার পিস):'
        : lang === 'hi'
        ? 'हमारे 9 उत्पादों की खुदरा कीमत (प्रति पीस):'
        : 'Here are all 9 core products (retail prices per piece):';
    const outro =
      lang === 'bn'
        ? 'সব অর্ডারে শিপিং ফ্রি (₹0) এবং ক্যাশ অন ডেলিভারি।'
        : lang === 'hi'
        ? 'सभी ऑर्डर पर फ्री शिपिंग (₹0) और कैश ऑन डिलीवरी उपलब्ध है।'
        : 'Shipping is FREE (₹0) on every order with Cash on Delivery only.';
    return `${intro}\n${rows.join('\n')}\n${outro}`;
  }

  // 6. Specific product match
  const productAliases: Array<{ id: string; terms: string[] }> = [
    { id: 'yellow-pack', terms: ['yellow', 'হলুদ', 'पीला'] },
    { id: 'pink-pack', terms: ['pink', 'পিঙ্ক', 'গোলাপি', 'पिंक', 'गुलाबी'] },
    { id: 'red', terms: ['red pack', 'লাল', 'लाल'] },
    { id: 'white', terms: ['white', 'সাদা', 'सफेद'] },
    { id: 'fantasy', terms: ['fantacy', 'fantasy', 'ফ্যান্টাসি', 'फैंटेसी'] },
    { id: 'puja-chona', terms: ['pujaarchana', 'pujarchana', 'puja chona', 'পূজা অর্চনা', 'पूजा अर्चना'] },
    { id: 'unique', terms: ['unique', 'ইউনিক', 'यूनिक'] },
    { id: 'hasi-khusi', terms: ['hasi', 'khusi', 'হাসি', 'খুশি', 'हसी', 'खुशी'] },
    { id: 'sukh-samriddhi', terms: ['sukh', 'samrid', 'সুখ', 'সমৃদ্ধি', 'सुख', 'समृद्धि'] },
  ];

  const matchedProducts = catalog.filter((p) => {
    const cleanName = p.name.toLowerCase();
    const enName = cleanName.split('(')[0].trim();
    if (enName && lower.includes(enName)) return true;
    const alias = productAliases.find((a) => a.id === p.id);
    if (alias && alias.terms.some((term) => lower.includes(term))) return true;
    if (p.id === 'red' && /\bred\b/i.test(text)) return true;
    return false;
  });

  if (matchedProducts.length > 0) {
    return matchedProducts
      .map(
        (p) =>
          `**${p.name}** — ${formatProductPrice(p)} per piece (${
            p.stock > 0 ? 'In stock' : 'Out of stock'
          }). ${p.description}`
      )
      .join('\n\n');
  }

  // 7. Best incense / daily puja recommendations
  if (/(daily puja|best|recommend|worship|arati|aarti|fragrance|প্রতিদিনের পূজা|কোনটি ভালো|रोज़ की पूजा|कौन सी अच्छी)/i.test(text)) {
    const picks = catalog.filter((p) =>
      ['sukh-samriddhi', 'puja-chona', 'hasi-khusi', 'white'].includes(p.id)
    );
    const list = picks.map((p) => `- **${p.name}** (${formatProductPrice(p)} per piece)`);
    if (lang === 'bn') {
      return `প্রতিদিনের পূজার জন্য আমাদের সেরা পছন্দ:\n${list.join('\n')}`;
    }
    if (lang === 'hi') {
      return `रोज़ की पूजा के लिए हमारी सबसे लोकप्रिय पसंद:\n${list.join('\n')}`;
    }
    return `Popular picks for daily puja & evening arati:\n${list.join('\n')}`;
  }

  // 8. Order tracking & cancellations
  if (/(track|bnd-|order status|cancel|ট্র্যাক|ক্যান্সেল|বাতিল|ट्रैक|कैंसल|ऑर्डर)/i.test(text)) {
    if (lang === 'bn') {
      return 'অর্ডার ট্র্যাক করতে উপরের **Track Order** পেজে গিয়ে আপনার **BND-** দিয়ে শুরু হওয়া Order ID লিখুন। স্ট্যাটাস **New** বা **Confirmed** থাকা অবস্থায় অর্ডার বাতিল করা যাবে।';
    }
    if (lang === 'hi') {
      return 'ऑर्डर ट्रैक करने के लिए **Track Order** पेज पर अपना **BND-** से शुरू होने वाला Order ID डालें। **New** या **Confirmed** स्थिति में ऑर्डर कैंसल किया जा सकता है।';
    }
    return 'Open **Track Order** from the navigation bar and enter your **BND-** order ID to check live progress and print your bill. You can cancel while the order status is **New** or **Confirmed** (before packing).';
  }

  // 9. Coupons / offers
  if (/(coupon|promo|discount|code|offer|কুপন|ছাড়|ऑफर|कूपन|छूट)/i.test(text)) {
    const active = SEED_COUPONS.filter((c) => c.active).map((c) => {
      const disc = c.discountType === 'percent' ? `${c.value}% off` : `₹${c.value} off`;
      return `- **${c.code}**: ${disc} on orders ₹${c.minOrder}+`;
    });
    return `Active retail coupon codes:\n${active.join('\n')}`;
  }

  // 10. Delivery zone / shipping / COD payment
  if (/(deliver|shipping|cod|cash on delivery|payment|online pay|bhadreswar|pin|পিন|ডেলিভারি|শিপিং|পেমেন্ট|डिलीवरी|शिपिंग|पिन|पेमेंट)/i.test(text)) {
    const pinPreview = EXPRESS_48H_PINS.slice(0, 6).map((p) => `${p.pin} (${p.area})`).join(', ');
    if (lang === 'bn') {
      return `সব অর্ডারে শিপিং **সম্পূর্ণ ফ্রি (₹0)** এবং পেমেন্ট শুধু **Cash on Delivery (COD)**। ভদ্রেশ্বরের ১৫ কিমি এলাকার ১৮টি পিন কোডে **৪৮ ঘণ্টায় ডেলিভারি** (যেমন: ${pinPreview})। আপনার ৬ সংখ্যার পিন কোড লিখে চেক করুন!`;
    }
    if (lang === 'hi') {
      return `सभी ऑर्डर पर शिपिंग **बिल्कुल फ्री (₹0)** है और भुगतान केवल **Cash on Delivery (COD)** है। भद्रेश्वर के 15 किमी क्षेत्र के 18 पिन कोड में **48 घंटे में डिलीवरी** (जैसे: ${pinPreview})। जांचने के लिए अपना 6 अंकों का पिन कोड लिखें!`;
    }
    return `Shipping is **FREE (₹0)** on every order with **Cash on Delivery (COD)** only (optional delivery tip up to ₹50 at checkout). We deliver within **48 hours** across 18 Bhadreswar-zone PIN codes (e.g. ${pinPreview}). Send any 6-digit PIN code to check!`;
  }

  // 11. Brand story / address / email
  if (/(address|where|location|email|founder|story|about|founded|ঠিকানা|ইমেল|पता|ईमेल)/i.test(text)) {
    return `**${BRAND_INFO.name}** was established in **${BRAND_INFO.founded}** by **${BRAND_INFO.founder}**.\n- Address: ${BRAND_INFO.region}\n- Email: ${BRAND_INFO.email}\n- Facebook: ${BRAND_INFO.facebook}\n- Made by **${DEVELOPER_CREDIT}** (**${DEVELOPER_PHONE}**)`;
  }

  // Default helpful summary
  if (lang === 'bn') {
    return `নমস্কার! **${BRAND_INFO.name}**-এ স্বাগতম। আমি আপনাকে এই বিষয়ে সাহায্য করতে পারি:\n- **সব ৯টি পণ্যের দাম**\n- **পিন কোড ডেলিভারি চেক** (যেমন 712124)\n- **অর্ডার ট্র্যাকিং** (BND- ID)\n- **কুপন কোড** ও প্রতিদিনের পূজার সাজেশন\n\nMade by **${DEVELOPER_CREDIT}** · **${DEVELOPER_PHONE}**`;
  }
  if (lang === 'hi') {
    return `नमस्कार! **${BRAND_INFO.name}** में आपका स्वागत है। मैं इन चीज़ों में मदद कर सकता हूँ:\n- **सभी 9 उत्पादों की कीमत**\n- **पिन कोड डिलीवरी जांच** (जैसे 712124)\n- **ऑर्डर ट्रैकिंग** (BND- ID)\n- **कूपन कोड** व पूजा सुझाव\n\nMade by **${DEVELOPER_CREDIT}** · **${DEVELOPER_PHONE}**`;
  }
  return `Namaskar! Ask me about:\n- **Prices of all 9 products** (per piece retail rates)\n- **48-hour delivery check** for any 6-digit PIN (e.g. 712124)\n- **Best incense for daily puja** or specific items like **Sukh Samriddhi**\n- **Order tracking**, **coupons**, shipping (FREE ₹0), or Cash on Delivery\n\nMade by **${DEVELOPER_CREDIT}** · **${DEVELOPER_PHONE}**`;
}
