import type {
  AttendanceRecord,
  AttendanceStatus,
  CreditLedgerEntry,
  DeliveryLog,
  ManagerReport,
  ManufacturingLog,
  Order,
} from '../types.ts';
import { csvEscape } from './storeLogic.ts';

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDurationMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes || 0));
  if (total < 60) return `${total}m`;
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export interface ManufacturingBreakdownRow {
  productName: string;
  quantity: number;
  unit: string;
  totalCost: number;
}

export interface PaymentModeTotals {
  cash: number;
  upi: number;
  mixed: number;
  total: number;
}

export function computePaymentModeTotals(logs: DeliveryLog[]): PaymentModeTotals {
  let cash = 0;
  let upi = 0;
  let mixed = 0;
  for (const log of logs) {
    const amount = Number(log.moneyCollected) || 0;
    if (log.paymentMode === 'upi') upi += amount;
    else if (log.paymentMode === 'mixed') mixed += amount;
    else cash += amount;
  }
  return {
    cash: Math.round(cash * 100) / 100,
    upi: Math.round(upi * 100) / 100,
    mixed: Math.round(mixed * 100) / 100,
    total: Math.round((cash + upi + mixed) * 100) / 100,
  };
}

export interface OperationsSummary {
  dateFilter: string; // 'YYYY-MM-DD' or 'all'
  totalRevenue: number;
  paidOrderRevenue: number;
  cashCollected: number;
  manufacturingCost: number;
  extraExpenses: number;
  totalProfit: number;
  totalManufacturedUnits: number;
  manufacturingEntries: number;
  manufacturingBreakdown: ManufacturingBreakdownRow[];
  totalDeliveredQty: number;
  totalLeftToDeliver: number;
  totalDeliveryMinutes: number;
  deliveryEntries: number;
  totalOrders: number;
  deliveredOrders: number;
  pendingOrders: number;
}

export function computeOperationsSummary(
  orders: Order[],
  manufacturingLogs: ManufacturingLog[],
  deliveryLogs: DeliveryLog[],
  extraExpenses = 0,
  dateFilter: string = 'all'
): OperationsSummary {
  const matchesDate = (isoOrDate: string) => {
    if (dateFilter === 'all') return true;
    return String(isoOrDate || '').slice(0, 10) === dateFilter;
  };

  const scopedMfg = manufacturingLogs.filter((l) => matchesDate(l.date));
  const scopedDel = deliveryLogs.filter((l) => matchesDate(l.date));
  const scopedOrders = orders.filter(
    (o) => o.status !== 'Cancelled' && matchesDate(o.createdAt)
  );

  let totalManufacturedUnits = 0;
  let manufacturingCost = 0;
  const breakdownMap = new Map<string, ManufacturingBreakdownRow>();

  for (const log of scopedMfg) {
    const qty = Number(log.quantity) || 0;
    const cost = Number(log.totalCost) || 0;
    totalManufacturedUnits += qty;
    manufacturingCost += cost;
    const key = `${log.productName.trim().toLowerCase()}__${log.unit}`;
    const prev = breakdownMap.get(key) || {
      productName: log.productName.trim(),
      quantity: 0,
      unit: log.unit,
      totalCost: 0,
    };
    prev.quantity += qty;
    prev.totalCost += cost;
    breakdownMap.set(key, prev);
  }

  let totalDeliveredQty = 0;
  let totalLeftToDeliver = 0;
  let totalDeliveryMinutes = 0;
  let cashCollected = 0;

  for (const log of scopedDel) {
    totalDeliveredQty += Number(log.deliveredQty) || 0;
    totalLeftToDeliver += Number(log.pendingQty) || 0;
    totalDeliveryMinutes += Number(log.timeTakenMinutes) || 0;
    cashCollected += Number(log.moneyCollected) || 0;
  }

  let totalOrderValue = 0;
  let paidOrderRevenue = 0;
  let deliveredOrders = 0;
  let pendingOrders = 0;

  for (const o of scopedOrders) {
    totalOrderValue += Number(o.total) || 0;
    if (o.paymentStatus === 'Paid') paidOrderRevenue += Number(o.total) || 0;
    if (o.status === 'Delivered') deliveredOrders += 1;
    else pendingOrders += 1;
  }

  // Use the larger of store order total or delivery cash collected as total revenue so offline route sales aren't missed
  const totalRevenue = Math.round(Math.max(totalOrderValue, cashCollected) * 100) / 100;
  const safeExtra = Math.max(0, Number(extraExpenses) || 0);
  const roundedMfgCost = Math.round(manufacturingCost * 100) / 100;
  const totalProfit = Math.round((totalRevenue - roundedMfgCost - safeExtra) * 100) / 100;

  const manufacturingBreakdown = Array.from(breakdownMap.values()).sort(
    (a, b) => b.quantity - a.quantity
  );

  return {
    dateFilter,
    totalRevenue,
    paidOrderRevenue: Math.round(paidOrderRevenue * 100) / 100,
    cashCollected: Math.round(cashCollected * 100) / 100,
    manufacturingCost: roundedMfgCost,
    extraExpenses: Math.round(safeExtra * 100) / 100,
    totalProfit,
    totalManufacturedUnits,
    manufacturingEntries: scopedMfg.length,
    manufacturingBreakdown,
    totalDeliveredQty,
    totalLeftToDeliver,
    totalDeliveryMinutes,
    deliveryEntries: scopedDel.length,
    totalOrders: scopedOrders.length,
    deliveredOrders,
    pendingOrders,
  };
}

export function buildManufacturingCsv(logs: ManufacturingLog[]): string {
  const header = ['Log ID', 'Date', 'Product', 'Quantity', 'Unit', 'Unit Cost', 'Total Cost', 'Logged By', 'Notes'];
  const rows = logs.map((l) => [
    csvEscape(l.id),
    csvEscape(l.date),
    csvEscape(l.productName),
    String(l.quantity),
    csvEscape(l.unit),
    String(l.unitCost),
    String(l.totalCost),
    csvEscape(l.loggedByName),
    csvEscape(l.notes),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function buildDeliveryCsv(logs: DeliveryLog[]): string {
  const header = ['Log ID', 'Date', 'Order ID', 'Recipient', 'Delivered Items', 'Delivered Qty', 'Left Qty', 'Minutes', 'Money Collected', 'Mode', 'Logged By', 'Notes'];
  const rows = logs.map((l) => [
    csvEscape(l.id),
    csvEscape(l.date),
    csvEscape(l.orderId || ''),
    csvEscape(l.recipientName || ''),
    csvEscape(l.itemsSummary),
    String(l.deliveredQty),
    String(l.pendingQty),
    String(l.timeTakenMinutes),
    String(l.moneyCollected),
    csvEscape(l.paymentMode),
    csvEscape(l.loggedByName),
    csvEscape(l.notes),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function buildManagerReportsCsv(reports: ManagerReport[]): string {
  const header = ['Report ID', 'Date', 'Period', 'Revenue', 'Cash Collected', 'Mfg Cost', 'Extra Expenses', 'Profit', 'Mfg Units', 'Delivered Qty', 'Left Qty', 'Delivery Mins', 'Orders Done', 'Orders Total', 'Status', 'Sent By', 'Notes'];
  const rows = reports.map((r) => [
    csvEscape(r.id),
    csvEscape(r.date),
    csvEscape(r.periodLabel),
    String(r.totalRevenue),
    String(r.cashCollected),
    String(r.manufacturingCost),
    String(r.extraExpenses),
    String(r.totalProfit),
    String(r.totalManufacturedUnits),
    String(r.totalDeliveredQty),
    String(r.totalLeftToDeliver),
    String(r.totalDeliveryMinutes),
    String(r.deliveredOrders),
    String(r.totalOrders),
    csvEscape(r.status),
    csvEscape(r.sentByName),
    csvEscape(r.notes),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function buildOrdersCsv(orders: Order[]): string {
  const header = ['Order ID', 'Created At', 'Customer', 'Phone', 'City', 'PIN', 'Items', 'Subtotal', 'Discount', 'Tip', 'Total', 'Status', 'Payment Status', 'Assigned To'];
  const rows = orders.map((o) => [
    csvEscape(o.id),
    csvEscape(o.createdAt),
    csvEscape(o.delivery.recipient),
    csvEscape(o.delivery.phone),
    csvEscape(o.delivery.city),
    csvEscape(o.delivery.pin),
    csvEscape(o.items.map((i) => `${i.name} x${i.quantity}`).join('; ')),
    String(o.subtotal),
    String(o.couponDiscount || 0),
    String(o.tip || 0),
    String(o.total),
    csvEscape(o.status),
    csvEscape(o.paymentStatus),
    csvEscape(o.assignedTo),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ---------- PIN Code 48-Hour Delivery Checker (#6) ----------

export interface PinCheckResult {
  valid: boolean;
  pin: string;
  serviceable: boolean;
  tier: 'express_48h' | 'outside_48h' | 'invalid';
  area?: string;
  etaLabel: string;
  message: string;
  codAvailable: boolean;
  freeShipping: boolean;
}

export interface ExpressPinEntry {
  pin: string;
  area: string;
  zone: 'west_bank' | 'east_bank';
}

export const EXPRESS_48H_PINS: ExpressPinEntry[] = [
  { pin: '712124', area: 'Bhadreswar / Bighati', zone: 'west_bank' },
  { pin: '712125', area: 'Champdani / Telinipara', zone: 'west_bank' },
  { pin: '712136', area: 'Chandannagar / Mankundu / Gondalpara', zone: 'west_bank' },
  { pin: '712222', area: 'Baidyabati', zone: 'west_bank' },
  { pin: '712223', area: 'Sheoraphuli', zone: 'west_bank' },
  { pin: '712101', area: 'Chinsurah / Hooghly', zone: 'west_bank' },
  { pin: '712103', area: 'Bandel', zone: 'west_bank' },
  { pin: '712409', area: 'Singur', zone: 'west_bank' },
  { pin: '712201', area: 'Serampore (Shrirampur)', zone: 'west_bank' },
  { pin: '712248', area: 'Rishra', zone: 'west_bank' },
  { pin: '712235', area: 'Konnagar', zone: 'west_bank' },
  { pin: '712121', area: 'Addconagar', zone: 'west_bank' },
  { pin: '743123', area: 'Bhatpara', zone: 'east_bank' },
  { pin: '743125', area: 'Bhatpara (East)', zone: 'east_bank' },
  { pin: '700120', area: 'Barrackpore', zone: 'east_bank' },
  { pin: '743128', area: 'North Barrackpore', zone: 'east_bank' },
  { pin: '743165', area: 'Naihati', zone: 'east_bank' },
  { pin: '743133', area: 'Garulia', zone: 'east_bank' },
];

const EXPRESS_48H_PIN_MAP = new Map(EXPRESS_48H_PINS.map((entry) => [entry.pin, entry]));

export function checkPinDelivery(rawPin: string): PinCheckResult {
  const pin = rawPin.replace(/\D/g, '').slice(0, 6);
  if (!/^[1-9][0-9]{5}$/.test(pin)) {
    return {
      valid: false,
      pin,
      serviceable: false,
      tier: 'invalid',
      etaLabel: 'Invalid PIN',
      message: 'Enter a valid 6-digit Indian PIN code (e.g. 712124).',
      codAvailable: false,
      freeShipping: false,
    };
  }
  const match = EXPRESS_48H_PIN_MAP.get(pin);
  if (match) {
    return {
      valid: true,
      pin,
      serviceable: true,
      tier: 'express_48h',
      area: match.area,
      etaLabel: '48 Hours Express',
      message: `${match.area} — 48-hour delivery available (within 15 km of Bhadreswar). Free Shipping & Cash on Delivery.`,
      codAvailable: true,
      freeShipping: true,
    };
  }
  return {
    valid: true,
    pin,
    serviceable: false,
    tier: 'outside_48h',
    etaLabel: 'Outside 48-Hr Zone',
    message: '48-hour delivery is only available in our 15 km Bhadreswar zone (18 saved PIN codes). Longer delivery time may apply.',
    codAvailable: true,
    freeShipping: true,
  };
}

// ---------- Area / PIN Delivery Grouping (#5) ----------

export interface AreaOrderGroup {
  key: string;
  city: string;
  pin: string;
  orderCount: number;
  pendingCount: number;
  totalValue: number;
  totalItems: number;
  orders: Order[];
}

export function groupOrdersByArea(orders: Order[]): AreaOrderGroup[] {
  const map = new Map<string, AreaOrderGroup>();
  for (const order of orders) {
    const city = (order.delivery?.city || 'Unspecified').trim() || 'Unspecified';
    const pin = (order.delivery?.pin || '------').trim() || '------';
    const key = `${city.toLowerCase()}__${pin}`;
    const existing = map.get(key) || {
      key,
      city,
      pin,
      orderCount: 0,
      pendingCount: 0,
      totalValue: 0,
      totalItems: 0,
      orders: [],
    };
    existing.orderCount += 1;
    if (order.status !== 'Delivered' && order.status !== 'Cancelled') {
      existing.pendingCount += 1;
    }
    if (order.status !== 'Cancelled') {
      existing.totalValue = Math.round((existing.totalValue + (Number(order.total) || 0)) * 100) / 100;
    }
    existing.totalItems += order.items.reduce((s, item) => s + (Number(item.quantity) || 0), 0);
    existing.orders.push(order);
    map.set(key, existing);
  }
  return Array.from(map.values()).sort(
    (a, b) => b.pendingCount - a.pendingCount || b.orderCount - a.orderCount || a.pin.localeCompare(b.pin)
  );
}

// ---------- Credit / Udhar Ledger Helpers (#1) ----------

export interface CreditLedgerSummary {
  totalBilled: number;
  totalPaid: number;
  pendingBalance: number;
  pendingCount: number;
  partialCount: number;
  settledCount: number;
  overdueCount: number;
}

export function computeCreditSummary(
  entries: CreditLedgerEntry[],
  todayIso: string = getTodayIsoDate()
): CreditLedgerSummary {
  let totalBilled = 0;
  let totalPaid = 0;
  let pendingBalance = 0;
  let pendingCount = 0;
  let partialCount = 0;
  let settledCount = 0;
  let overdueCount = 0;

  for (const e of entries) {
    const total = Number(e.totalAmount) || 0;
    const paid = Number(e.paidAmount) || 0;
    const balance = Math.max(0, Number(e.balance ?? total - paid));
    totalBilled += total;
    totalPaid += paid;
    pendingBalance += balance;
    if (e.status === 'Settled' || balance <= 0) {
      settledCount += 1;
    } else if (e.status === 'Partial' || paid > 0) {
      partialCount += 1;
    } else {
      pendingCount += 1;
    }
    if (balance > 0 && e.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(e.dueDate) && e.dueDate < todayIso) {
      overdueCount += 1;
    }
  }

  return {
    totalBilled: Math.round(totalBilled * 100) / 100,
    totalPaid: Math.round(totalPaid * 100) / 100,
    pendingBalance: Math.round(pendingBalance * 100) / 100,
    pendingCount,
    partialCount,
    settledCount,
    overdueCount,
  };
}

export function buildCreditLedgerCsv(entries: CreditLedgerEntry[]): string {
  const header = ['Entry ID', 'Shop Name', 'Owner', 'Phone', 'Order ID', 'Total', 'Paid', 'Balance', 'Due Date', 'Status', 'Notes', 'Logged By'];
  const rows = entries.map((e) => [
    csvEscape(e.id),
    csvEscape(e.shopName),
    csvEscape(e.ownerName),
    csvEscape(e.phone),
    csvEscape(e.orderId || ''),
    String(e.totalAmount),
    String(e.paidAmount),
    String(e.balance),
    csvEscape(e.dueDate || ''),
    csvEscape(e.status),
    csvEscape(e.notes),
    csvEscape(e.loggedByName),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

// ---------- Staff Attendance & Daily Wages Helpers (#4) ----------

export function computeAttendanceWage(status: AttendanceStatus, dailyWage: number): number {
  const safeWage = Math.max(0, Number(dailyWage) || 0);
  if (status === 'Present') return Math.round(safeWage * 100) / 100;
  if (status === 'Half-day') return Math.round(safeWage * 0.5 * 100) / 100;
  return 0;
}

export interface AttendanceSummary {
  presentCount: number;
  halfDayCount: number;
  absentCount: number;
  totalPayable: number;
  totalRecords: number;
}

export function computeAttendanceSummary(records: AttendanceRecord[]): AttendanceSummary {
  let presentCount = 0;
  let halfDayCount = 0;
  let absentCount = 0;
  let totalPayable = 0;
  for (const r of records) {
    if (r.status === 'Present') presentCount += 1;
    else if (r.status === 'Half-day') halfDayCount += 1;
    else absentCount += 1;
    totalPayable += Number(r.payableAmount) || 0;
  }
  return {
    presentCount,
    halfDayCount,
    absentCount,
    totalPayable: Math.round(totalPayable * 100) / 100,
    totalRecords: records.length,
  };
}

export function buildAttendanceCsv(records: AttendanceRecord[]): string {
  const header = ['ID', 'Date', 'Staff Name', 'Email', 'Role', 'Status', 'Daily Wage', 'Payable', 'Notes', 'Logged By'];
  const rows = records.map((r) => [
    csvEscape(r.id),
    csvEscape(r.date),
    csvEscape(r.staffName),
    csvEscape(r.staffEmail),
    csvEscape(r.role),
    csvEscape(r.status),
    String(r.dailyWage),
    String(r.payableAmount),
    csvEscape(r.notes),
    csvEscape(r.loggedByName),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
