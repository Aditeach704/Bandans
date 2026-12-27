import type {
  CartItem,
  Coupon,
  DeliveryDetails,
  HydratedCartLine,
  Order,
  OrderMode,
  OrderStatus,
  Product,
  ProductCategory,
  UserRole,
  WholesaleTier,
} from '../types';

export const FREE_SHIPPING_THRESHOLD = 0;
export const FLAT_SHIPPING_FEE = 0;
export const MAX_TIP_AMOUNT = 50;
export const MAX_QTY_PER_ITEM = 50;
export const LOW_STOCK_THRESHOLD = 20;
export const DELIVERY_PROMISE = 'Delivery within 48 hours';
export const CANCELLABLE_STATUSES: OrderStatus[] = ['New', 'Confirmed'];
export const BULK_SHORTCUTS = [12, 24, 50] as const;

export function canCancelOrder(status: OrderStatus): boolean {
  return CANCELLABLE_STATUSES.includes(status);
}

export function computeCouponDiscount(
  coupon: Coupon | null | undefined,
  subtotal: number
): number {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  if (!coupon || !coupon.active || safeSubtotal <= 0) return 0;
  if (safeSubtotal < Math.max(0, Number(coupon.minOrder) || 0)) return 0;
  const raw =
    coupon.discountType === 'percent'
      ? (safeSubtotal * Math.min(60, Math.max(0, Number(coupon.value) || 0))) / 100
      : Math.max(0, Number(coupon.value) || 0);
  return Math.round(Math.min(safeSubtotal, raw) * 100) / 100;
}

export function getRelatedProducts(
  product: Product,
  allProducts: Product[],
  limit = 4
): Product[] {
  const others = allProducts.filter((p) => p.id !== product.id);
  const sameCategory = others.filter((p) => p.category === product.category);
  const combos = others.filter((p) => p.category === 'combo' && p.category !== product.category);
  const rest = others.filter(
    (p) => p.category !== product.category && p.category !== 'combo'
  );
  return [...sameCategory, ...combos, ...rest].slice(0, limit);
}

export interface DailySalesPoint {
  dateKey: string;
  label: string;
  revenue: number;
  orders: number;
}

export function computeDailySalesSeries(orders: Order[], days = 14): DailySalesPoint[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const points: DailySalesPoint[] = [];
  const byKey = new Map<string, DailySalesPoint>();

  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const pt: DailySalesPoint = { dateKey: key, label, revenue: 0, orders: 0 };
    points.push(pt);
    byKey.set(key, pt);
  }

  for (const order of orders) {
    if (order.status === 'Cancelled') continue;
    const d = new Date(order.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const key = d.toISOString().slice(0, 10);
    const pt = byKey.get(key);
    if (!pt) continue;
    pt.revenue = Math.round((pt.revenue + (Number(order.total) || 0)) * 100) / 100;
    pt.orders += 1;
  }

  return points;
}

export interface TopSellingProductRow {
  productId: string;
  name: string;
  unitsSold: number;
  revenue: number;
  isBestSeller: boolean;
}

export function computeTopSellingProducts(
  orders: Order[],
  limit = 6
): TopSellingProductRow[] {
  const map = new Map<string, { productId: string; name: string; unitsSold: number; revenue: number }>();
  for (const order of orders) {
    if (order.status === 'Cancelled') continue;
    for (const item of order.items) {
      const baseId = item.productId.split('::')[0];
      const cleanName = item.name.replace(/\s*\[USP\]$/, '').trim();
      const prev = map.get(baseId) || {
        productId: baseId,
        name: cleanName,
        unitsSold: 0,
        revenue: 0,
      };
      prev.unitsSold += Math.max(0, Number(item.quantity) || 0);
      prev.revenue = Math.round((prev.revenue + (Number(item.lineTotal) || 0)) * 100) / 100;
      map.set(baseId, prev);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
    .slice(0, limit)
    .map((row, idx) => ({ ...row, isBestSeller: idx === 0 && row.unitsSold > 0 }));
}

export const WHOLESALE_TIERS: WholesaleTier[] = [];

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

export function getAllowedPrices(product: Product): number[] {
  if (Array.isArray(product.priceOptions) && product.priceOptions.length > 0) {
    return [...product.priceOptions].sort((a, b) => a - b);
  }
  return [Number(product.price)];
}

export function isDukandarRole(role?: UserRole): boolean {
  return role === 'dukandar';
}

export function clampTip(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_TIP_AMOUNT, n);
}

/**
 * Wholesale / shopkeeper USP price for Dukandar accounts.
 * Uses explicit product.usp for single-price products when present, otherwise 15% off MRP.
 */
export function getDukandarPrice(mrp: number, product?: Product): number {
  const safeMrp = Math.max(0, Number(mrp) || 0);
  if (safeMrp === 0) return 0;
  const hasMultipleOptions =
    Array.isArray(product?.priceOptions) && product!.priceOptions!.length > 1;
  if (
    !hasMultipleOptions &&
    product?.usp !== undefined &&
    Number.isFinite(Number(product.usp)) &&
    Number(product.usp) > 0
  ) {
    return Math.min(safeMrp, Number(product.usp));
  }
  return Math.max(1, Math.round(safeMrp * 0.85));
}

export function formatProductPriceDisplay(product: Product, role?: UserRole): string {
  const opts = getAllowedPrices(product);
  const effective = isDukandarRole(role)
    ? opts.map((p) => getDukandarPrice(p, product))
    : opts;
  if (effective.length <= 1) return formatINR(effective[0]);
  return `${formatINR(effective[0])} – ${formatINR(effective[effective.length - 1])}`;
}

export function getWholesaleDiscountPercent(_quantity: number): number {
  return 0;
}

export function calculateLinePricing(baseUnitPrice: number, quantity: number): {
  baseUnitPrice: number;
  unitPrice: number;
  discountPercent: number;
  rawLineTotal: number;
  savings: number;
  lineTotal: number;
} {
  const safeBase = Math.max(0, Number(baseUnitPrice) || 0);
  const qty = clampQuantity(quantity);
  const rawLineTotal = Math.round(safeBase * qty * 100) / 100;
  return {
    baseUnitPrice: safeBase,
    unitPrice: safeBase,
    discountPercent: 0,
    rawLineTotal,
    savings: 0,
    lineTotal: rawLineTotal,
  };
}

export function detectOrderMode(_lines: { quantity: number }[]): OrderMode {
  return 'retail';
}

export function getLowStockSummary(
  products: Product[],
  threshold = LOW_STOCK_THRESHOLD
): {
  outOfStock: Product[];
  lowStock: Product[];
} {
  const safeThreshold = Math.max(1, Math.floor(Number(threshold) || LOW_STOCK_THRESHOLD));
  const outOfStock = products.filter((p) => p.stock <= 0);
  const lowStock = products.filter((p) => p.stock > 0 && p.stock <= safeThreshold);
  return { outOfStock, lowStock };
}

export function csvEscape(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function makeCartLineKey(productId: string, unitPrice?: number): string {
  return unitPrice !== undefined ? `${productId}::${unitPrice}` : productId;
}

export function slugifyProductId(input: string): string {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function clampQuantity(value: number): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(MAX_QTY_PER_ITEM, n);
}

export function filterProducts(
  products: Product[],
  category: ProductCategory | 'all',
  query: string
): Product[] {
  const needle = query.trim().toLowerCase();
  return products.filter((product) => {
    const matchesCategory = category === 'all' || product.category === category;
    if (!matchesCategory) return false;
    if (!needle) return true;
    const haystack = `${product.name} ${product.description} ${product.category} ${product.pack}`.toLowerCase();
    return haystack.includes(needle);
  });
}

export function upsertCartItem(
  cart: CartItem[],
  productId: string,
  delta: number,
  unitPrice?: number
): CartItem[] {
  const key = makeCartLineKey(productId, unitPrice);
  const existing = cart.find((item) => makeCartLineKey(item.productId, item.unitPrice) === key);
  if (!existing) {
    if (delta <= 0) return cart;
    return [...cart, { productId, unitPrice, quantity: clampQuantity(delta) }];
  }
  const nextQty = existing.quantity + delta;
  if (nextQty <= 0) {
    return cart.filter((item) => makeCartLineKey(item.productId, item.unitPrice) !== key);
  }
  return cart.map((item) =>
    makeCartLineKey(item.productId, item.unitPrice) === key
      ? { ...item, quantity: clampQuantity(nextQty) }
      : item
  );
}

export function setCartItemQuantity(
  cart: CartItem[],
  productId: string,
  quantity: number,
  unitPrice?: number
): CartItem[] {
  const key = makeCartLineKey(productId, unitPrice);
  if (quantity <= 0) {
    return cart.filter((item) => makeCartLineKey(item.productId, item.unitPrice) !== key);
  }
  const clamped = clampQuantity(quantity);
  const exists = cart.some((item) => makeCartLineKey(item.productId, item.unitPrice) === key);
  if (!exists) {
    return [...cart, { productId, unitPrice, quantity: clamped }];
  }
  return cart.map((item) =>
    makeCartLineKey(item.productId, item.unitPrice) === key
      ? { ...item, quantity: clamped }
      : item
  );
}

export function hydrateCart(
  cart: CartItem[],
  products: Product[],
  role?: UserRole
): HydratedCartLine[] {
  const safeCart = Array.isArray(cart) ? cart : [];
  const safeProducts = Array.isArray(products) ? products : [];
  const map = new Map(safeProducts.map((p) => [p.id, p]));
  const useUsp = isDukandarRole(role);
  const lines: HydratedCartLine[] = [];
  for (const item of safeCart) {
    const product = map.get(item.productId);
    if (!product) continue;
    const allowed = getAllowedPrices(product);
    const baseUnitPrice =
      item.unitPrice !== undefined && allowed.includes(Number(item.unitPrice))
        ? Number(item.unitPrice)
        : allowed[0];
    const quantity = clampQuantity(item.quantity);
    const unitPrice = useUsp ? getDukandarPrice(baseUnitPrice, product) : baseUnitPrice;
    const rawLineTotal = Math.round(baseUnitPrice * quantity * 100) / 100;
    const lineTotal = Math.round(unitPrice * quantity * 100) / 100;
    const savings = Math.max(0, Math.round((rawLineTotal - lineTotal) * 100) / 100);
    const discountPercent =
      baseUnitPrice > 0 ? Math.round(((baseUnitPrice - unitPrice) / baseUnitPrice) * 100) : 0;
    lines.push({
      lineKey: makeCartLineKey(product.id, item.unitPrice ?? baseUnitPrice),
      product,
      baseUnitPrice,
      unitPrice,
      discountPercent,
      quantity,
      rawLineTotal,
      savings,
      lineTotal,
    });
  }
  return lines;
}

export function calculateTotals(
  lines: { lineTotal: number; rawLineTotal?: number; savings?: number }[],
  tip = 0,
  couponDiscount = 0
): {
  rawSubtotal: number;
  bulkDiscount: number;
  subtotal: number;
  couponDiscount: number;
  shipping: number;
  tip: number;
  total: number;
  amountToFreeShipping: number;
  freeShippingProgress: number;
} {
  const subtotal = Math.round(
    lines.reduce((sum, line) => sum + Math.max(0, line.lineTotal), 0) * 100
  ) / 100;
  const rawSubtotal = Math.round(
    lines.reduce(
      (sum, line) => sum + Math.max(0, line.rawLineTotal ?? line.lineTotal),
      0
    ) * 100
  ) / 100;
  const bulkDiscount = Math.max(0, Math.round((rawSubtotal - subtotal) * 100) / 100);
  const safeCoupon = Math.round(
    Math.min(subtotal, Math.max(0, Number(couponDiscount) || 0)) * 100
  ) / 100;
  const shipping = 0;
  const safeTip = subtotal > 0 ? clampTip(tip) : 0;
  return {
    rawSubtotal,
    bulkDiscount,
    subtotal,
    couponDiscount: safeCoupon,
    shipping,
    tip: safeTip,
    total: Math.round((Math.max(0, subtotal - safeCoupon) + shipping + safeTip) * 100) / 100,
    amountToFreeShipping: 0,
    freeShippingProgress: 100,
  };
}

export function getCartCount(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + clampQuantity(item.quantity), 0);
}

export function validateDeliveryDetails(details: DeliveryDetails): {
  valid: boolean;
  errors: Partial<Record<keyof DeliveryDetails, string>>;
} {
  const errors: Partial<Record<keyof DeliveryDetails, string>> = {};
  if (details.recipient.trim().length < 2) {
    errors.recipient = 'Enter the recipient full name.';
  }
  const phoneDigits = details.phone.replace(/\D/g, '');
  if (phoneDigits.length < 10 || phoneDigits.length > 13) {
    errors.phone = 'Enter a valid 10-digit phone number.';
  }
  if (details.address.trim().length < 6) {
    errors.address = 'Enter the complete street address.';
  }
  if (details.city.trim().length < 2) {
    errors.city = 'Enter a city or town name.';
  }
  if (details.state.trim().length < 2) {
    errors.state = 'Enter a state name.';
  }
  if (!/^[0-9]{6}$/.test(details.pin.trim())) {
    errors.pin = 'Enter a valid 6-digit PIN code.';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateRegistrationInput(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}): {
  valid: boolean;
  errors: Partial<Record<'name' | 'email' | 'phone' | 'password' | 'confirmPassword', string>>;
} {
  const errors: Partial<Record<'name' | 'email' | 'phone' | 'password' | 'confirmPassword', string>> = {};
  if (input.name.trim().length < 2) {
    errors.name = 'Enter your full name (at least 2 characters).';
  }
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  const phoneDigits = input.phone.replace(/\D/g, '');
  if (phoneDigits.length < 10 || phoneDigits.length > 13) {
    errors.phone = 'Enter a valid 10-digit phone number.';
  }
  if (input.password.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  }
  if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function buildGoogleMapsUrl(delivery: DeliveryDetails): string {
  const query = [delivery.address, delivery.city, delivery.state, delivery.pin]
    .filter(Boolean)
    .join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function getCategoryLabel(category: ProductCategory): string {
  switch (category) {
    case 'agarbatti':
      return 'Agarbatti';
    case 'dhoop':
      return 'Dhoop';
    case 'dhuno':
      return 'Dhuno';
    case 'puja':
      return 'Puja Essentials';
    case 'combo':
      return 'Combo Packs';
  }
}

export interface ProductVisualPalette {
  bgFrom: string;
  bgTo: string;
  accent: string;
  motif: 'smoke' | 'sticks' | 'cones' | 'lotus' | 'flame';
}

export function getProductPalette(id: string, category: ProductCategory): ProductVisualPalette {
  const presets: Record<string, ProductVisualPalette> = {
    'yellow-pack': { bgFrom: '#453512', bgTo: '#1f1608', accent: '#f0cf70', motif: 'sticks' },
    'pink-pack': { bgFrom: '#471d36', bgTo: '#210b18', accent: '#f2a7cf', motif: 'sticks' },
    dhuno: { bgFrom: '#3d1a14', bgTo: '#1f0b0b', accent: '#e4b768', motif: 'smoke' },
    unique: { bgFrom: '#311226', bgTo: '#1a0814', accent: '#d9b875', motif: 'sticks' },
    'lendi-hybrid': { bgFrom: '#2c1816', bgTo: '#170c0b', accent: '#d7a96f', motif: 'sticks' },
    anjali: { bgFrom: '#3a1420', bgTo: '#1b080e', accent: '#e8c488', motif: 'lotus' },
    'hasi-khusi': { bgFrom: '#381e12', bgTo: '#1d0d08', accent: '#ebb86b', motif: 'flame' },
    'sukh-samriddhi': { bgFrom: '#2f1911', bgTo: '#190a07', accent: '#e2ba70', motif: 'lotus' },
    red: { bgFrom: '#45121a', bgTo: '#21070c', accent: '#e4aa75', motif: 'sticks' },
    white: { bgFrom: '#362e31', bgTo: '#1e1619', accent: '#efe4d0', motif: 'smoke' },
    'pujar-chona': { bgFrom: '#3a1622', bgTo: '#1d0911', accent: '#e6c278', motif: 'flame' },
    fantasy: { bgFrom: '#2e142a', bgTo: '#170815', accent: '#dfb97d', motif: 'smoke' },
    'normal-dhoop': { bgFrom: '#2c1a15', bgTo: '#160c0a', accent: '#d8ab69', motif: 'cones' },
    height: { bgFrom: '#261420', bgTo: '#140811', accent: '#d9b875', motif: 'sticks' },
    'puja-chona': { bgFrom: '#3a141d', bgTo: '#1b070c', accent: '#e3bb72', motif: 'flame' },
  };
  if (presets[id]) return presets[id];
  if (category === 'dhuno') return presets.dhuno;
  if (category === 'dhoop') return presets['normal-dhoop'];
  if (category === 'puja') return presets['puja-chona'];
  return presets.unique;
}

export function generateOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const bytes = new Uint8Array(3);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `BND-${ts}-${rand}`;
}
