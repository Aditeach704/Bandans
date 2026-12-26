import type { Product } from '../types';

export const SEED_PRODUCTS: Product[] = [
  {
    id: 'yellow-pack',
    name: 'Yellow Pack (হলুদ প্যাকেট)',
    category: 'dhoop',
    price: 10,
    priceOptions: [10, 20, 30, 50],
    pack: 'Per piece',
    description:
      'Bandana Sugandhi Dhoop in the signature yellow wrapper. Available in ₹10, ₹20, ₹30, and ₹50 per piece.',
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
      "Bandana's Dhuna Dhop incense sticks in the pink pack. Sold at ₹10 per piece for everyday worship.",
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
      'Classic Bandana incense sticks in the red wrapper. Available in ₹10 and ₹20 per piece.',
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
      "Bandana's Fantacy premium incense sticks with a rich, lingering aroma. Sold at ₹40 per piece.",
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
      "Bandana's 5 in 1 Pujaarchana agarbatti box crafted for daily worship and auspicious rituals. ₹20 per piece.",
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
      "Bandana's Unique incense sticks for lasting household fragrance. Sold at ₹5 per piece.",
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
    id: 'dhuno',
    name: 'Dhuno',
    category: 'dhuno',
    price: 48,
    pack: 'Per piece',
    description: 'Traditional aromatic dhuno resin for evening arati, puja, and purifying home rituals.',
    image: '',
    stock: 100,
  },
  {
    id: 'lendi-hybrid',
    name: 'Lendi Hybrid',
    category: 'agarbatti',
    price: 50,
    pack: 'Per piece',
    description: "A classic Bandana's® incense selection known for its steady burn and familiar aroma.",
    image: '',
    stock: 100,
  },
  {
    id: 'anjali',
    name: 'Anjali',
    category: 'agarbatti',
    price: 10,
    pack: 'Per piece',
    description: 'A compact, accessible pack crafted for daily morning and evening worship.',
    image: '',
    stock: 100,
  },
  {
    id: 'normal-dhoop',
    name: 'Normal Dhoop',
    category: 'dhoop',
    price: 20,
    pack: 'Per piece',
    description: 'Everyday aromatic dhoop for home shrines, courtyards, and daily worship.',
    image: '',
    stock: 100,
  },
  {
    id: 'height',
    name: 'Height',
    category: 'agarbatti',
    price: 50,
    pack: 'Per piece',
    description: "Classic agarbatti selection from the Bandana's® catalogue with an even, lasting burn.",
    image: '',
    stock: 100,
  },
];

export const CATEGORY_LABELS: Record<string, string> = {
  all: 'All',
  agarbatti: 'Agarbatti',
  dhoop: 'Dhoop',
  dhuno: 'Dhuno',
  puja: 'Puja',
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
  region: '26/1 Swami Abhaynanda Lane, Kolkata / Bhadreswar, Hooghly · 712124',
  email: 'bandanasugandhidhup@gmail.com',
  facebook: 'Bandana Sugandhi Agarbatti',
  devCredit: 'Made by Silence Devs',
  devPhone: '+91 6290514708',
  freeShippingThreshold: 499,
  flatShippingFee: 40,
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
    a: 'Orders below ₹499 carry a flat ₹40 delivery charge. Orders of ₹499 or more qualify for free shipping.',
  },
  {
    q: 'How can I track an order?',
    a: 'Visit Track Order in the navigation bar and enter your order ID (starting with BND-) to see the current fulfillment stage, payment status, and delivery details.',
  },
];
