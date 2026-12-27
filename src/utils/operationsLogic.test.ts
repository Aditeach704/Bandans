import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAttendanceCsv,
  buildCreditLedgerCsv,
  buildDeliveryCsv,
  buildManufacturingCsv,
  buildOrdersCsv,
  checkPinDelivery,
  computeAttendanceSummary,
  computeAttendanceWage,
  computeCreditSummary,
  computeOperationsSummary,
  computePaymentModeTotals,
  EXPRESS_48H_PINS,
  formatDurationMinutes,
  groupOrdersByArea,
} from './operationsLogic';
import type {
  AttendanceRecord,
  CreditLedgerEntry,
  DeliveryLog,
  ManufacturingLog,
  Order,
} from '../types';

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

test('checkPinDelivery allows 48h express ONLY for the 18 saved Bhadreswar 15 km PIN codes', () => {
  assert.equal(EXPRESS_48H_PINS.length, 18);
  for (const entry of EXPRESS_48H_PINS) {
    const res = checkPinDelivery(entry.pin);
    assert.equal(res.valid, true);
    assert.equal(res.serviceable, true);
    assert.equal(res.tier, 'express_48h');
    assert.equal(res.area, entry.area);
    assert.equal(res.codAvailable, true);
  }

  for (const pin of ['700001', '734001', '400001']) {
    const outside = checkPinDelivery(pin);
    assert.equal(outside.valid, true);
    assert.equal(outside.serviceable, false);
    assert.equal(outside.tier, 'outside_48h');
  }

  const bad = checkPinDelivery('0123');
  assert.equal(bad.valid, false);
  assert.equal(bad.tier, 'invalid');
});

test('groupOrdersByArea groups orders by city and PIN and counts pending routes first', () => {
  const o2: Order = {
    ...sampleOrder,
    id: 'BND-1002',
    status: 'New',
    total: 250,
    delivery: { ...sampleOrder.delivery, city: 'Kolkata', pin: '700001' },
  };
  const o3: Order = {
    ...sampleOrder,
    id: 'BND-1003',
    status: 'Packed',
    total: 150,
    delivery: { ...sampleOrder.delivery, city: 'kolkata', pin: '700001' },
  };
  const groups = groupOrdersByArea([sampleOrder, o2, o3]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].pin, '700001');
  assert.equal(groups[0].orderCount, 2);
  assert.equal(groups[0].pendingCount, 2);
  assert.equal(groups[0].totalValue, 400);
  assert.equal(groups[1].pin, '712124');
  assert.equal(groups[1].pendingCount, 0);
});

test('computeCreditSummary and CSV export track udhar balances and overdue entries', () => {
  const base: CreditLedgerEntry = {
    id: 'UDH-1',
    shopName: 'Maa Tara Stores',
    ownerName: 'Ramesh',
    phone: '9876543210',
    totalAmount: 1000,
    paidAmount: 400,
    balance: 600,
    dueDate: '2026-12-20',
    status: 'Partial',
    notes: '',
    loggedByUid: 'u1',
    loggedByName: 'Admin',
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-12T00:00:00.000Z',
  };
  const settled: CreditLedgerEntry = {
    ...base,
    id: 'UDH-2',
    totalAmount: 500,
    paidAmount: 500,
    balance: 0,
    dueDate: '2026-12-18',
    status: 'Settled',
  };
  const summary = computeCreditSummary([base, settled], '2026-12-27');
  assert.equal(summary.totalBilled, 1500);
  assert.equal(summary.totalPaid, 900);
  assert.equal(summary.pendingBalance, 600);
  assert.equal(summary.partialCount, 1);
  assert.equal(summary.settledCount, 1);
  assert.equal(summary.overdueCount, 1);
  assert.match(buildCreditLedgerCsv([base]), /Maa Tara Stores/);
});

test('attendance wage calculation and summary handle present, half-day, and absent', () => {
  assert.equal(computeAttendanceWage('Present', 500), 500);
  assert.equal(computeAttendanceWage('Half-day', 500), 250);
  assert.equal(computeAttendanceWage('Absent', 500), 0);

  const rec = (id: string, status: AttendanceRecord['status']): AttendanceRecord => ({
    id,
    date: '2026-12-27',
    staffName: 'Worker',
    staffEmail: 'w@example.com',
    role: 'manufacturer',
    status,
    dailyWage: 400,
    payableAmount: computeAttendanceWage(status, 400),
    notes: '',
    loggedByUid: 'u1',
    loggedByName: 'Manager',
    createdAt: '2026-12-27T08:00:00.000Z',
    updatedAt: '2026-12-27T08:00:00.000Z',
  });
  const sum = computeAttendanceSummary([rec('A1', 'Present'), rec('A2', 'Half-day'), rec('A3', 'Absent')]);
  assert.equal(sum.presentCount, 1);
  assert.equal(sum.halfDayCount, 1);
  assert.equal(sum.absentCount, 1);
  assert.equal(sum.totalPayable, 600);
  assert.match(buildAttendanceCsv([rec('A1', 'Present')]), /Staff Name,Email,Role/);
});
