import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateLinePricing,
  calculateTotals,
  clampQuantity,
  clampTip,
  csvEscape,
  detectOrderMode,
  filterProducts,
  getDukandarPrice,
  getLowStockSummary,
  getWholesaleDiscountPercent,
  hydrateCart,
  slugifyProductId,
  upsertCartItem,
  validateDeliveryDetails,
  validateRegistrationInput,
} from './storeLogic.ts';
import type { Product } from '../types.ts';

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
];

test('filterProducts filters by category and search query accurately', () => {
  assert.equal(filterProducts(SAMPLE, 'all', '').length, 3);
  assert.equal(filterProducts(SAMPLE, 'dhoop', '').length, 1);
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

test('calculateTotals gives free shipping on all orders and clamps optional tip to ₹0–₹50', () => {
  const base = calculateTotals([{ lineTotal: 120, rawLineTotal: 120, savings: 0 }]);
  assert.equal(base.bulkDiscount, 0);
  assert.equal(base.subtotal, 120);
  assert.equal(base.shipping, 0);
  assert.equal(base.tip, 0);
  assert.equal(base.total, 120);

  const tipped = calculateTotals([{ lineTotal: 120, rawLineTotal: 120, savings: 0 }], 25);
  assert.equal(tipped.shipping, 0);
  assert.equal(tipped.tip, 25);
  assert.equal(tipped.total, 145);

  const capped = calculateTotals([{ lineTotal: 120, rawLineTotal: 120, savings: 0 }], 99);
  assert.equal(capped.tip, 50);
  assert.equal(capped.total, 170);

  assert.equal(clampTip(-10), 0);
  assert.equal(clampTip(50), 50);
  assert.equal(clampTip(75), 50);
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
