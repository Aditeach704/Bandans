import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Factory,
  IndianRupee,
  PackageCheck,
  Printer,
  Search,
  Send,
  Trash2,
  TrendingUp,
  Truck,
} from 'lucide-react';
import type {
  DeliveryLog,
  DeliveryPaymentMode,
  ManagerReport,
  ManufacturingLog,
  ManufacturingUnit,
  Order,
  Product,
  UserProfile,
} from '../types';
import {
  addDeliveryLog,
  addManufacturingLog,
  deleteDeliveryLog,
  deleteManufacturingLog,
  submitManagerReport,
} from '../utils/api';
import {
  buildDeliveryCsv,
  buildManagerReportsCsv,
  buildManufacturingCsv,
  computeOperationsSummary,
  computePaymentModeTotals,
  downloadCsvFile,
  formatDurationMinutes,
  getTodayIsoDate,
} from '../utils/operationsLogic';
import { formatINR } from '../utils/storeLogic';
import { SalesInsightsSection } from './SalesInsightsSection';

// ---------- 1. MANUFACTURER WORKSTATION ----------

interface ManufacturerPanelProps {
  user: UserProfile;
  products: Product[];
  logs: ManufacturingLog[];
  onLogsChange: (next: ManufacturingLog[]) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ManufacturerPanel({
  user,
  products,
  logs,
  onLogsChange,
  onNotify,
}: ManufacturerPanelProps) {
  const today = getTodayIsoDate();
  const [date, setDate] = useState(today);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [customName, setCustomName] = useState('');
  const [quantity, setQuantity] = useState('100');
  const [unit, setUnit] = useState<ManufacturingUnit>('packs');
  const [unitCost, setUnitCost] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [filterDate, setFilterDate] = useState<'today' | 'all' | 'custom'>('today');
  const [customFilterDate, setCustomFilterDate] = useState(today);
  const [searchQuery, setSearchQuery] = useState('');

  const resolvedProductName = useMemo(() => {
    if (selectedProductId === '__custom__' || !selectedProductId) return customName.trim();
    const match = products.find((p) => p.id === selectedProductId);
    return match ? match.name : customName.trim();
  }, [selectedProductId, products, customName]);

  const batchCostPreview =
    Math.max(0, Number(quantity) || 0) * Math.max(0, Number(unitCost) || 0);

  const visibleLogs = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (filterDate === 'today' && l.date !== today) return false;
      if (filterDate === 'custom' && l.date !== customFilterDate) return false;
      if (!needle) return true;
      return [l.productName, l.notes, l.loggedByName, l.unit, l.date]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [logs, filterDate, customFilterDate, today, searchQuery]);

  const todayStats = useMemo(() => {
    const todays = logs.filter((l) => l.date === today);
    const totalCostAll = logs.reduce((s, l) => s + l.totalCost, 0);
    return {
      unitsToday: todays.reduce((s, l) => s + l.quantity, 0),
      entriesToday: todays.length,
      costToday: todays.reduce((s, l) => s + l.totalCost, 0),
      unitsAll: logs.reduce((s, l) => s + l.quantity, 0),
      totalCostAll,
    };
  }, [logs, today]);

  const productSummary = useMemo(() => {
    const map = new Map<string, { name: string; unit: string; qty: number; cost: number }>();
    for (const l of visibleLogs) {
      const key = `${l.productName.toLowerCase()}__${l.unit}`;
      const cur = map.get(key) || { name: l.productName, unit: l.unit, qty: 0, cost: 0 };
      cur.qty += l.quantity;
      cur.cost += l.totalCost;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.qty - a.qty);
  }, [visibleLogs]);

  const maxProductQty = Math.max(1, ...productSummary.map((p) => p.qty));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedProductName) {
      onNotify('Select a product or type what was manufactured.', true);
      return;
    }
    setSaving(true);
    try {
      const created = await addManufacturingLog({
        date,
        productId:
          selectedProductId && selectedProductId !== '__custom__'
            ? selectedProductId
            : undefined,
        productName: resolvedProductName,
        quantity: Number(quantity) || 0,
        unit,
        unitCost: Number(unitCost) || 0,
        notes,
      });
      onLogsChange([created, ...logs]);
      setQuantity('100');
      setUnitCost('0');
      setNotes('');
      if (selectedProductId === '__custom__' || !selectedProductId) setCustomName('');
      onNotify(`Saved: ${created.quantity} ${created.unit} of ${created.productName}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save manufacturing log.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (log: ManufacturingLog) => {
    try {
      await deleteManufacturingLog(log.id);
      onLogsChange(logs.filter((l) => l.id !== log.id));
      onNotify('Manufacturing entry removed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove entry.', true);
    }
  };

  const handleExport = () => {
    downloadCsvFile(`bandanas-manufacturing-${today}.csv`, buildManufacturingCsv(visibleLogs));
    onNotify(`Exported ${visibleLogs.length} manufacturing record(s) to CSV.`);
  };

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <div className="surface-card rounded-sm p-4 border-[#d9b875]/35">
          <div className="text-xs text-[#b8a3a7]">Manufactured Today</div>
          <div className="mt-1 font-display text-3xl tabular-nums text-[#e6cb91]">
            {todayStats.unitsToday}
          </div>
          <div className="text-[11px] text-[#c4b2b5] mt-0.5 tabular-nums">{today}</div>
        </div>
        <div className="surface-card rounded-sm p-4">
          <div className="text-xs text-[#b8a3a7]">Today&apos;s Batches</div>
          <div className="mt-1 font-display text-3xl tabular-nums text-[#fff7ec]">
            {todayStats.entriesToday}
          </div>
          <div className="text-[11px] text-[#c4b2b5] mt-0.5 tabular-nums">
            {logs.length} total logged
          </div>
        </div>
        <div className="surface-card rounded-sm p-4">
          <div className="text-xs text-[#b8a3a7]">Production Cost Today</div>
          <div className="mt-1 font-display text-3xl tabular-nums text-[#fff7ec]">
            {formatINR(todayStats.costToday)}
          </div>
          <div className="text-[11px] text-[#c4b2b5] mt-0.5 tabular-nums">
            All time: {formatINR(todayStats.totalCostAll)}
          </div>
        </div>
        <div className="surface-card rounded-sm p-4">
          <div className="text-xs text-[#b8a3a7]">Total Units (All Logs)</div>
          <div className="mt-1 font-display text-3xl tabular-nums text-[#7ed9a6]">
            {todayStats.unitsAll}
          </div>
          <div className="text-[11px] text-[#c4b2b5] mt-0.5">
            {productSummary.length} product line{productSummary.length === 1 ? '' : 's'} shown
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Entry Form */}
        <form
          onSubmit={handleSubmit}
          className="surface-card rounded-sm p-6 space-y-4 lg:col-span-5 h-fit"
        >
          <div className="flex items-center gap-2 text-[#e6cb91]">
            <Factory className="h-4 w-4" aria-hidden="true" />
            <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
              Log Today&apos;s Production
            </h2>
          </div>
          <p className="text-xs text-[#b8a3a7]">
            Record what was manufactured today and how much. Manager &amp; Admin receive these totals live.
          </p>

          <div>
            <label htmlFor="mfg-date" className="block text-xs text-[#decbc8] mb-1">
              Date *
            </label>
            <input
              id="mfg-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="mfg-prod" className="block text-xs text-[#decbc8] mb-1">
              Product Manufactured *
            </label>
            <select
              id="mfg-prod"
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="field-input rounded-sm px-3 py-2 text-sm"
            >
              <option value="">Select catalogue product…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="__custom__">+ Other / Custom item</option>
            </select>
          </div>

          {(!selectedProductId || selectedProductId === '__custom__') && (
            <div>
              <label htmlFor="mfg-custom" className="block text-xs text-[#decbc8] mb-1">
                Item Name *
              </label>
              <input
                id="mfg-custom"
                type="text"
                required={!selectedProductId || selectedProductId === '__custom__'}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. Chandan Agarbatti sticks"
                className="field-input rounded-sm px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="mfg-qty" className="block text-xs text-[#decbc8] mb-1">
                Quantity Made *
              </label>
              <input
                id="mfg-qty"
                type="number"
                min="1"
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="mfg-unit" className="block text-xs text-[#decbc8] mb-1">
                Unit
              </label>
              <select
                id="mfg-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as ManufacturingUnit)}
                className="field-input rounded-sm px-3 py-2 text-sm"
              >
                <option value="packs">Packs</option>
                <option value="pcs">Pieces (pcs)</option>
                <option value="boxes">Boxes</option>
                <option value="kg">Kilograms (kg)</option>
              </select>
            </div>
          </div>

          {/* Quick Quantity Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#b8a3a7] mr-1">Quick qty:</span>
            {['50', '100', '250', '500', '1000'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setQuantity(preset)}
                className={`px-2.5 py-1 text-[11px] rounded-sm cursor-pointer tabular-nums ${
                  quantity === preset
                    ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                    : 'border border-[#d9b875]/25 text-[#d8c7c4] hover:border-[#d9b875]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="mfg-cost" className="block text-xs text-[#decbc8] mb-1">
              Cost per {unit.replace(/s$/, '')} (₹, optional)
            </label>
            <input
              id="mfg-cost"
              type="number"
              min="0"
              step="any"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
            />
            {batchCostPreview > 0 && (
              <div className="mt-1 text-[11px] text-[#e6cb91] tabular-nums">
                Estimated batch cost: {formatINR(batchCostPreview)}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="mfg-notes" className="block text-xs text-[#decbc8] mb-1">
              Batch / Notes
            </label>
            <textarea
              id="mfg-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Shift details, raw material used, quality notes…"
              className="field-input rounded-sm px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="gold-button w-full rounded-sm py-2.5 text-xs font-semibold cursor-pointer"
          >
            {saving ? 'Saving entry…' : 'Add Manufactured Entry'}
          </button>
        </form>

        {/* Logs Table + Output Bars */}
        <div className="space-y-6 lg:col-span-7">
          <div className="surface-card rounded-sm overflow-hidden flex flex-col">
            <div className="flex flex-col gap-3 border-b border-[#d9b875]/16 bg-[#220914] px-5 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-[#fff7ec]">
                  Production Log ({visibleLogs.length})
                </h3>
                <button
                  type="button"
                  onClick={handleExport}
                  className="outline-button inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFilterDate('today')}
                    className={`px-2.5 py-1 text-xs rounded-sm cursor-pointer ${
                      filterDate === 'today'
                        ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                        : 'border border-[#d9b875]/20 text-[#c9b7ba]'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterDate('all')}
                    className={`px-2.5 py-1 text-xs rounded-sm cursor-pointer ${
                      filterDate === 'all'
                        ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                        : 'border border-[#d9b875]/20 text-[#c9b7ba]'
                    }`}
                  >
                    All Dates
                  </button>
                  <input
                    type="date"
                    aria-label="Filter manufacturing log date"
                    value={customFilterDate}
                    onChange={(e) => {
                      setCustomFilterDate(e.target.value);
                      setFilterDate('custom');
                    }}
                    className="field-input w-auto rounded-sm px-2 py-1 text-[11px] tabular-nums"
                  />
                </div>
                <div className="relative flex-1 min-w-[160px]">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#b8a3a7]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search item, staff, notes…"
                    className="field-input rounded-sm py-1 pl-8 pr-2.5 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              {visibleLogs.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#c4b2b5]">
                  No production entries match this filter yet.
                </div>
              ) : (
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#d9b875]/12 text-[#d9b875]">
                      <th className="py-3 px-4 font-medium">Date</th>
                      <th className="py-3 px-4 font-medium">Item</th>
                      <th className="py-3 px-4 font-medium text-right">Qty</th>
                      <th className="py-3 px-4 font-medium text-right">Cost</th>
                      <th className="py-3 px-4 font-medium">By</th>
                      <th className="py-3 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d9b875]/10">
                    {visibleLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#2a0c19]/40">
                        <td className="py-3 px-4 tabular-nums text-[#c9b7ba] whitespace-nowrap">
                          {log.date}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#fff7ec]">{log.productName}</div>
                          {log.notes && (
                            <div className="text-[11px] text-[#b8a3a7] mt-0.5">{log.notes}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-[#e6cb91] whitespace-nowrap font-semibold">
                          {log.quantity} {log.unit}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-[#fff7ec] whitespace-nowrap">
                          {formatINR(log.totalCost)}
                        </td>
                        <td className="py-3 px-4 text-[#b8a3a7]">{log.loggedByName}</td>
                        <td className="py-3 px-4 text-right">
                          {(user.role === 'admin' || log.loggedByUid === user.id) && (
                            <button
                              type="button"
                              aria-label={`Delete ${log.productName}`}
                              onClick={() => handleDelete(log)}
                              className="p-1 text-[#c9b7ba] hover:text-[#f0a8a8] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {productSummary.length > 0 && (
            <div className="surface-card rounded-sm p-5 space-y-3">
              <h3 className="text-sm font-medium text-[#fff7ec]">
                Output Breakdown (Filtered View)
              </h3>
              <div className="space-y-2.5">
                {productSummary.map((row) => (
                  <div key={`${row.name}-${row.unit}`} className="space-y-1">
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="font-medium text-[#fff7ec] truncate">{row.name}</span>
                      <span className="tabular-nums text-[#e6cb91] shrink-0">
                        {row.qty} {row.unit} · {formatINR(row.cost)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#381423] overflow-hidden">
                      <div
                        className="h-full bg-[#d9b875]"
                        style={{ width: `${Math.round((row.qty / maxProductQty) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- 2. DELIVERY LOG PANEL ----------

interface DeliveryLogPanelProps {
  user: UserProfile;
  orders: Order[];
  logs: DeliveryLog[];
  onLogsChange: (next: DeliveryLog[]) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function DeliveryLogPanel({
  user,
  orders,
  logs,
  onLogsChange,
  onNotify,
}: DeliveryLogPanelProps) {
  const today = getTodayIsoDate();
  const [date, setDate] = useState(today);
  const [orderId, setOrderId] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [itemsSummary, setItemsSummary] = useState('');
  const [deliveredQty, setDeliveredQty] = useState('0');
  const [pendingQty, setPendingQty] = useState('0');
  const [timeTakenMinutes, setTimeTakenMinutes] = useState('30');
  const [moneyCollected, setMoneyCollected] = useState('0');
  const [paymentMode, setPaymentMode] = useState<DeliveryPaymentMode>('cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [filterDate, setFilterDate] = useState<'today' | 'all' | 'custom'>('today');
  const [customFilterDate, setCustomFilterDate] = useState(today);
  const [searchQuery, setSearchQuery] = useState('');

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'Delivered' && o.status !== 'Cancelled'),
    [orders]
  );

  const todayStats = useMemo(() => {
    const todays = logs.filter((l) => l.date === today);
    const modes = computePaymentModeTotals(todays);
    return {
      deliveredQty: todays.reduce((s, l) => s + l.deliveredQty, 0),
      pendingQty: todays.reduce((s, l) => s + l.pendingQty, 0),
      minutes: todays.reduce((s, l) => s + l.timeTakenMinutes, 0),
      cash: modes.total,
      modes,
    };
  }, [logs, today]);

  const visibleLogs = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (filterDate === 'today' && l.date !== today) return false;
      if (filterDate === 'custom' && l.date !== customFilterDate) return false;
      if (!needle) return true;
      return [l.itemsSummary, l.recipientName || '', l.orderId || '', l.loggedByName, l.notes]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [logs, filterDate, customFilterDate, today, searchQuery]);

  const visibleModes = useMemo(() => computePaymentModeTotals(visibleLogs), [visibleLogs]);

  const handleAutofillOrder = (selectedId: string) => {
    if (!selectedId) return;
    const match = orders.find((o) => o.id === selectedId);
    if (!match) return;
    setOrderId(match.id);
    setRecipientName(`${match.delivery.recipient} (${match.delivery.city})`);
    setItemsSummary(match.items.map((i) => `${i.name} x${i.quantity}`).join(', '));
    setDeliveredQty(String(match.items.reduce((s, i) => s + i.quantity, 0)));
    setPendingQty('0');
    setMoneyCollected(String(match.total));
    setPaymentMode('cash');
    onNotify(`Filled delivery details from order ${match.id}.`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await addDeliveryLog({
        date,
        orderId: orderId.trim() || undefined,
        recipientName: recipientName.trim() || undefined,
        itemsSummary,
        deliveredQty: Number(deliveredQty) || 0,
        pendingQty: Number(pendingQty) || 0,
        timeTakenMinutes: Number(timeTakenMinutes) || 0,
        moneyCollected: Number(moneyCollected) || 0,
        paymentMode,
        notes,
      });
      onLogsChange([created, ...logs]);
      setOrderId('');
      setRecipientName('');
      setItemsSummary('');
      setDeliveredQty('0');
      setPendingQty('0');
      setTimeTakenMinutes('30');
      setMoneyCollected('0');
      setNotes('');
      onNotify(`Delivery log saved — ${formatINR(created.moneyCollected)} collected.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save delivery log.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (log: DeliveryLog) => {
    try {
      await deleteDeliveryLog(log.id);
      onLogsChange(logs.filter((l) => l.id !== log.id));
      onNotify('Delivery entry removed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove entry.', true);
    }
  };

  const handleExport = () => {
    downloadCsvFile(`bandanas-delivery-${today}.csv`, buildDeliveryCsv(visibleLogs));
    onNotify(`Exported ${visibleLogs.length} delivery record(s) to CSV.`);
  };

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <div className="surface-card rounded-sm p-4 border-[#d9b875]/35">
          <div className="text-xs text-[#b8a3a7]">Delivered Qty Today</div>
          <div className="mt-1 font-display text-3xl tabular-nums text-[#7ed9a6]">
            {todayStats.deliveredQty}
          </div>
          <div className="text-[11px] text-[#c4b2b5] mt-0.5 tabular-nums">{today}</div>
        </div>
        <div className="surface-card rounded-sm p-4">
          <div className="text-xs text-[#b8a3a7]">Left to Deliver</div>
          <div className="mt-1 font-display text-3xl tabular-nums text-[#e6cb91]">
            {todayStats.pendingQty}
          </div>
          <div className="text-[11px] text-[#c4b2b5] mt-0.5">
            {activeOrders.length} pending online order{activeOrders.length === 1 ? '' : 's'}
          </div>
        </div>
        <div className="surface-card rounded-sm p-4">
          <div className="text-xs text-[#b8a3a7]">Time Taken Today</div>
          <div className="mt-1 font-display text-3xl tabular-nums text-[#fff7ec]">
            {formatDurationMinutes(todayStats.minutes)}
          </div>
          <div className="text-[11px] text-[#c4b2b5] mt-0.5 tabular-nums">
            {logs.filter((l) => l.date === today).length} run(s) logged
          </div>
        </div>
        <div className="surface-card rounded-sm p-4">
          <div className="text-xs text-[#b8a3a7]">Money Collected Today</div>
          <div className="mt-1 font-display text-3xl tabular-nums text-[#e6cb91]">
            {formatINR(todayStats.cash)}
          </div>
          <div className="text-[11px] text-[#c4b2b5] mt-0.5 tabular-nums">
            Cash {formatINR(todayStats.modes.cash)} · UPI {formatINR(todayStats.modes.upi)}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="surface-card rounded-sm p-6 space-y-4 lg:col-span-5 h-fit"
        >
          <div className="flex items-center gap-2 text-[#e6cb91]">
            <Truck className="h-4 w-4" aria-hidden="true" />
            <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
              Log Delivery Run
            </h2>
          </div>
          <p className="text-xs text-[#b8a3a7]">
            Record what was delivered, how much is left to deliver, time taken, and cash/UPI collected.
          </p>

          {activeOrders.length > 0 && (
            <div>
              <label htmlFor="del-autofill" className="block text-xs text-[#e6cb91] font-medium mb-1">
                Auto-fill from Pending Online Order
              </label>
              <select
                id="del-autofill"
                value=""
                onChange={(e) => handleAutofillOrder(e.target.value)}
                className="field-input rounded-sm px-3 py-2 text-xs"
              >
                <option value="">Choose an order to auto-fill…</option>
                {activeOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.id} · {o.delivery.recipient} · {formatINR(o.total)} ({o.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="del-date" className="block text-xs text-[#decbc8] mb-1">
                Date *
              </label>
              <input
                id="del-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="del-oid" className="block text-xs text-[#decbc8] mb-1">
                Order ID (optional)
              </label>
              <input
                id="del-oid"
                type="text"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="BND-…"
                className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="del-rec" className="block text-xs text-[#decbc8] mb-1">
              Shop / Customer / Area
            </label>
            <input
              id="del-rec"
              type="text"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="e.g. Bhadreswar market / Maa Kali Bhandar"
              className="field-input rounded-sm px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="del-items" className="block text-xs text-[#decbc8] mb-1">
              What Was Delivered *
            </label>
            <input
              id="del-items"
              type="text"
              required
              value={itemsSummary}
              onChange={(e) => setItemsSummary(e.target.value)}
              placeholder="e.g. Yellow Pack x20, Pink Pack x15"
              className="field-input rounded-sm px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="del-qty" className="block text-xs text-[#decbc8] mb-1">
                Qty Delivered
              </label>
              <input
                id="del-qty"
                type="number"
                min="0"
                step="any"
                value={deliveredQty}
                onChange={(e) => setDeliveredQty(e.target.value)}
                className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="del-left" className="block text-xs text-[#decbc8] mb-1">
                Left to Deliver
              </label>
              <input
                id="del-left"
                type="number"
                min="0"
                step="any"
                value={pendingQty}
                onChange={(e) => setPendingQty(e.target.value)}
                className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="del-time" className="block text-xs text-[#decbc8] mb-1">
                Time Taken (mins)
              </label>
              <input
                id="del-time"
                type="number"
                min="0"
                step="1"
                value={timeTakenMinutes}
                onChange={(e) => setTimeTakenMinutes(e.target.value)}
                className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="del-money" className="block text-xs text-[#decbc8] mb-1">
                Money Taken (₹)
              </label>
              <input
                id="del-money"
                type="number"
                min="0"
                step="any"
                value={moneyCollected}
                onChange={(e) => setMoneyCollected(e.target.value)}
                className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          {/* Quick Time Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#b8a3a7] mr-1">Quick time:</span>
            {['15', '30', '45', '60', '90', '120'].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setTimeTakenMinutes(mins)}
                className={`px-2 py-1 text-[11px] rounded-sm cursor-pointer tabular-nums ${
                  timeTakenMinutes === mins
                    ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                    : 'border border-[#d9b875]/25 text-[#d8c7c4] hover:border-[#d9b875]'
                }`}
              >
                {formatDurationMinutes(Number(mins))}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="del-mode" className="block text-xs text-[#decbc8] mb-1">
              Payment Mode
            </label>
            <select
              id="del-mode"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as DeliveryPaymentMode)}
              className="field-input rounded-sm px-3 py-2 text-sm"
            >
              <option value="cash">Cash (COD)</option>
              <option value="upi">UPI / Online</option>
              <option value="mixed">Cash + UPI</option>
            </select>
          </div>

          <div>
            <label htmlFor="del-notes" className="block text-xs text-[#decbc8] mb-1">
              Notes
            </label>
            <textarea
              id="del-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Pending balance, customer feedback, route delay…"
              className="field-input rounded-sm px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="gold-button w-full rounded-sm py-2.5 text-xs font-semibold cursor-pointer"
          >
            {saving ? 'Saving log…' : 'Save Delivery Update'}
          </button>
        </form>

        {/* Logs Table + Payment Mode Breakdown */}
        <div className="space-y-6 lg:col-span-7">
          <div className="surface-card rounded-sm overflow-hidden flex flex-col">
            <div className="flex flex-col gap-3 border-b border-[#d9b875]/16 bg-[#220914] px-5 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-[#fff7ec]">
                  Delivery Log ({visibleLogs.length})
                </h3>
                <button
                  type="button"
                  onClick={handleExport}
                  className="outline-button inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFilterDate('today')}
                    className={`px-2.5 py-1 text-xs rounded-sm cursor-pointer ${
                      filterDate === 'today'
                        ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                        : 'border border-[#d9b875]/20 text-[#c9b7ba]'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterDate('all')}
                    className={`px-2.5 py-1 text-xs rounded-sm cursor-pointer ${
                      filterDate === 'all'
                        ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                        : 'border border-[#d9b875]/20 text-[#c9b7ba]'
                    }`}
                  >
                    All Dates
                  </button>
                  <input
                    type="date"
                    aria-label="Filter delivery log date"
                    value={customFilterDate}
                    onChange={(e) => {
                      setCustomFilterDate(e.target.value);
                      setFilterDate('custom');
                    }}
                    className="field-input w-auto rounded-sm px-2 py-1 text-[11px] tabular-nums"
                  />
                </div>
                <div className="relative flex-1 min-w-[160px]">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#b8a3a7]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search shop, order ID, items…"
                    className="field-input rounded-sm py-1 pl-8 pr-2.5 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              {visibleLogs.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#c4b2b5]">
                  No delivery updates match this filter yet.
                </div>
              ) : (
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#d9b875]/12 text-[#d9b875]">
                      <th className="py-3 px-4 font-medium">Date</th>
                      <th className="py-3 px-4 font-medium">Delivered Items</th>
                      <th className="py-3 px-4 font-medium text-right">Done / Left</th>
                      <th className="py-3 px-4 font-medium text-right">Time</th>
                      <th className="py-3 px-4 font-medium text-right">Money</th>
                      <th className="py-3 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d9b875]/10">
                    {visibleLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#2a0c19]/40">
                        <td className="py-3 px-4 tabular-nums text-[#c9b7ba] whitespace-nowrap">
                          {log.date}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#fff7ec]">{log.itemsSummary}</div>
                          <div className="text-[11px] text-[#b8a3a7]">
                            {log.recipientName ? `${log.recipientName} · ` : ''}
                            {log.orderId ? `${log.orderId} · ` : ''}
                            {log.loggedByName}
                            {log.notes ? ` · ${log.notes}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                          <span className="text-[#7ed9a6] font-semibold">{log.deliveredQty}</span>
                          <span className="text-[#8e7a7f]"> / </span>
                          <span className="text-[#e6cb91]">{log.pendingQty}</span>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-[#d8c7c4] whitespace-nowrap">
                          {formatDurationMinutes(log.timeTakenMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[#e6cb91]">
                            {formatINR(log.moneyCollected)}
                          </div>
                          <div className="text-[10px] text-[#b8a3a7] capitalize">
                            {log.paymentMode}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {(user.role === 'admin' || log.loggedByUid === user.id) && (
                            <button
                              type="button"
                              aria-label={`Delete delivery log ${log.id}`}
                              onClick={() => handleDelete(log)}
                              className="p-1 text-[#c9b7ba] hover:text-[#f0a8a8] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="surface-card rounded-sm p-5 grid gap-4 grid-cols-2 sm:grid-cols-4 text-xs">
            <div>
              <div className="text-[#b8a3a7]">Cash Collected</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-[#e6cb91]">
                {formatINR(visibleModes.cash)}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">UPI Collected</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-[#7ed9a6]">
                {formatINR(visibleModes.upi)}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Mixed Mode</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-[#fff7ec]">
                {formatINR(visibleModes.mixed)}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Filtered Total</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-[#e6cb91]">
                {formatINR(visibleModes.total)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- 3. MANAGER EXECUTIVE HUB ----------

interface ManagerHubPanelProps {
  orders: Order[];
  manufacturingLogs: ManufacturingLog[];
  deliveryLogs: DeliveryLog[];
  reports: ManagerReport[];
  onReportsChange: (next: ManagerReport[]) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ManagerHubPanel({
  orders,
  manufacturingLogs,
  deliveryLogs,
  reports,
  onReportsChange,
  onNotify,
}: ManagerHubPanelProps) {
  const today = getTodayIsoDate();
  const [scope, setScope] = useState<'today' | 'all' | 'custom'>('today');
  const [customDate, setCustomDate] = useState(today);
  const [extraExpenses, setExtraExpenses] = useState('0');
  const [periodLabel, setPeriodLabel] = useState(`Daily Report (${today})`);
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [reportFilter, setReportFilter] = useState<'all' | 'Submitted' | 'Reviewed'>('all');

  const effectiveDateFilter = scope === 'all' ? 'all' : scope === 'today' ? today : customDate;

  const summary = useMemo(
    () =>
      computeOperationsSummary(
        orders,
        manufacturingLogs,
        deliveryLogs,
        Number(extraExpenses) || 0,
        effectiveDateFilter
      ),
    [orders, manufacturingLogs, deliveryLogs, extraExpenses, effectiveDateFilter]
  );

  const profitMarginPct =
    summary.totalRevenue > 0
      ? Math.round((summary.totalProfit / summary.totalRevenue) * 100)
      : 0;

  const scopedDeliveries = useMemo(
    () =>
      effectiveDateFilter === 'all'
        ? deliveryLogs.slice(0, 8)
        : deliveryLogs.filter((l) => l.date === effectiveDateFilter),
    [deliveryLogs, effectiveDateFilter]
  );

  const visibleReports = useMemo(() => {
    if (reportFilter === 'all') return reports;
    return reports.filter((r) => r.status === reportFilter);
  }, [reports, reportFilter]);

  const handleAddExtra = (amount: number) => {
    const next = Math.max(0, (Number(extraExpenses) || 0) + amount);
    setExtraExpenses(String(next));
  };

  const handleSendReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const report = await submitManagerReport({
        date: scope === 'custom' ? customDate : today,
        periodLabel:
          periodLabel.trim() ||
          (scope === 'all' ? 'Overall Combined Report' : `Daily Report (${effectiveDateFilter})`),
        totalRevenue: summary.totalRevenue,
        cashCollected: summary.cashCollected,
        manufacturingCost: summary.manufacturingCost,
        extraExpenses: summary.extraExpenses,
        totalProfit: summary.totalProfit,
        totalManufacturedUnits: summary.totalManufacturedUnits,
        totalDeliveredQty: summary.totalDeliveredQty,
        totalLeftToDeliver: summary.totalLeftToDeliver,
        totalDeliveryMinutes: summary.totalDeliveryMinutes,
        totalOrders: summary.totalOrders,
        deliveredOrders: summary.deliveredOrders,
        pendingOrders: summary.pendingOrders,
        notes,
      });
      onReportsChange([report, ...reports]);
      setNotes('');
      onNotify(`Report ${report.id} sent to Admin account successfully!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not send report to Admin.', true);
    } finally {
      setSending(false);
    }
  };

  const handleExportReports = () => {
    downloadCsvFile(`bandanas-manager-reports-${today}.csv`, buildManagerReportsCsv(reports));
    onNotify(`Exported ${reports.length} manager report(s) to CSV.`);
  };

  return (
    <div className="space-y-8">
      {/* Scope Switcher & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
            Manager Combined Command View
          </h2>
          <p className="text-xs text-[#b8a3a7]">
            Pulls live data from Manufacturer, Delivery, and Customer Orders automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setScope('today');
              setPeriodLabel(`Daily Report (${today})`);
            }}
            className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer ${
              scope === 'today'
                ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                : 'border border-[#d9b875]/20 text-[#d8c7c4]'
            }`}
          >
            Today ({today})
          </button>
          <button
            type="button"
            onClick={() => {
              setScope('all');
              setPeriodLabel('Overall Combined Report');
            }}
            className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer ${
              scope === 'all'
                ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                : 'border border-[#d9b875]/20 text-[#d8c7c4]'
            }`}
          >
            All Time
          </button>
          <input
            type="date"
            aria-label="Filter report date"
            value={customDate}
            onChange={(e) => {
              setCustomDate(e.target.value);
              setScope('custom');
              setPeriodLabel(`Daily Report (${e.target.value})`);
            }}
            className="field-input w-auto rounded-sm px-2.5 py-1 text-xs tabular-nums"
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleExportReports}
            className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reports CSV</span>
          </button>
        </div>
      </div>

      {/* Combined KPI Grid */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="surface-card rounded-sm p-4 border-[#d9b875]/40">
          <div className="flex items-center gap-1.5 text-xs text-[#d9b875]">
            <IndianRupee className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Total Revenue</span>
          </div>
          <div className="mt-1.5 font-display text-2xl tabular-nums text-[#fff7ec]">
            {formatINR(summary.totalRevenue)}
          </div>
        </div>

        <div className="surface-card rounded-sm p-4 border-[#7ed9a6]/35">
          <div className="flex items-center gap-1.5 text-xs text-[#7ed9a6]">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Net Profit</span>
          </div>
          <div
            className={`mt-1.5 font-display text-2xl tabular-nums ${
              summary.totalProfit >= 0 ? 'text-[#7ed9a6]' : 'text-[#f0a8a8]'
            }`}
          >
            {formatINR(summary.totalProfit)}
          </div>
          <div className="text-[11px] text-[#b8a3a7] tabular-nums">
            Margin: {profitMarginPct}%
          </div>
        </div>

        <div className="surface-card rounded-sm p-4">
          <div className="text-xs text-[#b8a3a7]">Cash Collected</div>
          <div className="mt-1.5 font-display text-2xl tabular-nums text-[#e6cb91]">
            {formatINR(summary.cashCollected)}
          </div>
          <div className="text-[11px] text-[#b8a3a7] tabular-nums">
            Online paid: {formatINR(summary.paidOrderRevenue)}
          </div>
        </div>

        <div className="surface-card rounded-sm p-4">
          <div className="text-xs text-[#b8a3a7]">Mfg Cost &amp; Extra</div>
          <div className="mt-1.5 font-display text-2xl tabular-nums text-[#fff7ec]">
            {formatINR(summary.manufacturingCost + summary.extraExpenses)}
          </div>
          <div className="text-[11px] text-[#b8a3a7] tabular-nums">
            Mfg {formatINR(summary.manufacturingCost)} + {formatINR(summary.extraExpenses)}
          </div>
        </div>

        <div className="surface-card rounded-sm p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#e6cb91]">
            <Factory className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Total Generated</span>
          </div>
          <div className="mt-1.5 font-display text-2xl tabular-nums text-[#fff7ec]">
            {summary.totalManufacturedUnits}
          </div>
          <div className="text-[11px] text-[#b8a3a7] tabular-nums">
            {summary.manufacturingEntries} batch{summary.manufacturingEntries === 1 ? '' : 'es'}
          </div>
        </div>

        <div className="surface-card rounded-sm p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#e6cb91]">
            <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delivery Done / Left</span>
          </div>
          <div className="mt-1.5 font-display text-2xl tabular-nums text-[#fff7ec]">
            {summary.totalDeliveredQty} / {summary.totalLeftToDeliver}
          </div>
          <div className="flex items-center gap-1 text-[11px] text-[#b8a3a7] tabular-nums">
            <Clock className="h-3 w-3" aria-hidden="true" />
            <span>
              {formatDurationMinutes(summary.totalDeliveryMinutes)} · {summary.deliveredOrders}/
              {summary.totalOrders}
            </span>
          </div>
        </div>
      </div>

      {/* Send to Admin + Breakdown Tables */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSendReport}
          className="surface-card rounded-sm p-6 space-y-4 lg:col-span-6 border-[#d9b875]/35"
        >
          <div className="flex items-center gap-2">
            <Send className="h-4 w-4 text-[#e6cb91]" aria-hidden="true" />
            <h3 className="font-display text-2xl font-medium text-[#fff7ec]">
              Send All Data to Admin Account
            </h3>
          </div>
          <p className="text-xs text-[#b8a3a7]">
            Sends revenue, profit, manufacturing totals, delivery collections, and notes straight to both Admin owners in real time.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="mgr-period" className="block text-xs text-[#decbc8] mb-1">
                Report Title / Period *
              </label>
              <input
                id="mgr-period"
                type="text"
                required
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                className="field-input rounded-sm px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="mgr-extra" className="block text-xs text-[#decbc8] mb-1">
                Extra Expenses (Fuel, Staff, etc. ₹)
              </label>
              <input
                id="mgr-extra"
                type="number"
                min="0"
                step="any"
                value={extraExpenses}
                onChange={(e) => setExtraExpenses(e.target.value)}
                className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#b8a3a7] mr-1">Add expense:</span>
            {[
              { label: '+₹100 Fuel', val: 100 },
              { label: '+₹250 Labour', val: 250 },
              { label: '+₹500 Pack', val: 500 },
              { label: '+₹1000 Raw', val: 1000 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => handleAddExtra(p.val)}
                className="outline-button rounded-sm px-2.5 py-1 text-[11px] cursor-pointer tabular-nums"
              >
                {p.label}
              </button>
            ))}
            {Number(extraExpenses) > 0 && (
              <button
                type="button"
                onClick={() => setExtraExpenses('0')}
                className="text-[11px] text-[#f0a8a8] hover:underline px-2 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div>
            <label htmlFor="mgr-notes" className="block text-xs text-[#decbc8] mb-1">
              Manager Summary / Notes for Admin
            </label>
            <textarea
              id="mgr-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Cash handed over, raw materials needed, pending customer follow-ups…"
              className="field-input rounded-sm px-3 py-2 text-xs"
            />
          </div>

          <div className="rounded-sm bg-[#220914] border border-[#d9b875]/18 px-4 py-3 text-xs space-y-1 text-[#dfd0cc] tabular-nums">
            <div className="flex justify-between">
              <span>Revenue</span>
              <span className="text-[#fff7ec] font-medium">{formatINR(summary.totalRevenue)}</span>
            </div>
            <div className="flex justify-between">
              <span>Manufacturing + Extra Expenses</span>
              <span>−{formatINR(summary.manufacturingCost + summary.extraExpenses)}</span>
            </div>
            <div className="flex justify-between border-t border-[#d9b875]/15 pt-1 font-semibold">
              <span>Net Profit to Send ({profitMarginPct}%)</span>
              <span className={summary.totalProfit >= 0 ? 'text-[#7ed9a6]' : 'text-[#f0a8a8]'}>
                {formatINR(summary.totalProfit)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={sending}
            className="gold-button w-full inline-flex items-center justify-center gap-2 rounded-sm py-3 text-xs font-semibold cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sending ? 'Sending to Admin…' : 'Send Complete Report to Admin'}</span>
          </button>
        </form>

        {/* Breakdown Side Column */}
        <div className="space-y-6 lg:col-span-6">
          <div className="surface-card rounded-sm overflow-hidden">
            <div className="border-b border-[#d9b875]/16 bg-[#220914] px-5 py-3.5">
              <h3 className="text-sm font-medium text-[#fff7ec]">
                Manufacturing Generation Breakdown
              </h3>
            </div>
            {summary.manufacturingBreakdown.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#b8a3a7]">
                No manufacturing entries recorded for this period yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#d9b875]/12 text-[#d9b875]">
                    <th className="py-2.5 px-4 font-medium">Product</th>
                    <th className="py-2.5 px-4 font-medium text-right">Generated</th>
                    <th className="py-2.5 px-4 font-medium text-right">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#d9b875]/10">
                  {summary.manufacturingBreakdown.map((row) => (
                    <tr key={`${row.productName}-${row.unit}`}>
                      <td className="py-2.5 px-4 text-[#fff7ec] font-medium">{row.productName}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-[#e6cb91]">
                        {row.quantity} {row.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-[#c9b7ba]">
                        {formatINR(row.totalCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="surface-card rounded-sm overflow-hidden">
            <div className="border-b border-[#d9b875]/16 bg-[#220914] px-5 py-3.5">
              <h3 className="text-sm font-medium text-[#fff7ec]">
                Delivery Runs Summary ({scopedDeliveries.length})
              </h3>
            </div>
            {scopedDeliveries.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#b8a3a7]">
                No delivery runs recorded for this period yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#d9b875]/12 text-[#d9b875]">
                    <th className="py-2.5 px-4 font-medium">Route / Items</th>
                    <th className="py-2.5 px-4 font-medium text-right">Done / Left</th>
                    <th className="py-2.5 px-4 font-medium text-right">Collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#d9b875]/10">
                  {scopedDeliveries.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[#fff7ec]">{d.itemsSummary}</div>
                        <div className="text-[11px] text-[#b8a3a7]">
                          {d.recipientName || d.loggedByName} · {formatDurationMinutes(d.timeTakenMinutes)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-[#e6cb91] whitespace-nowrap">
                        {d.deliveredQty} / {d.pendingQty}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-[#7ed9a6] whitespace-nowrap">
                        {formatINR(d.moneyCollected)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Live Sales Chart & Best Sellers */}
      <SalesInsightsSection orders={orders} />

      {/* Submitted Reports History */}
      <div className="surface-card rounded-sm overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9b875]/16 bg-[#220914] px-5 py-3.5">
          <h3 className="text-sm font-medium text-[#fff7ec]">
            Reports Sent to Admin ({visibleReports.length})
          </h3>
          <div className="flex items-center gap-1">
            {(['all', 'Submitted', 'Reviewed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setReportFilter(st)}
                className={`px-2.5 py-1 text-[11px] rounded-sm cursor-pointer ${
                  reportFilter === st
                    ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                    : 'border border-[#d9b875]/20 text-[#c9b7ba]'
                }`}
              >
                {st === 'all' ? 'All' : st}
              </button>
            ))}
          </div>
        </div>
        {visibleReports.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#b8a3a7]">
            No reports match this filter yet.
          </div>
        ) : (
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#d9b875]/12 text-[#d9b875]">
                <th className="py-3 px-4 font-medium">Report</th>
                <th className="py-3 px-4 font-medium text-right">Revenue</th>
                <th className="py-3 px-4 font-medium text-right">Profit</th>
                <th className="py-3 px-4 font-medium text-right">Made</th>
                <th className="py-3 px-4 font-medium text-right">Cash</th>
                <th className="py-3 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d9b875]/10">
              {visibleReports.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#fff7ec]">{r.periodLabel}</div>
                    <div className="text-[11px] text-[#b8a3a7] tabular-nums">
                      {r.id} · {r.date} · Sent by {r.sentByName}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#fff7ec]">
                    {formatINR(r.totalRevenue)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right tabular-nums font-semibold ${
                      r.totalProfit >= 0 ? 'text-[#7ed9a6]' : 'text-[#f0a8a8]'
                    }`}
                  >
                    {formatINR(r.totalProfit)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#e6cb91]">
                    {r.totalManufacturedUnits}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#fff7ec]">
                    {formatINR(r.cashCollected)}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 ${
                        r.status === 'Reviewed' ? 'text-[#7ed9a6]' : 'text-[#e6cb91]'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{r.status}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
