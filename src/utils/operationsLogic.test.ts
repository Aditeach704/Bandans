import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeliveryCsv,
  buildManufacturingCsv,
  buildOrdersCsv,
  computeOperationsSummary,
  computePaymentModeTotals,
  formatDurationMinutes,
} from './operationsLogic';
import type { DeliveryLog, ManufacturingLog, Order } from '../types';

const sampleOrder: Order = {
  id: 'BND-1001',
  userId: 'u1',
  items: [{ productId: 'yellow-pack', name: 'Yellow Pack', unitPrice: 10, quantity: 10, lineTotal: 100 }],
  subtotal: 100,
  shipping: 0,
  tip: 0,
  total: 100,
  status: 'Delivered',
  paymentMethod: 'cod',
  paymentStatus: 'Paid',
  delivery: {
    recipient: 'Test Buyer',
    phone: '9876543210',
    address: '8/2 Sarkar Para Lane',
    city: 'Bhadreswar',
    state: 'West Bengal',
    pin: '712124',
    landmark: '',
    notes: '',
  },
  assignedTo: '',
  createdAt: '2026-12-27T08:00:00.000Z',
  updatedAt: '2026-12-27T09:00:00.000Z',
};

const sampleMfg: ManufacturingLog = {
  id: 'MFG-1',
  date: '2026-12-27',
  productName: 'Yellow Pack',
  quantity: 50,
  unit: 'packs',
  unitCost: 4,
  totalCost: 200,
  notes: 'Morning batch',
  loggedByUid: 's1',
  loggedByName: 'Mfg Staff',
  loggedByEmail: 'mfg@example.com',
  createdAt: '2026-12-27T07:00:00.000Z',
};

const sampleDel: DeliveryLog = {
  id: 'DEL-1',
  date: '2026-12-27',
  itemsSummary: 'Yellow Pack route delivery',
  deliveredQty: 40,
  pendingQty: 10,
  timeTakenMinutes: 95,
  moneyCollected: 550,
  paymentMode: 'cash',
  notes: '',
  loggedByUid: 's2',
  loggedByName: 'Del Staff',
  loggedByEmail: 'del@example.com',
  createdAt: '2026-12-27T10:00:00.000Z',
};

test('formatDurationMinutes formats minutes and hours cleanly', () => {
  assert.equal(formatDurationMinutes(45), '45m');
  assert.equal(formatDurationMinutes(60), '1h');
  assert.equal(formatDurationMinutes(95), '1h 35m');
});

test('computeOperationsSummary aggregates revenue, costs, output, delivery, and profit', () => {
  const result = computeOperationsSummary(
    [sampleOrder],
    [sampleMfg],
    [sampleDel],
    50,
    '2026-12-27'
  );
  assert.equal(result.totalRevenue, 550);
  assert.equal(result.cashCollected, 550);
  assert.equal(result.manufacturingCost, 200);
  assert.equal(result.extraExpenses, 50);
  assert.equal(result.totalProfit, 300);
  assert.equal(result.totalManufacturedUnits, 50);
  assert.equal(result.totalDeliveredQty, 40);
  assert.equal(result.totalLeftToDeliver, 10);
  assert.equal(result.totalDeliveryMinutes, 95);
  assert.equal(result.deliveredOrders, 1);
  assert.equal(result.pendingOrders, 0);
});

test('computeOperationsSummary filters out logs from other dates', () => {
  const result = computeOperationsSummary(
    [sampleOrder],
    [sampleMfg],
    [sampleDel],
    0,
    '2026-12-26'
  );
  assert.equal(result.totalManufacturedUnits, 0);
  assert.equal(result.totalDeliveredQty, 0);
  assert.equal(result.totalRevenue, 0);
  assert.equal(result.totalProfit, 0);
});

test('computePaymentModeTotals separates cash, upi, and mixed collections', () => {
  const totals = computePaymentModeTotals([
    sampleDel,
    { ...sampleDel, id: 'DEL-2', moneyCollected: 300, paymentMode: 'upi' },
    { ...sampleDel, id: 'DEL-3', moneyCollected: 150, paymentMode: 'mixed' },
  ]);
  assert.equal(totals.cash, 550);
  assert.equal(totals.upi, 300);
  assert.equal(totals.mixed, 150);
  assert.equal(totals.total, 1000);
});

test('CSV export builders include headers and neutralize formula injection', () => {
  const mfgCsv = buildManufacturingCsv([{ ...sampleMfg, notes: '=SUM(A1:A2)' }]);
  assert.match(mfgCsv, /Log ID,Date,Product/);
  assert.match(mfgCsv, /,'=SUM\(A1:A2\)/);

  const delCsv = buildDeliveryCsv([sampleDel]);
  assert.match(delCsv, /Money Collected,Mode/);
  assert.match(delCsv, /Yellow Pack route delivery/);

  const ordCsv = buildOrdersCsv([sampleOrder]);
  assert.match(ordCsv, /Order ID,Created At,Customer/);
  assert.match(ordCsv, /BND-1001/);
});
