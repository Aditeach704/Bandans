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
