import type { DeliveryLog, ManufacturingLog, Order } from '../types';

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
