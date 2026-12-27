import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Box,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Factory,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  User as UserIcon,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AdminUserRow,
  AttendanceRecord,
  CreditLedgerEntry,
  DeliveryLog,
  ManagerReport,
  ManufacturingLog,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCategory,
  StaffDepartment,
  StaffSummary,
  StockAlert,
  UserProfile,
} from '../types';
import { ORDER_STATUS_OPTIONS, PAYMENT_STATUS_OPTIONS } from '../data/seedCatalog';
import {
  deleteStockAlert,
  fetchAttendanceRecords,
  fetchCreditLedger,
  fetchDeliveryLogs,
  fetchManagerReports,
  fetchManufacturingLogs,
  fetchStaffCustomers,
  fetchStaffInventory,
  fetchStaffOrders,
  fetchStaffSummary,
  fetchStockAlerts,
  openSafeEventSource,
  updateStaffOrder,
} from '../utils/api';
import {
  buildDeliveryCsv,
  buildManufacturingCsv,
  buildOrdersCsv,
  checkPinDelivery,
  computeCreditSummary,
  computeOperationsSummary,
  downloadCsvFile,
  formatDurationMinutes,
  getTodayIsoDate,
  groupOrdersByArea,
} from '../utils/operationsLogic';
import {
  buildGoogleMapsUrl,
  formatINR,
  formatProductPriceDisplay,
  getCategoryLabel,
  getLowStockSummary,
  LOW_STOCK_THRESHOLD,
} from '../utils/storeLogic';
import { DashboardShell, type DrawerNavGroup, type DrawerQuickAction } from './DashboardShell';
import { DeliveryRunSheetModal } from './DeliveryRunSheetModal';
import { ProductArtwork } from './ProductArtwork';
import { ProfileSecuritySection } from './ProfileSecuritySection';
import { SalesInsightsSection } from './SalesInsightsSection';
import {
  DeliveryLogPanel,
  ManagerHubPanel,
  ManufacturerPanel,
} from './StaffOperationsPanels';
import { AttendancePanel, CreditLedgerPanel } from './OperationsAddonPanels';

interface StaffDashboardViewProps {
  user: UserProfile;
  onOpenInvoice?: (order: Order) => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type StaffTab =
  | 'workstation'
  | 'manufacturing'
  | 'delivery_log'
  | 'orders'
  | 'credit_ledger'
  | 'attendance'
  | 'reports'
  | 'sales'
  | 'inventory'
  | 'alerts'
  | 'customers'
  | 'profile';

const ROLE_CARDS: {
  id: StaffDepartment;
  title: string;
  subtitle: string;
  highlights: string;
  Icon: typeof Factory;
}[] = [
  {
    id: 'manufacturer',
    title: 'Manufacturer',
    subtitle: 'Daily production & batch logs',
    highlights: 'Add what was manufactured today, quantity made, unit cost, quick presets, and batch notes.',
    Icon: Factory,
  },
  {
    id: 'delivery',
    title: 'Delivery',
    subtitle: 'Runs, orders & cash collection',
    highlights: 'Log delivered items, left to deliver, time taken, money collected, and manage live orders.',
    Icon: Truck,
  },
  {
    id: 'manager',
    title: 'Manager',
    subtitle: 'Revenue, profit & Admin report',
    highlights: 'View all combined data (revenue, profit, generation, deliveries) and send reports to Admin.',
    Icon: LayoutDashboard,
  },
];

export function StaffDashboardView({
  user,
  onOpenInvoice,
  onUserUpdated,
  onLogout,
  onNotify,
}: StaffDashboardViewProps) {
  const [department, setDepartment] = useState<StaffDepartment | null>(null);
  const [tab, setTab] = useState<StaffTab>('workstation');
  const [deliveryView, setDeliveryView] = useState<'log' | 'orders'>('log');

  const [summary, setSummary] = useState<StaffSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [inventory, setInventory] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<AdminUserRow[]>([]);
  const [stockAlertRows, setStockAlertRows] = useState<StockAlert[]>([]);
  const [manufacturingLogs, setManufacturingLogs] = useState<ManufacturingLog[]>([]);
  const [deliveryLogs, setDeliveryLogs] = useState<DeliveryLog[]>([]);
  const [managerReports, setManagerReports] = useState<ManagerReport[]>([]);
  const [creditEntries, setCreditEntries] = useState<CreditLedgerEntry[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters & OP controls
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [orderPinZone, setOrderPinZone] = useState<'all' | 'express' | 'outside'>('all');
  const [orderSort, setOrderSort] = useState<'newest' | 'oldest' | 'highest' | 'lowest' | 'pin'>('newest');
  const [orderViewMode, setOrderViewMode] = useState<'list' | 'area'>('list');
  const [query, setQuery] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkAssignee, setBulkAssignee] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [runSheetOpen, setRunSheetOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [invQuery, setInvQuery] = useState('');
  const [invCategory, setInvCategory] = useState<'all' | ProductCategory>('all');
  const [invStockFilter, setInvStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [custQuery, setCustQuery] = useState('');
  const [custRoleFilter, setCustRoleFilter] = useState<'all' | 'customer' | 'dukandar'>('all');

  const [drafts, setDrafts] = useState<
    Record<string, { status: OrderStatus; paymentStatus: PaymentStatus; assignedTo: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const today = getTodayIsoDate();

  const syncDrafts = (list: Order[]) => {
    const next: Record<
      string,
      { status: OrderStatus; paymentStatus: PaymentStatus; assignedTo: string }
    > = {};
    for (const o of list) {
      next[o.id] = {
        status: o.status,
        paymentStatus: o.paymentStatus,
        assignedTo: o.assignedTo,
      };
    }
    setDrafts(next);
  };

  const loadAll = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const [
        sumData,
        orderData,
        invData,
        custData,
        alertData,
        mfgData,
        delData,
        repData,
        creditData,
        attData,
      ] = await Promise.all([
        fetchStaffSummary(),
        fetchStaffOrders(),
        fetchStaffInventory(),
        fetchStaffCustomers(),
        fetchStockAlerts().catch(() => [] as StockAlert[]),
        fetchManufacturingLogs().catch(() => [] as ManufacturingLog[]),
        fetchDeliveryLogs().catch(() => [] as DeliveryLog[]),
        fetchManagerReports().catch(() => [] as ManagerReport[]),
        fetchCreditLedger().catch(() => [] as CreditLedgerEntry[]),
        fetchAttendanceRecords().catch(() => [] as AttendanceRecord[]),
      ]);
      setSummary(sumData);
      setOrders(orderData);
      syncDrafts(orderData);
      setInventory(invData);
      setCustomers(custData);
      setStockAlertRows(alertData);
      setManufacturingLogs(mfgData);
      setDeliveryLogs(delData);
      setManagerReports(repData);
      setCreditEntries(creditData);
      setAttendanceRecords(attData);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not refresh staff panel.', true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAll();

    return openSafeEventSource('/api/orders/stream', {
      'order:created': (event) => {
        try {
          const payload = JSON.parse(event.data) as { order?: Order };
          const incoming = payload.order;
          if (!incoming) return;
          setOrders((prev) => (prev.some((o) => o.id === incoming.id) ? prev : [incoming, ...prev]));
          setDrafts((prev) => ({
            ...prev,
            [incoming.id]: {
              status: incoming.status,
              paymentStatus: incoming.paymentStatus,
              assignedTo: incoming.assignedTo,
            },
          }));
          onNotify(`New order ${incoming.id} received (${incoming.delivery.recipient}).`);
        } catch {
          // Ignore malformed event.
        }
      },
      'order:updated': (event) => {
        try {
          const payload = JSON.parse(event.data) as { order?: Order };
          const incoming = payload.order;
          if (!incoming) return;
          setOrders((prev) => prev.map((o) => (o.id === incoming.id ? incoming : o)));
          setDrafts((prev) => ({
            ...prev,
            [incoming.id]: {
              status: incoming.status,
              paymentStatus: incoming.paymentStatus,
              assignedTo: incoming.assignedTo,
            },
          }));
        } catch {
          // Ignore malformed event.
        }
      },
    });
  }, []);

  const todayOps = useMemo(
    () => computeOperationsSummary(orders, manufacturingLogs, deliveryLogs, 0, today),
    [orders, manufacturingLogs, deliveryLogs, today]
  );

  const pendingOrdersCount = useMemo(
    () => orders.filter((o) => o.status !== 'Delivered' && o.status !== 'Cancelled').length,
    [orders]
  );

  const creditSummary = useMemo(
    () => computeCreditSummary(creditEntries, today),
    [creditEntries, today]
  );

  const expressOrdersCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'Delivered' &&
          o.status !== 'Cancelled' &&
          checkPinDelivery(o.delivery.pin).serviceable
      ).length,
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (orderPinZone !== 'all') {
        const isExpress = checkPinDelivery(o.delivery.pin).serviceable;
        if (orderPinZone === 'express' && !isExpress) return false;
        if (orderPinZone === 'outside' && isExpress) return false;
      }
      if (!needle) return true;
      const text = [
        o.id,
        o.delivery.recipient,
        o.delivery.phone,
        o.delivery.city,
        o.delivery.pin,
        o.customer?.email || '',
        o.assignedTo,
        ...o.items.map((i) => i.name),
      ]
        .join(' ')
        .toLowerCase();
      return text.includes(needle);
    });
    const sorted = [...list];
    if (orderSort === 'oldest') {
      sorted.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } else if (orderSort === 'highest') {
      sorted.sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0));
    } else if (orderSort === 'lowest') {
      sorted.sort((a, b) => (Number(a.total) || 0) - (Number(b.total) || 0));
    } else if (orderSort === 'pin') {
      sorted.sort((a, b) => (a.delivery.pin || '').localeCompare(b.delivery.pin || ''));
    } else {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return sorted;
  }, [orders, statusFilter, orderPinZone, orderSort, query]);

  const copyText = (value: string, key: string, label: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(key);
    onNotify(`Copied ${label}.`);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const toggleSelectOrder = (id: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectVisible = () => {
    const visibleIds = filteredOrders.map((o) => o.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedOrderIds.includes(id));
    if (allSelected) {
      setSelectedOrderIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedOrderIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const runBulkOrderUpdate = async (
    patch: { status?: OrderStatus; paymentStatus?: PaymentStatus; assignedTo?: string },
    successLabel: string
  ) => {
    if (selectedOrderIds.length === 0) return;
    setBulkBusy(true);
    try {
      const updates: Order[] = [];
      for (const id of selectedOrderIds) {
        const effectivePatch = { ...patch };
        if (patch.status === 'Delivered' && !patch.paymentStatus) {
          effectivePatch.paymentStatus = 'Paid';
        }
        const updated = await updateStaffOrder(id, effectivePatch);
        updates.push(updated);
      }
      const map = new Map(updates.map((u) => [u.id, u]));
      setOrders((prev) => prev.map((o) => map.get(o.id) || o));
      setDrafts((prev) => {
        const next = { ...prev };
        for (const u of updates) {
          next[u.id] = {
            status: u.status,
            paymentStatus: u.paymentStatus,
            assignedTo: u.assignedTo,
          };
        }
        return next;
      });
      const freshSummary = await fetchStaffSummary();
      setSummary(freshSummary);
      setSelectedOrderIds([]);
      if (patch.assignedTo !== undefined) setBulkAssignee('');
      onNotify(`${successLabel} (${updates.length} order(s)).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk update failed.', true);
    } finally {
      setBulkBusy(false);
    }
  };

  const exportSelectedOrdersCsv = () => {
    const chosen = orders.filter((o) => selectedOrderIds.includes(o.id));
    if (chosen.length === 0) return;
    downloadCsvFile(`bandanas-selected-orders-${today}.csv`, buildOrdersCsv(chosen));
    onNotify(`Exported ${chosen.length} selected order(s).`);
  };

  const filteredInventory = useMemo(() => {
    const needle = invQuery.trim().toLowerCase();
    return inventory.filter((p) => {
      if (invCategory !== 'all' && p.category !== invCategory) return false;
      if (invStockFilter === 'out' && p.stock > 0) return false;
      if (invStockFilter === 'low' && (p.stock <= 0 || p.stock > LOW_STOCK_THRESHOLD)) return false;
      if (!needle) return true;
      return [p.name, p.description, p.pack, getCategoryLabel(p.category)]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [inventory, invQuery, invCategory, invStockFilter]);

  const filteredCustomers = useMemo(() => {
    const needle = custQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (custRoleFilter !== 'all' && c.role !== custRoleFilter) return false;
      if (!needle) return true;
      return [c.name, c.email, c.phone || '', c.shopName || '']
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [customers, custQuery, custRoleFilter]);

  const handleSaveOrder = async (orderId: string) => {
    const draft = drafts[orderId];
    if (!draft) return;
    setSavingId(orderId);
    try {
      const updated = await updateStaffOrder(orderId, draft);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setDrafts((prev) => ({
        ...prev,
        [updated.id]: {
          status: updated.status,
          paymentStatus: updated.paymentStatus,
          assignedTo: updated.assignedTo,
        },
      }));
      const freshSummary = await fetchStaffSummary();
      setSummary(freshSummary);
      onNotify(
        updated.status === 'Delivered'
          ? `Order ${updated.id} delivered — Admin notified.`
          : `Order ${updated.id} saved (${updated.status}).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save order.', true);
    } finally {
      setSavingId(null);
    }
  };

  const handleQuickStatus = async (orderId: string, status: OrderStatus) => {
    setSavingId(orderId);
    try {
      const patch: { status: OrderStatus; paymentStatus?: PaymentStatus } = { status };
      if (status === 'Delivered') patch.paymentStatus = 'Paid';
      const updated = await updateStaffOrder(orderId, patch);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setDrafts((prev) => ({
        ...prev,
        [updated.id]: {
          status: updated.status,
          paymentStatus: updated.paymentStatus,
          assignedTo: updated.assignedTo,
        },
      }));
      const freshSummary = await fetchStaffSummary();
      setSummary(freshSummary);
      onNotify(
        status === 'Delivered'
          ? `Order ${updated.id} marked Delivered — Admin notified.`
          : `Order ${updated.id} updated to ${status}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update order status.', true);
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteStockAlert = async (alertId: string) => {
    try {
      await deleteStockAlert(alertId);
      setStockAlertRows((prev) => prev.filter((a) => a.id !== alertId));
      onNotify('Stock alert dismissed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove alert.', true);
    }
  };

  const countByStatus = (status: OrderStatus) =>
    orders.filter((o) => o.status === status).length;

  const stockAlerts = getLowStockSummary(inventory, LOW_STOCK_THRESHOLD);
  const lowStockTotal = stockAlerts.outOfStock.length + stockAlerts.lowStock.length;

  const selectDepartment = (dept: StaffDepartment) => {
    setDepartment(dept);
    setTab('workstation');
    if (dept === 'delivery') setDeliveryView('log');
  };

  const renderOrdersQueue = () => (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer transition-colors ${
              statusFilter === 'all'
                ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                : 'border border-[#d9b875]/20 text-[#d8c7c4] hover:border-[#d9b875]/50'
            }`}
          >
            All ({orders.length})
          </button>
          {ORDER_STATUS_OPTIONS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer transition-colors ${
                statusFilter === st
                  ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                  : 'border border-[#d9b875]/20 text-[#d8c7c4] hover:border-[#d9b875]/50'
              }`}
            >
              {st} ({countByStatus(st)})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#b8a3a7]"
              aria-hidden="true"
            />
            <label htmlFor="staff-order-search" className="sr-only">
              Search orders
            </label>
            <input
              id="staff-order-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ID, name, phone, PIN…"
              className="field-input rounded-sm py-2 pl-9 pr-3 text-xs"
            />
          </div>
          <select
            aria-label="Filter by delivery zone"
            value={orderPinZone}
            onChange={(e) => setOrderPinZone(e.target.value as 'all' | 'express' | 'outside')}
            className="field-input rounded-sm px-2.5 py-2 text-xs w-auto"
          >
            <option value="all">All zones</option>
            <option value="express">48-Hr Zone</option>
            <option value="outside">Outside 48h</option>
          </select>
          <select
            aria-label="Sort orders"
            value={orderSort}
            onChange={(e) =>
              setOrderSort(
                e.target.value as 'newest' | 'oldest' | 'highest' | 'lowest' | 'pin'
              )
            }
            className="field-input rounded-sm px-2.5 py-2 text-xs w-auto"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="highest">Highest total</option>
            <option value="lowest">Lowest total</option>
            <option value="pin">By PIN code</option>
          </select>
          <button
            type="button"
            onClick={toggleSelectVisible}
            className="outline-button rounded-sm px-2.5 py-2 text-xs font-medium cursor-pointer"
          >
            {filteredOrders.length > 0 &&
            filteredOrders.every((o) => selectedOrderIds.includes(o.id))
              ? 'Deselect Visible'
              : 'Select Visible'}
          </button>
          <button
            type="button"
            onClick={() => setOrderViewMode((m) => (m === 'list' ? 'area' : 'list'))}
            className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer border ${
              orderViewMode === 'area'
                ? 'border-[#e6cb91] bg-[#e6cb91]/15 text-[#e6cb91]'
                : 'border-[#d9b875]/25 text-[#d8c7c4] hover:border-[#d9b875]/55'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{orderViewMode === 'area' ? 'Grouped by Area / PIN' : 'Group by Area / PIN'}</span>
          </button>
          <button
            type="button"
            onClick={() => setRunSheetOpen(true)}
            className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print Run Sheet</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadCsvFile(`bandanas-orders-${today}.csv`, buildOrdersCsv(filteredOrders));
              onNotify(`Exported ${filteredOrders.length} order(s) to CSV.`);
            }}
            className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {selectedOrderIds.length > 0 && (
        <div className="surface-card rounded-sm border-[#e6cb91]/40 bg-[#2a0c18] p-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#e6cb91] mr-1 tabular-nums">
            {selectedOrderIds.length} selected
          </span>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => runBulkOrderUpdate({ status: 'Packed' }, 'Marked Packed')}
            className="outline-button rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
          >
            Mark Packed
          </button>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() =>
              runBulkOrderUpdate({ status: 'Out for delivery' }, 'Marked Out for delivery')
            }
            className="outline-button rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
          >
            Out for delivery
          </button>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => runBulkOrderUpdate({ status: 'Delivered' }, 'Marked Delivered')}
            className="gold-button rounded-sm px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
          >
            Delivered
          </button>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => runBulkOrderUpdate({ paymentStatus: 'Paid' }, 'Marked Paid')}
            className="outline-button rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
          >
            Mark Paid
          </button>
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={bulkAssignee}
              onChange={(e) => setBulkAssignee(e.target.value)}
              placeholder="Assign to…"
              className="field-input rounded-sm px-2 py-1 text-[11px] w-32"
            />
            <button
              type="button"
              disabled={bulkBusy || !bulkAssignee.trim()}
              onClick={() =>
                runBulkOrderUpdate(
                  { assignedTo: bulkAssignee.trim() },
                  `Assigned to ${bulkAssignee.trim()}`
                )
              }
              className="outline-button rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
            >
              Assign
            </button>
          </div>
          <button
            type="button"
            onClick={exportSelectedOrdersCsv}
            className="outline-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setSelectedOrderIds([])}
            className="text-[11px] text-[#b8a3a7] hover:text-[#fff7ec] ml-auto cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {loading ? (
        <div className="surface-card rounded-sm p-12 text-center text-sm text-[#c4b2b5]">
          Loading live orders…
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="surface-card rounded-sm p-14 text-center space-y-2">
          <h2 className="font-display text-2xl text-[#fff7ec]">No matching orders</h2>
          <p className="text-sm text-[#c4b2b5]">
            New customer orders placed on the storefront will land right here automatically.
          </p>
        </div>
      ) : orderViewMode === 'area' ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {groupOrdersByArea(filteredOrders).map((grp) => (
            <div key={grp.key} className="surface-card rounded-sm p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#fff7ec]">
                    <MapPin className="h-3.5 w-3.5 text-[#e6cb91]" />
                    {grp.city}
                  </div>
                  <div className="text-[11px] font-mono text-[#e6cb91]">PIN {grp.pin}</div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-semibold text-[#fff7ec]">
                    {formatINR(grp.totalValue)}
                  </div>
                  <div className="text-[10px] text-[#b8a3a7]">{grp.totalItems} items</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d9b875]/15 pt-2 text-[11px]">
                <span className="text-[#d8c7c4]">
                  {grp.orderCount} order(s) ·{' '}
                  <span className={grp.pendingCount > 0 ? 'text-[#e6cb91] font-medium' : 'text-[#7ed9a6]'}>
                    {grp.pendingCount} pending
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setQuery(grp.pin === '------' ? grp.city : grp.pin);
                    setOrderViewMode('list');
                  }}
                  className="text-[#e6cb91] hover:underline cursor-pointer"
                >
                  Open route →
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => {
            const draft = drafts[order.id] || {
              status: order.status,
              paymentStatus: order.paymentStatus,
              assignedTo: order.assignedTo,
            };
            const isDirty =
              draft.status !== order.status ||
              draft.paymentStatus !== order.paymentStatus ||
              draft.assignedTo !== order.assignedTo;
            const isSelected = selectedOrderIds.includes(order.id);
            const pinInfo = checkPinDelivery(order.delivery.pin);

            return (
              <article
                key={order.id}
                className={`surface-card rounded-sm overflow-hidden ${
                  isSelected ? 'border-[#e6cb91]/60' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d9b875]/14 bg-[#220914] px-5 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <input
                      type="checkbox"
                      aria-label={`Select order ${order.id}`}
                      checked={isSelected}
                      onChange={() => toggleSelectOrder(order.id)}
                      className="h-3.5 w-3.5 accent-[#e6cb91] cursor-pointer"
                    />
                    <span className="tabular-nums font-semibold text-[#e6cb91]">{order.id}</span>
                    <button
                      type="button"
                      aria-label={`Copy order ID ${order.id}`}
                      onClick={() => copyText(order.id, `id-${order.id}`, 'order ID')}
                      className="text-[#b8a3a7] hover:text-[#e6cb91] cursor-pointer"
                    >
                      {copiedId === `id-${order.id}` ? (
                        <Check className="h-3 w-3 text-[#7ed9a6]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                    </button>
                    <span className="text-[#8e7a7f]">·</span>
                    <span className="tabular-nums text-[#c9b7ba]">
                      {new Date(order.createdAt).toLocaleString('en-IN')}
                    </span>
                    <span className="text-[#8e7a7f]">·</span>
                    <span className="text-[#fff7ec] font-medium">{order.status}</span>
                    <span className="text-[#8e7a7f]">·</span>
                    <span className={pinInfo.serviceable ? 'text-[#7ed9a6]' : 'text-[#b8a3a7]'}>
                      {pinInfo.serviceable ? '48h Zone' : 'Outside 48h'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[#d4c2c5]">
                    <span>
                      Payment: <span className="text-[#fff7ec]">{order.paymentStatus}</span> · Cash
                      on Delivery
                    </span>
                    {onOpenInvoice && (
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(order)}
                        className="outline-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                      >
                        <Printer className="h-3 w-3" aria-hidden="true" />
                        <span>Print Bill</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid gap-6 p-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-4">
                    <div className="text-xs font-medium text-[#d9b875]">Order items</div>
                    <div className="divide-y divide-[#d9b875]/10 text-sm">
                      {order.items.map((item) => (
                        <div
                          key={`${item.productId}-${item.unitPrice}`}
                          className="flex justify-between gap-3 py-1.5 text-[#ebd9d3]"
                        >
                          <span className="min-w-0">
                            {item.name} <span className="text-[#b8a3a7]">× {item.quantity}</span>
                          </span>
                          <span className="tabular-nums shrink-0 text-[#fff7ec]">
                            {formatINR(item.lineTotal)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="border-t border-[#d9b875]/14 pt-2 space-y-1 text-xs">
                      <div className="flex justify-between text-[#b8a3a7]">
                        <span>Subtotal</span>
                        <span className="tabular-nums">{formatINR(order.subtotal)}</span>
                      </div>
                      {(order.couponDiscount ?? 0) > 0 && (
                        <div className="flex justify-between text-[#7ed9a6]">
                          <span>Coupon ({order.couponCode})</span>
                          <span className="tabular-nums">
                            −{formatINR(order.couponDiscount || 0)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-[#b8a3a7]">
                        <span>Shipping</span>
                        <span className="tabular-nums">
                          {order.shipping === 0 ? 'Free' : formatINR(order.shipping)}
                        </span>
                      </div>
                      {(order.tip ?? 0) > 0 && (
                        <div className="flex justify-between text-[#b8a3a7]">
                          <span>Delivery tip</span>
                          <span className="tabular-nums">{formatINR(order.tip || 0)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm font-semibold text-[#fff7ec] pt-1">
                        <span>Total payable</span>
                        <span className="tabular-nums text-[#e6cb91]">
                          {formatINR(order.total)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs text-[#d1bfc1] lg:col-span-4 lg:border-l lg:border-[#d9b875]/12 lg:pl-6">
                    <div className="text-xs font-medium text-[#d9b875]">Recipient &amp; address</div>
                    <div className="text-sm font-medium text-[#fff7ec]">
                      {order.delivery.recipient}
                    </div>
                    <div className="flex items-center gap-1.5 tabular-nums text-[#e8d9d2]">
                      <span>{order.delivery.phone}</span>
                      <button
                        type="button"
                        aria-label={`Copy phone for ${order.id}`}
                        onClick={() => copyText(order.delivery.phone, `ph-${order.id}`, 'phone')}
                        className="text-[#b8a3a7] hover:text-[#e6cb91] cursor-pointer"
                      >
                        {copiedId === `ph-${order.id}` ? (
                          <Check className="h-3 w-3 text-[#7ed9a6]" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {order.customer?.email && (
                      <div className="text-[#b8a3a7]">{order.customer.email}</div>
                    )}
                    <div className="flex items-start gap-1.5 pt-1 leading-relaxed">
                      <div>
                        {order.delivery.address}
                        <br />
                        {order.delivery.city}, {order.delivery.state} —{' '}
                        <span className="tabular-nums text-[#fff7ec]">{order.delivery.pin}</span>
                      </div>
                      <button
                        type="button"
                        aria-label={`Copy address for ${order.id}`}
                        onClick={() =>
                          copyText(
                            `${order.delivery.address}, ${order.delivery.city}, ${order.delivery.state} ${order.delivery.pin}`,
                            `ad-${order.id}`,
                            'address'
                          )
                        }
                        className="mt-0.5 shrink-0 text-[#b8a3a7] hover:text-[#e6cb91] cursor-pointer"
                      >
                        {copiedId === `ad-${order.id}` ? (
                          <Check className="h-3 w-3 text-[#7ed9a6]" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {order.delivery.landmark && (
                      <div className="text-[#b8a3a7]">Landmark: {order.delivery.landmark}</div>
                    )}
                    {order.delivery.notes && (
                      <div className="rounded-sm bg-[#230a15] px-2.5 py-1.5 text-[#ebd9d3]">
                        Note: {order.delivery.notes}
                      </div>
                    )}
                    <a
                      href={buildGoogleMapsUrl(order.delivery)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 pt-1 text-[#e6cb91] hover:text-[#fff7ec] underline underline-offset-4"
                    >
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open in Google Maps</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>

                  <div className="space-y-3 lg:col-span-4 lg:border-l lg:border-[#d9b875]/12 lg:pl-6">
                    <div className="text-xs font-medium text-[#d9b875]">Fulfillment controls</div>

                    {order.status !== 'Delivered' && order.status !== 'Cancelled' && (
                      <div className="flex flex-wrap gap-1.5">
                        {(['Confirmed', 'Packed', 'Out for delivery'] as OrderStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={savingId === order.id || order.status === st}
                            onClick={() => handleQuickStatus(order.id, st)}
                            className={`px-2.5 py-1 text-[11px] rounded-sm cursor-pointer disabled:opacity-45 ${
                              order.status === st
                                ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                                : 'outline-button'
                            }`}
                          >
                            {st === 'Out for delivery' ? 'Dispatch' : st}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                      <div>
                        <label
                          htmlFor={`st-status-${order.id}`}
                          className="block text-[11px] text-[#b8a3a7] mb-1"
                        >
                          Delivery status
                        </label>
                        <select
                          id={`st-status-${order.id}`}
                          value={draft.status}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [order.id]: { ...draft, status: e.target.value as OrderStatus },
                            }))
                          }
                          className="field-input rounded-sm px-2.5 py-2 text-xs"
                        >
                          {ORDER_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`st-pay-${order.id}`}
                          className="block text-[11px] text-[#b8a3a7] mb-1"
                        >
                          Payment status
                        </label>
                        <select
                          id={`st-pay-${order.id}`}
                          value={draft.paymentStatus}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [order.id]: {
                                ...draft,
                                paymentStatus: e.target.value as PaymentStatus,
                              },
                            }))
                          }
                          className="field-input rounded-sm px-2.5 py-2 text-xs"
                        >
                          {PAYMENT_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`st-assign-${order.id}`}
                          className="block text-[11px] text-[#b8a3a7] mb-1"
                        >
                          Assigned delivery staff
                        </label>
                        <input
                          id={`st-assign-${order.id}`}
                          type="text"
                          value={draft.assignedTo}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [order.id]: { ...draft, assignedTo: e.target.value },
                            }))
                          }
                          placeholder="Enter staff name…"
                          className="field-input rounded-sm px-2.5 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingId === order.id}
                      onClick={() => handleSaveOrder(order.id)}
                      className={`w-full rounded-sm py-2.5 text-xs font-semibold cursor-pointer ${
                        isDirty ? 'gold-button' : 'outline-button'
                      }`}
                    >
                      {savingId === order.id
                        ? 'Saving update…'
                        : isDirty
                        ? 'Save changes'
                        : 'Up to date'}
                    </button>

                    {order.status !== 'Delivered' && order.status !== 'Cancelled' && (
                      <button
                        type="button"
                        disabled={savingId === order.id}
                        onClick={() => handleQuickStatus(order.id, 'Delivered')}
                        className="gold-button w-full inline-flex items-center justify-center gap-1.5 rounded-sm py-2.5 text-xs font-semibold cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Mark Delivered (Notify Admin)</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );

  // ---------- 3-OPTION ROLE SELECTOR SCREEN ----------
  if (department === null) {
    return (
      <div className="mx-auto max-w-7xl px-5 py-10 md:py-14 space-y-8">
        <div className="flex flex-col gap-5 border-b border-[var(--line)] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <div className="text-xs tracking-[0.06em] text-[var(--accent-gold)]">
              Staff Operations Desk · Signed in as {user.name}
            </div>
            <h1 className="font-display text-4xl font-semibold text-[var(--ink-primary)]">
              Choose Your Staff Role
            </h1>
            <p className="text-sm text-[var(--ink-muted)]">
              Select one of the 3 options below to open your full sidebar drawer workspace.
              {summary?.serverTime && (
                <> · Synced {new Date(summary.serverTime).toLocaleTimeString('en-IN')}</>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadAll(true)}
              className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {ROLE_CARDS.map(({ id, title, subtitle, highlights, Icon }, idx) => (
            <button
              key={id}
              type="button"
              onClick={() => selectDepartment(id)}
              className="surface-card group rounded-md p-7 text-left space-y-4 border border-[#d9b875]/25 hover:border-[#d9b875] transition-colors cursor-pointer flex flex-col"
            >
              <div className="flex items-center justify-between">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-sm border border-[#d9b875]/35 bg-[#2a0c19] text-[#e6cb91]">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </div>
                <span className="text-xs font-semibold tracking-[0.06em] text-[#d9b875]">
                  Option {idx + 1}
                </span>
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-3xl font-medium text-[#fff7ec] group-hover:text-[#e6cb91] transition-colors">
                  {title}
                </h2>
                <div className="text-xs font-medium text-[#d9b875]">{subtitle}</div>
              </div>
              <p className="text-xs leading-relaxed text-[#c9b7ba] flex-1">{highlights}</p>
              <div className="gold-button w-full rounded-sm py-2.5 text-center text-xs font-semibold">
                Open {title} Drawer →
              </div>
            </button>
          ))}
        </div>

        {/* Live Daily Snapshot */}
        <div className="surface-card rounded-sm p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
              Today&apos;s Live Operations Snapshot
            </h2>
            <span className="text-xs tabular-nums text-[#b8a3a7]">{today}</span>
          </div>
          <div className="grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-6 text-xs">
            <div>
              <div className="text-[#b8a3a7]">Revenue Today</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#fff7ec]">
                {formatINR(todayOps.totalRevenue)}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Cash Collected</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#e6cb91]">
                {formatINR(todayOps.cashCollected)}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Units Made Today</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#e6cb91]">
                {todayOps.totalManufacturedUnits}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Delivered / Left</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#7ed9a6]">
                {todayOps.totalDeliveredQty} / {todayOps.totalLeftToDeliver}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Pending Orders</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#fff7ec]">
                {pendingOrdersCount}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Reports Sent</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#e6cb91]">
                {managerReports.length}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-[#d9b875]/14 pt-4">
            <button
              type="button"
              onClick={() => {
                setDepartment('delivery');
                setTab('orders');
                setStatusFilter('all');
              }}
              className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs cursor-pointer"
            >
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open Orders Queue ({orders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDepartment('manager');
                setTab('sales');
              }}
              className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs cursor-pointer"
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sales &amp; Best Sellers</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDepartment('manufacturer');
                setTab('inventory');
              }}
              className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs cursor-pointer"
            >
              <Box className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Inventory ({inventory.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDepartment('manager');
                setTab('alerts');
              }}
              className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stock Alerts ({stockAlertRows.length})</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- FULL SIDEBAR DRAWER WORKSPACE ----------
  const pageTitleMap: Record<StaffTab, string> = {
    workstation:
      department === 'manufacturer'
        ? 'Manufacturer Workstation'
        : department === 'delivery'
        ? 'Delivery Workstation'
        : 'Manager Command Hub',
    manufacturing: 'Production Logs',
    delivery_log: 'Delivery Runs & Cash',
    orders: 'Online Orders Queue',
    credit_ledger: 'Dukan Credit / Udhar Ledger',
    attendance: 'Attendance & Daily Wages',
    reports: 'Reports Sent to Admin',
    sales: 'Sales & Best Sellers',
    inventory: 'Inventory & Stock',
    alerts: 'Customer Stock Alerts',
    customers: 'Customers & Dukan Directory',
    profile: 'My Profile & Security',
  };

  const drawerGroups: DrawerNavGroup[] = [
    {
      title: 'Daily Operations',
      items: [
        {
          id: 'workstation',
          label:
            department === 'manufacturer'
              ? 'Production Desk'
              : department === 'delivery'
              ? 'Delivery Desk'
              : 'Manager Hub',
          icon:
            department === 'manufacturer'
              ? Factory
              : department === 'delivery'
              ? Truck
              : LayoutDashboard,
          active: tab === 'workstation',
          onClick: () => setTab('workstation'),
        },
        {
          id: 'manufacturing',
          label: 'All Production Logs',
          icon: Factory,
          count: manufacturingLogs.length,
          active: tab === 'manufacturing',
          onClick: () => setTab('manufacturing'),
        },
        {
          id: 'delivery_log',
          label: 'All Delivery Logs',
          icon: Truck,
          count: deliveryLogs.length,
          active: tab === 'delivery_log',
          onClick: () => setTab('delivery_log'),
        },
        {
          id: 'orders',
          label: 'Online Orders Queue',
          icon: Package,
          count: orders.length,
          active: tab === 'orders' && statusFilter === 'all',
          onClick: () => {
            setStatusFilter('all');
            setTab('orders');
          },
        },
        {
          id: 'pending_orders',
          label: 'Pending Deliveries',
          icon: Clock,
          count: pendingOrdersCount,
          highlight: true,
          active: tab === 'orders' && statusFilter === 'Out for delivery',
          onClick: () => {
            setStatusFilter('Out for delivery');
            setTab('orders');
          },
        },
      ],
    },
    {
      title: 'Reports & Insights',
      items: [
        {
          id: 'credit_ledger',
          label: 'Credit / Udhar Ledger',
          icon: Wallet,
          count: creditEntries.filter((e) => e.balance > 0).length,
          highlight: creditEntries.some((e) => e.balance > 0),
          active: tab === 'credit_ledger',
          onClick: () => setTab('credit_ledger'),
        },
        {
          id: 'attendance',
          label: 'Attendance & Wages',
          icon: CalendarCheck,
          count: attendanceRecords.length,
          active: tab === 'attendance',
          onClick: () => setTab('attendance'),
        },
        {
          id: 'reports',
          label: 'Manager Reports',
          icon: ClipboardList,
          count: managerReports.length,
          active: tab === 'reports',
          onClick: () => setTab('reports'),
        },
        {
          id: 'sales',
          label: 'Sales & Best Sellers',
          icon: BarChart3,
          active: tab === 'sales',
          onClick: () => setTab('sales'),
        },
      ],
    },
    {
      title: 'Catalog & Customers',
      items: [
        {
          id: 'inventory',
          label: 'Inventory & Stock',
          icon: Box,
          count: inventory.length,
          highlight: lowStockTotal > 0,
          active: tab === 'inventory',
          onClick: () => setTab('inventory'),
        },
        {
          id: 'alerts',
          label: 'Stock Alerts',
          icon: Bell,
          count: stockAlertRows.length,
          highlight: stockAlertRows.length > 0,
          active: tab === 'alerts',
          onClick: () => setTab('alerts'),
        },
        {
          id: 'customers',
          label: 'Customers & Dukan',
          icon: Users,
          count: customers.length,
          active: tab === 'customers',
          onClick: () => setTab('customers'),
        },
      ],
    },
    {
      title: 'Account',
      items: [
        {
          id: 'profile',
          label: 'My Profile',
          icon: UserIcon,
          active: tab === 'profile',
          onClick: () => setTab('profile'),
        },
      ],
    },
  ];

  const drawerQuickActions: DrawerQuickAction[] = [
    {
      id: 'exp-mfg',
      label: 'Export Production CSV',
      icon: Download,
      onClick: () => {
        downloadCsvFile(`bandanas-manufacturing-${today}.csv`, buildManufacturingCsv(manufacturingLogs));
        onNotify(`Exported ${manufacturingLogs.length} production entries.`);
      },
    },
    {
      id: 'exp-del',
      label: 'Export Delivery CSV',
      icon: Download,
      onClick: () => {
        downloadCsvFile(`bandanas-delivery-${today}.csv`, buildDeliveryCsv(deliveryLogs));
        onNotify(`Exported ${deliveryLogs.length} delivery entries.`);
      },
    },
    {
      id: 'exp-ord',
      label: 'Export Orders CSV',
      icon: Download,
      onClick: () => {
        downloadCsvFile(`bandanas-orders-${today}.csv`, buildOrdersCsv(orders));
        onNotify(`Exported ${orders.length} order(s).`);
      },
    },
    {
      id: 'print',
      label: 'Print Current View',
      icon: Printer,
      onClick: () => window.print(),
    },
    {
      id: 'signout',
      label: 'Sign out',
      icon: LogOut,
      variant: 'danger',
      onClick: onLogout,
    },
  ];

  const topDrawerSlot = (
    <div className="space-y-1.5">
      <div className="px-1 text-[10px] font-semibold tracking-[0.04em] text-[var(--ink-muted)]">
        Switch Staff Role (3 Options)
      </div>
      <div className="grid grid-cols-1 gap-1">
        {ROLE_CARDS.map(({ id, title, Icon }, idx) => (
          <button
            key={id}
            type="button"
            onClick={() => selectDepartment(id)}
            className={`flex items-center justify-between rounded-sm px-2.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
              department === id
                ? 'border border-[var(--accent)] bg-[var(--accent-gold-bg)] text-[var(--accent)] font-semibold'
                : 'border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {idx + 1}. {title}
              </span>
            </span>
            {department === id && <span className="text-[10px]">Active</span>}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setDepartment(null)}
          className="flex items-center justify-center gap-1.5 rounded-sm border border-[var(--line)] py-1.5 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--accent)] cursor-pointer mt-0.5"
        >
          <LayoutGrid className="h-3 w-3" aria-hidden="true" />
          <span>All 3 Role Cards</span>
        </button>
      </div>
    </div>
  );

  const queueChips = [
    {
      label: 'New',
      value: countByStatus('New'),
      tone: 'text-[#e6cb91]',
      onClick: () => {
        setTab('orders');
        setStatusFilter('New');
        setOrderPinZone('all');
      },
    },
    {
      label: 'Confirmed',
      value: countByStatus('Confirmed'),
      tone: 'text-[#d8c7c4]',
      onClick: () => {
        setTab('orders');
        setStatusFilter('Confirmed');
        setOrderPinZone('all');
      },
    },
    {
      label: 'Packed',
      value: countByStatus('Packed'),
      tone: 'text-[#f2d089]',
      onClick: () => {
        setTab('orders');
        setStatusFilter('Packed');
        setOrderPinZone('all');
      },
    },
    {
      label: 'Out for delivery',
      value: countByStatus('Out for delivery'),
      tone: 'text-[#9ec5ff]',
      onClick: () => {
        setTab('orders');
        setStatusFilter('Out for delivery');
        setOrderPinZone('all');
      },
    },
    {
      label: '48-Hr Zone',
      value: expressOrdersCount,
      tone: 'text-[#7ed9a6]',
      onClick: () => {
        setTab('orders');
        setStatusFilter('all');
        setOrderPinZone('express');
      },
    },
    {
      label: 'Open Udhar',
      value: formatINR(creditSummary.pendingBalance),
      tone: creditSummary.pendingBalance > 0 ? 'text-[#f2d089]' : 'text-[#b8a3a7]',
      onClick: () => setTab('credit_ledger'),
    },
  ];

  return (
    <>
      <div className={runSheetOpen ? 'print:hidden' : ''}>
        <DashboardShell
          portalLabel="Staff Panel"
          userName={user.name}
          userEmail={user.email}
          roleLabel={department.charAt(0).toUpperCase() + department.slice(1)}
          pageTitle={pageTitleMap[tab]}
          pageSubtitle={
            summary?.serverTime
              ? `Live cloud sync · Refreshed ${new Date(summary.serverTime).toLocaleTimeString('en-IN')}`
              : 'Live cloud operations desk'
          }
          topDrawerSlot={topDrawerSlot}
          groups={drawerGroups}
          quickActions={drawerQuickActions}
          onRefresh={() => loadAll(true)}
          refreshing={refreshing}
          headerSlot={
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {queueChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={chip.onClick}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-[#d9b875]/20 bg-[#220914] px-2.5 py-1 text-[11px] hover:border-[#e6cb91]/60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span className="text-[#b8a3a7]">{chip.label}</span>
                  <span className={`font-semibold tabular-nums ${chip.tone}`}>{chip.value}</span>
                </button>
              ))}
            </div>
          }
          toolbarActions={
            <>
              <button
                type="button"
                onClick={() => setRunSheetOpen(true)}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Run Sheet</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDepartment('manager');
                  setTab('workstation');
                }}
                className="gold-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Manager Hub</span>
              </button>
              <button
                type="button"
                onClick={() => setDepartment(null)}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Switch Role</span>
              </button>
            </>
          }
        >
      {/* ACTIVE WORKSTATION */}
      {tab === 'workstation' && department === 'manufacturer' && (
        <ManufacturerPanel
          user={user}
          products={inventory}
          logs={manufacturingLogs}
          onLogsChange={setManufacturingLogs}
          onNotify={onNotify}
        />
      )}

      {tab === 'workstation' && department === 'delivery' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDeliveryView('log')}
              className={`px-4 py-2 text-xs font-semibold rounded-sm cursor-pointer ${
                deliveryView === 'log'
                  ? 'bg-[#d9b875] text-[#1a0710]'
                  : 'border border-[#d9b875]/25 text-[#dfd0cc]'
              }`}
            >
              Daily Delivery Log ({deliveryLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setDeliveryView('orders')}
              className={`px-4 py-2 text-xs font-semibold rounded-sm cursor-pointer ${
                deliveryView === 'orders'
                  ? 'bg-[#d9b875] text-[#1a0710]'
                  : 'border border-[#d9b875]/25 text-[#dfd0cc]'
              }`}
            >
              Online Orders Queue ({orders.length})
            </button>
          </div>
          {deliveryView === 'log' ? (
            <DeliveryLogPanel
              user={user}
              orders={orders}
              logs={deliveryLogs}
              onLogsChange={setDeliveryLogs}
              onNotify={onNotify}
            />
          ) : (
            renderOrdersQueue()
          )}
        </div>
      )}

      {tab === 'workstation' && department === 'manager' && (
        <ManagerHubPanel
          orders={orders}
          manufacturingLogs={manufacturingLogs}
          deliveryLogs={deliveryLogs}
          reports={managerReports}
          onReportsChange={setManagerReports}
          onNotify={onNotify}
        />
      )}

      {/* Dedicated Drawer Sections */}
      {tab === 'manufacturing' && (
        <ManufacturerPanel
          user={user}
          products={inventory}
          logs={manufacturingLogs}
          onLogsChange={setManufacturingLogs}
          onNotify={onNotify}
        />
      )}

      {tab === 'delivery_log' && (
        <DeliveryLogPanel
          user={user}
          orders={orders}
          logs={deliveryLogs}
          onLogsChange={setDeliveryLogs}
          onNotify={onNotify}
        />
      )}

      {tab === 'orders' && renderOrdersQueue()}

      {tab === 'credit_ledger' && (
        <CreditLedgerPanel
          entries={creditEntries}
          isAdmin={user.role === 'admin'}
          onAdded={(entry) => setCreditEntries((prev) => [entry, ...prev])}
          onUpdated={(entry) =>
            setCreditEntries((prev) => prev.map((e) => (e.id === entry.id ? entry : e)))
          }
          onDeleted={(entryId) => setCreditEntries((prev) => prev.filter((e) => e.id !== entryId))}
          onNotify={onNotify}
        />
      )}

      {tab === 'attendance' && (
        <AttendancePanel
          records={attendanceRecords}
          onAdded={(rec) => setAttendanceRecords((prev) => [rec, ...prev])}
          onDeleted={(attId) => setAttendanceRecords((prev) => prev.filter((r) => r.id !== attId))}
          onNotify={onNotify}
        />
      )}

      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#c4b2b5]">
              All summary reports sent to Admin from Manager Hub ({managerReports.length}).
            </p>
            <button
              type="button"
              onClick={() => {
                setDepartment('manager');
                setTab('workstation');
              }}
              className="gold-button rounded-sm px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              Create &amp; Send New Report
            </button>
          </div>
          <div className="surface-card rounded-sm overflow-x-auto">
            {managerReports.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#c4b2b5]">
                No reports sent yet. Open Manager Hub to send the first report to Admin.
              </div>
            ) : (
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-[#d9b875]">
                    <th className="py-3 px-4 font-medium">Report</th>
                    <th className="py-3 px-4 font-medium text-right">Revenue</th>
                    <th className="py-3 px-4 font-medium text-right">Profit</th>
                    <th className="py-3 px-4 font-medium text-right">Cash</th>
                    <th className="py-3 px-4 font-medium text-right">Made</th>
                    <th className="py-3 px-4 font-medium text-right">Del Time</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#d9b875]/10">
                  {managerReports.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#fff7ec]">{r.periodLabel}</div>
                        <div className="text-[11px] text-[#b8a3a7] tabular-nums">
                          {r.id} · {r.date} · {r.sentByName}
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
                        {formatINR(r.cashCollected)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#e6cb91]">
                        {r.totalManufacturedUnits}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#d8c7c4]">
                        {formatDurationMinutes(r.totalDeliveryMinutes)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={
                            r.status === 'Reviewed' ? 'text-[#7ed9a6]' : 'text-[#e6cb91]'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === 'sales' && <SalesInsightsSection orders={orders} />}

      {tab === 'inventory' && (
        <div className="space-y-4">
          {lowStockTotal > 0 && (
            <div
              role="alert"
              className="rounded-sm border border-[#e08c8c]/45 bg-[#2e0e18] px-4 py-3 text-xs text-[#f3d1d1] flex flex-wrap items-center gap-2"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Low stock alert: {stockAlerts.outOfStock.length} out of stock ·{' '}
                {stockAlerts.lowStock.length} low (≤ {LOW_STOCK_THRESHOLD} pcs). Notify Admin to
                restock.
              </span>
            </div>
          )}

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Categories' },
                  { id: 'agarbatti', label: 'Agarbatti' },
                  { id: 'dhoop', label: 'Dhoop' },
                  { id: 'dhuno', label: 'Pink Pack' },
                  { id: 'puja', label: 'Puja' },
                  { id: 'combo', label: 'Combos' },
                ] as { id: 'all' | ProductCategory; label: string }[]
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setInvCategory(c.id)}
                  className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer ${
                    invCategory === c.id
                      ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                      : 'border border-[#d9b875]/20 text-[#d8c7c4]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {(['all', 'low', 'out'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setInvStockFilter(st)}
                  className={`px-2.5 py-1.5 text-xs rounded-sm cursor-pointer ${
                    invStockFilter === st
                      ? 'bg-[#d9b875] text-[#1a0710] font-semibold'
                      : 'border border-[#d9b875]/20 text-[#c9b7ba]'
                  }`}
                >
                  {st === 'all' ? 'All Stock' : st === 'low' ? 'Low Only' : 'Out of Stock'}
                </button>
              ))}
              <div className="relative w-full sm:w-56">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#b8a3a7]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={invQuery}
                  onChange={(e) => setInvQuery(e.target.value)}
                  placeholder="Search products…"
                  className="field-input rounded-sm py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="surface-card rounded-sm overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-xs text-[#d9b875]">
                  <th className="py-3.5 px-5 font-medium">Product</th>
                  <th className="py-3.5 px-4 font-medium">Category</th>
                  <th className="py-3.5 px-4 font-medium">Price (per piece)</th>
                  <th className="py-3.5 px-5 font-medium text-right">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d9b875]/10">
                {filteredInventory.map((p) => (
                  <tr key={p.id} className="hover:bg-[#2a0c19]/40">
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-3">
                        <div className="h-11 w-14 overflow-hidden rounded-sm border border-[#d9b875]/16 shrink-0">
                          <ProductArtwork product={p} className="h-full w-full" compact />
                        </div>
                        <div>
                          <div className="font-medium text-[#fff7ec]">{p.name}</div>
                          <div className="text-[11px] text-[#b8a3a7]">{p.pack}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#c9b7ba]">
                      {getCategoryLabel(p.category)}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-[#e6cb91]">
                      {formatProductPriceDisplay(p)}
                    </td>
                    <td
                      className={`py-3 px-5 text-right tabular-nums ${
                        p.stock <= 0
                          ? 'font-semibold text-[#f0a8a8]'
                          : p.stock <= LOW_STOCK_THRESHOLD
                          ? 'font-semibold text-[#e6cb91]'
                          : 'text-[#fff7ec]'
                      }`}
                    >
                      {p.stock <= 0
                        ? 'Out of stock'
                        : p.stock <= LOW_STOCK_THRESHOLD
                        ? `Low (${p.stock})`
                        : p.stock}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'alerts' && (
        <div className="surface-card rounded-sm overflow-x-auto">
          {stockAlertRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#c4b2b5]">
              No customer restock requests right now. Requests submitted on sold-out items appear
              here.
            </div>
          ) : (
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-xs text-[#d9b875]">
                  <th className="py-3.5 px-5 font-medium">Product</th>
                  <th className="py-3.5 px-4 font-medium">Customer Contact</th>
                  <th className="py-3.5 px-4 font-medium">Requested</th>
                  <th className="py-3.5 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d9b875]/10">
                {stockAlertRows.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-5 font-medium text-[#fff7ec]">{a.productName}</td>
                    <td className="py-3 px-4 tabular-nums text-[#e6cb91]">{a.contact}</td>
                    <td className="py-3 px-4 text-xs tabular-nums text-[#b8a3a7]">
                      {new Date(a.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteStockAlert(a.id)}
                        className="outline-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Done</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'customers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5">
              {(['all', 'customer', 'dukandar'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setCustRoleFilter(r)}
                  className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer capitalize ${
                    custRoleFilter === r
                      ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                      : 'border border-[#d9b875]/20 text-[#d8c7c4]'
                  }`}
                >
                  {r === 'all' ? `All (${customers.length})` : r}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#b8a3a7]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={custQuery}
                onChange={(e) => setCustQuery(e.target.value)}
                placeholder="Search name, phone, shop…"
                className="field-input rounded-sm py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
          </div>
          <div className="surface-card rounded-sm overflow-x-auto">
            {filteredCustomers.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#c4b2b5]">
                No matching customers found.
              </div>
            ) : (
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-xs text-[#d9b875]">
                    <th className="py-3.5 px-5 font-medium">Customer / Shop</th>
                    <th className="py-3.5 px-4 font-medium">Contact</th>
                    <th className="py-3.5 px-4 font-medium">Role</th>
                    <th className="py-3.5 px-4 font-medium text-right">Orders</th>
                    <th className="py-3.5 px-5 font-medium text-right">Total spent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#d9b875]/10">
                  {filteredCustomers.map((c) => (
                    <tr key={c.id} className="hover:bg-[#2a0c19]/40">
                      <td className="py-3 px-5">
                        <div className="font-medium text-[#fff7ec]">{c.name}</div>
                        {c.shopName && (
                          <div className="text-xs text-[#e6cb91]">Dukan: {c.shopName}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#c9b7ba]">
                        <div>{c.email}</div>
                        <div className="tabular-nums">{c.phone || '—'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs capitalize text-[#e6cb91]">
                        {c.role} · {c.verified ? 'Verified' : 'Unverified'}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#fff7ec]">
                        {c.orderCount}
                      </td>
                      <td className="py-3 px-5 text-right tabular-nums text-[#e6cb91]">
                        {formatINR(c.totalSpent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <ProfileSecuritySection
          user={user}
          onUserUpdated={onUserUpdated}
          onNotify={onNotify}
        />
      )}
        </DashboardShell>
      </div>
      <DeliveryRunSheetModal
        open={runSheetOpen}
        orders={
          selectedOrderIds.length > 0
            ? filteredOrders.filter((o) => selectedOrderIds.includes(o.id))
            : filteredOrders
        }
        onClose={() => setRunSheetOpen(false)}
      />
    </>
  );
}
