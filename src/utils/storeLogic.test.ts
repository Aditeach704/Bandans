import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateLinePricing,
  calculateTotals,
  canCancelOrder,
  clampQuantity,
  clampTip,
  computeCouponDiscount,
  computeDailySalesSeries,
  computeTopSellingProducts,
  csvEscape,
  detectOrderMode,
  filterProducts,
  getDukandarPrice,
  getLowStockSummary,
  getRelatedProducts,
  getWholesaleDiscountPercent,
  hydrateCart,
  slugifyProductId,
  upsertCartItem,
  validateDeliveryDetails,
  validateRegistrationInput,
} from './storeLogic.ts';
import type { Coupon, Order, Product } from '../types.ts';

const SAMPLE: Product[] = [
  {
    id: 'yellow-pack',
    name: 'Yellow Pack',
    category: 'agarbatti',
    price: 10,
    priceOptions: [10, 20, 30, 50],
    pack: 'Per piece',
    description: 'Signature yellow agarbatti packet.',
    image: '',
    stock: 100,
  },
  {
    id: 'hasi-khusi',
    name: 'Hasi Khusi',
    category: 'agarbatti',
    price: 10,
    pack: 'Per piece',
    description: 'Special agarbatti.',
    image: '',
    stock: 10,
  },
  {
    id: 'white',
    name: 'White Pack',
    category: 'dhoop',
    price: 5,
    pack: 'Per piece',
    description: 'Dhoop pack.',
    image: '',
    stock: 0,
  },
  {
    id: 'daily-puja-combo',
    name: 'Daily Puja Combo',
    category: 'combo',
    price: 40,
    pack: 'Combo (4 packs)',
    description: 'Complete puja bundle.',
    image: '',
    stock: 30,
    isCombo: true,
    bundleItems: 'White Pack + Yellow Pack',
  },
];

test('filterProducts filters by category and search query accurately', () => {
  assert.equal(filterProducts(SAMPLE, 'all', '').length, 4);
  assert.equal(filterProducts(SAMPLE, 'dhoop', '').length, 1);
  assert.equal(filterProducts(SAMPLE, 'combo', '').length, 1);
  assert.equal(filterProducts(SAMPLE, 'agarbatti', 'hasi').length, 1);
  assert.equal(filterProducts(SAMPLE, 'puja', '').length, 0);
});

test('multi-price variant cart lines remain separate and stay at pure retail price', () => {
  let cart = upsertCartItem([], 'yellow-pack', 12, 10);
  cart = upsertCartItem(cart, 'yellow-pack', 2, 50);
  assert.equal(cart.length, 2);

  const lines = hydrateCart(cart, SAMPLE);
  const line10 = lines.find((l) => l.baseUnitPrice === 10)!;
  const line50 = lines.find((l) => l.baseUnitPrice === 50)!;
  assert.equal(line10.unitPrice, 10);
  assert.equal(line10.discountPercent, 0);
  assert.equal(line10.savings, 0);
  assert.equal(line10.lineTotal, 120);
  assert.equal(line50.lineTotal, 100);
});

test('no bulk or wholesale discounts are applied at any quantity', () => {
  assert.equal(getWholesaleDiscountPercent(1), 0);
  assert.equal(getWholesaleDiscountPercent(12), 0);
  assert.equal(getWholesaleDiscountPercent(50), 0);
  const pricing = calculateLinePricing(20, 30);
  assert.equal(pricing.unitPrice, 20);
  assert.equal(pricing.discountPercent, 0);
  assert.equal(pricing.savings, 0);
  assert.equal(pricing.lineTotal, 600);
  assert.equal(detectOrderMode([{ quantity: 50 }]), 'retail');
  assert.equal(clampQuantity(999), 50);
});

test('calculateTotals gives free shipping on all orders, applies coupon discount, and clamps tip to ₹0–₹50', () => {
  const base = calculateTotals([{ lineTotal: 120, rawLineTotal: 120, savings: 0 }]);
  assert.equal(base.bulkDiscount, 0);
  assert.equal(base.subtotal, 120);
  assert.equal(base.couponDiscount, 0);
  assert.equal(base.shipping, 0);
  assert.equal(base.tip, 0);
  assert.equal(base.total, 120);

  const discounted = calculateTotals([{ lineTotal: 120, rawLineTotal: 120, savings: 0 }], 10, 20);
  assert.equal(discounted.couponDiscount, 20);
  assert.equal(discounted.tip, 10);
  assert.equal(discounted.total, 110);

  const capped = calculateTotals([{ lineTotal: 120, rawLineTotal: 120, savings: 0 }], 99);
  assert.equal(capped.tip, 50);
  assert.equal(capped.total, 170);

  assert.equal(clampTip(-10), 0);
  assert.equal(clampTip(50), 50);
  assert.equal(clampTip(75), 50);
});

test('computeCouponDiscount validates active flag, minimum order, and percent/flat rules', () => {
  const pct: Coupon = { code: 'PUJA10', title: '10% off', discountType: 'percent', value: 10, minOrder: 50, active: true };
  const flat: Coupon = { code: 'FEST20', title: '₹20 off', discountType: 'flat', value: 20, minOrder: 100, active: true };
  const paused: Coupon = { ...pct, active: false };

  assert.equal(computeCouponDiscount(pct, 40), 0);
  assert.equal(computeCouponDiscount(pct, 100), 10);
  assert.equal(computeCouponDiscount(flat, 99), 0);
  assert.equal(computeCouponDiscount(flat, 150), 20);
  assert.equal(computeCouponDiscount(paused, 200), 0);
});

test('canCancelOrder allows cancellation only before packing', () => {
  assert.equal(canCancelOrder('New'), true);
  assert.equal(canCancelOrder('Confirmed'), true);
  assert.equal(canCancelOrder('Packed'), false);
  assert.equal(canCancelOrder('Out for delivery'), false);
  assert.equal(canCancelOrder('Delivered'), false);
  assert.equal(canCancelOrder('Cancelled'), false);
});

test('getRelatedProducts excludes current product and prioritizes same category and combos', () => {
  const rel = getRelatedProducts(SAMPLE[0], SAMPLE, 3);
  assert.ok(!rel.some((p) => p.id === SAMPLE[0].id));
  assert.equal(rel[0].id, 'hasi-khusi');
  assert.equal(rel[1].id, 'daily-puja-combo');
});

test('computeDailySalesSeries and computeTopSellingProducts exclude cancelled orders and mark Best Seller', () => {
  const todayIso = new Date().toISOString();
  const makeOrder = (id: string, status: Order['status'], productId: string, name: string, qty: number, total: number): Order => ({
    id,
    userId: 'u1',
    items: [{ productId, name, unitPrice: total / qty, quantity: qty, lineTotal: total }],
    subtotal: total,
    shipping: 0,
    total,
    status,
    paymentMethod: 'cod',
    paymentStatus: status === 'Delivered' ? 'Paid' : 'Pending',
    delivery: { recipient: 'Test', phone: '9876543210', address: '8/2 Lane', city: 'Bhadreswar', state: 'WB', pin: '712124', landmark: '', notes: '' },
    assignedTo: '',
    createdAt: todayIso,
    updatedAt: todayIso,
  });

  const orders: Order[] = [
    makeOrder('O1', 'Delivered', 'yellow-pack::10', 'Yellow Pack', 10, 100),
    makeOrder('O2', 'Confirmed', 'hasi-khusi::10', 'Hasi Khusi', 3, 30),
    makeOrder('O3', 'Cancelled', 'hasi-khusi::10', 'Hasi Khusi', 20, 200),
  ];

  const series = computeDailySalesSeries(orders, 7);
  assert.equal(series.length, 7);
  assert.equal(series[series.length - 1].revenue, 130);
  assert.equal(series[series.length - 1].orders, 2);

  const top = computeTopSellingProducts(orders, 5);
  assert.equal(top[0].productId, 'yellow-pack');
  assert.equal(top[0].isBestSeller, true);
  assert.equal(top[0].unitsSold, 10);
  assert.equal(top[1].isBestSeller, false);
  assert.equal(top[1].unitsSold, 3);
});

test('dukandar accounts get USP pricing lower than MRP in hydrateCart', () => {
  const cart = upsertCartItem([], 'yellow-pack', 2, 20);
  const customerLines = hydrateCart(cart, SAMPLE, 'customer');
  const dukanLines = hydrateCart(cart, SAMPLE, 'dukandar');
  assert.equal(customerLines[0].unitPrice, 20);
  assert.equal(dukanLines[0].unitPrice, getDukandarPrice(20, SAMPLE[0]));
  assert.ok(dukanLines[0].unitPrice < customerLines[0].unitPrice);
  assert.ok(dukanLines[0].savings > 0);
});

test('getLowStockSummary separates out-of-stock and low-stock products', () => {
  const summary = getLowStockSummary(SAMPLE, 20);
  assert.deepEqual(
    summary.outOfStock.map((p) => p.id),
    ['white']
  );
  assert.deepEqual(
    summary.lowStock.map((p) => p.id),
    ['hasi-khusi']
  );
});

test('csvEscape neutralizes formula injection and escapes commas and quotes', () => {
  assert.equal(csvEscape('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(csvEscape('+123'), "'+123");
  assert.equal(csvEscape('Hello, "World"'), '"Hello, ""World"""');
});

test('validateDeliveryDetails and validateRegistrationInput check all fields', () => {
  const badDelivery = validateDeliveryDetails({
    recipient: 'A',
    phone: '123',
    address: 'No',
    city: '',
    state: '',
    pin: '1234',
    landmark: '',
    notes: '',
  });
  assert.equal(badDelivery.valid, false);

  const goodDelivery = validateDeliveryDetails({
    recipient: 'Priya Das',
    phone: '9876543210',
    address: '26/1 Swami Abhaynanda Lane',
    city: 'Kolkata',
    state: 'West Bengal',
    pin: '712124',
    landmark: '',
    notes: '',
  });
  assert.equal(goodDelivery.valid, true);

  const goodReg = validateRegistrationInput({
    name: 'Priya Das',
    email: 'priya@example.com',
    phone: '9876543210',
    password: 'Password123',
    confirmPassword: 'Password123',
  });
  assert.equal(goodReg.valid, true);
});

test('slugifyProductId normalizes names cleanly', () => {
  assert.equal(slugifyProductId('Hasi Khusi (Special)'), 'hasi-khusi-special');
});
