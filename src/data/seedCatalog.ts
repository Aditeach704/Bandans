import type { Coupon, Product } from '../types';

export const SEED_PRODUCTS: Product[] = [
  {
    id: 'yellow-pack',
    name: 'Yellow Pack (হলুদ প্যাকেট)',
    category: 'dhoop',
    price: 10,
    priceOptions: [10, 20, 30, 50],
    pack: 'Per piece',
    description:
      "Bandana's® Sugandhi Dhoop in the signature yellow wrapper. Available in ₹10, ₹20, ₹30, and ₹50 per piece.",
    image: '/images/products/yellow-pack.jpg',
    stock: 100,
  },
  {
    id: 'pink-pack',
    name: 'Pink Pack (পিঙ্ক প্যাকেট)',
    category: 'dhuno',
    price: 10,
    pack: 'Per piece',
    description:
      "Bandana's® aromatic pink pack incense sticks. Sold at ₹10 per piece for everyday worship.",
    image: '/images/products/pink-pack.jpg',
    stock: 100,
  },
  {
    id: 'red',
    name: 'Red Pack (লাল প্যাকেট)',
    category: 'agarbatti',
    price: 10,
    priceOptions: [10, 20],
    pack: 'Per piece',
    description:
      "Classic Bandana's® incense sticks in the red wrapper. Available in ₹10 and ₹20 per piece.",
    image: '/images/products/red-pack.jpg',
    stock: 100,
  },
  {
    id: 'white',
    name: 'White Pack (সাদা প্যাকেট)',
    category: 'agarbatti',
    price: 5,
    pack: 'Per piece',
    description:
      'Everyday white paper-wrapped incense roll. Sold at ₹5 per piece for daily prayers.',
    image: '/images/products/white-pack.jpg',
    stock: 100,
  },
  {
    id: 'fantasy',
    name: 'Fantacy (ফ্যান্টাসি)',
    category: 'agarbatti',
    price: 40,
    pack: 'Per piece',
    description:
      "Bandana's® Fantacy premium incense sticks with a rich, lingering aroma. Sold at ₹40 per piece.",
    image: '/images/products/fantasy.jpg',
    stock: 100,
  },
  {
    id: 'puja-chona',
    name: 'Pujaarchana (পূজা অর্চনা)',
    category: 'puja',
    price: 20,
    pack: 'Per piece',
    description:
      "Bandana's® 5 in 1 Pujaarchana agarbatti box crafted for daily worship and auspicious rituals. ₹20 per piece.",
    image: '/images/products/puja-chona.jpg',
    stock: 100,
  },
  {
    id: 'unique',
    name: 'Unique (ইউনিক)',
    category: 'agarbatti',
    price: 5,
    pack: 'Per piece',
    description:
      "Bandana's® Unique incense sticks for lasting household fragrance. Sold at ₹5 per piece.",
    image: '/images/products/unique.png',
    stock: 100,
  },
  {
    id: 'hasi-khusi',
    name: 'Hasi Khusi (হাসি খুশি)',
    category: 'agarbatti',
    price: 10,
    pack: 'Per piece',
    description:
      "Bandana's® Hasi Khusi Special Agarbatti for everyday worship and fresh home fragrance. Sold at ₹10 per piece.",
    image: '/assets/aistudio/Hasi_Khusi_df813733.jpg',
    stock: 100,
  },
  {
    id: 'sukh-samriddhi',
    name: 'Sukh Samriddhi (সুখ সমৃদ্ধি)',
    category: 'agarbatti',
    price: 20,
    pack: 'Per piece',
    description:
      "Bandana's® Sukh Samridhi 5 in 1 premium incense sticks for home rituals and prayers. Sold at ₹20 per piece.",
    image: '/images/products/sukh-samriddhi.png',
    stock: 100,
  },
  {
    id: 'daily-puja-combo',
    name: 'Daily Puja Combo (দৈনিক পূজা কম্বো)',
    category: 'combo',
    price: 40,
    pack: 'Combo (4 packs)',
    description:
      "Complete everyday worship bundle saving you time and money. Includes White Pack, Red Pack (₹10), Yellow Pack (₹10), and Pujaarchana.",
    image: '/images/products/puja-chona.jpg',
    stock: 60,
    isCombo: true,
    bundleItems: 'White Pack + Red Pack (₹10) + Yellow Pack (₹10) + Pujaarchana',
  },
  {
    id: 'evening-arati-combo',
    name: 'Evening Arati Combo (সন্ধ্যা আরতি কম্বো)',
    category: 'combo',
    price: 55,
    pack: 'Combo (4 packs)',
    description:
      "Curated evening ritual pack with rich, lingering fragrance. Includes Yellow Pack (₹20), Pink Pack, Hasi Khusi, and Unique.",
    image: '/images/products/yellow-pack.jpg',
    stock: 50,
    isCombo: true,
    bundleItems: 'Yellow Pack (₹20) + Pink Pack + Hasi Khusi + Unique',
  },
  {
    id: 'festival-puja-combo',
    name: 'Durga Puja & Festival Combo (উৎসব কম্বো)',
    category: 'combo',
    price: 110,
    pack: 'Combo (6 packs)',
    description:
      "Grand festival celebration pack for Durga Puja, Diwali, and family rituals. Includes Fantacy, Sukh Samriddhi, Pujaarchana, Yellow Pack (₹20), Red Pack (₹10), and Pink Pack.",
    image: '/images/products/sukh-samriddhi.png',
    stock: 40,
    isCombo: true,
    bundleItems: 'Fantacy + Sukh Samriddhi + Pujaarchana + Yellow (₹20) + Red (₹10) + Pink',
  },
];

export const SEED_COUPONS: Coupon[] = [
  {
    code: 'PUJA10',
    title: '10% off Puja orders ₹50+',
    discountType: 'percent',
    value: 10,
    minOrder: 50,
    active: true,
  },
  {
    code: 'FESTIVAL20',
    title: '₹20 off festival orders ₹120+',
    discountType: 'flat',
    value: 20,
    minOrder: 120,
    active: true,
  },
];

export const CATEGORY_LABELS: Record<string, string> = {
  all: 'All',
  agarbatti: 'Agarbatti',
  dhoop: 'Dhoop',
  dhuno: 'Dhuno',
  puja: 'Puja',
  combo: 'Combo Packs',
};

export const ORDER_STATUS_OPTIONS = [
  'New',
  'Confirmed',
  'Packed',
  'Out for delivery',
  'Delivered',
  'Cancelled',
] as const;

export const PAYMENT_STATUS_OPTIONS = [
  'Pending',
  'Paid',
  'Failed',
  'Refunded',
] as const;

export const BRAND_INFO = {
  name: "Bandana's® Agarbatti",
  wordmark: "Bandana's®",
  founded: 1994,
  founder: 'Madan Mohan Ghatak',
  region: '8/2 Sarkar Para Lane, Bhadreswar, Hooghly · Near Malgudam',
  email: 'bandanasugandhidhup@gmail.com',
  facebook: 'Bandana Sugandhi Agarbatti',
  devCredit: 'Made by Silence Devs',
  devPhone: '+91 6290514708',
  freeShippingThreshold: 0,
  flatShippingFee: 0,
};

export const FAQ_ITEMS = [
  {
    q: 'Are all products sold per piece?',
    a: 'Yes. Every agarbatti, dhoop, dhuno, and puja item is sold directly per piece (পার পিস) at honest fixed prices in Indian Rupees.',
  },
  {
    q: 'How do I place an order?',
    a: 'Sign up or log in (no email verification needed), add products to your bag, open checkout, confirm your locked account details, enter your 6-digit PIN delivery address, and place your order with Cash on Delivery.',
  },
  {
    q: 'What payment methods are accepted?',
    a: 'Orders are currently accepted with Cash on Delivery only. Online payment is disabled at this time.',
  },
  {
    q: 'How do product reviews work?',
    a: 'Every signed-in shopper can rate and review products. Verified Buyer badges appear automatically when an account has ordered that product, and new reviews stream live to everyone.',
  },
  {
    q: 'How much is shipping?',
    a: 'All shipping is completely free (₹0) on every order. If you wish, you may optionally add a delivery tip up to ₹50 at checkout.',
  },
  {
    q: 'How do Dukandar (Shopkeeper) accounts get USP pricing?',
    a: 'Choose Dukan Registration in the login/signup section. Once signed in through Dukan Login, every product automatically shows USP shopkeeper prices instead of MRP.',
  },
  {
    q: 'How fast is delivery?',
    a: 'All orders are packed promptly and delivered within 48 hours with free shipping (₹0).',
  },
  {
    q: 'Can I cancel my order?',
    a: 'Yes. You can cancel your order from Account → My Orders or Track Order while its status is New or Confirmed (before it is packed).',
  },
  {
    q: 'How can I track an order?',
    a: 'Visit Track Order in the navigation bar and enter your order ID (starting with BND-) to see the current fulfillment stage, payment status, and printable bill.',
  },
];
