import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  ExternalLink,
  Factory,
  LayoutDashboard,
  LogOut,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  User as UserIcon,
  Users,
} from 'lucide-react';
import type {
  AdminUserRow,
  DeliveryLog,
  ManagerReport,
  ManufacturingLog,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  StaffDepartment,
  StaffSummary,
  StockAlert,
  UserProfile,
} from '../types';
import { ORDER_STATUS_OPTIONS, PAYMENT_STATUS_OPTIONS } from '../data/seedCatalog';
import {
  deleteStockAlert,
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
  buildGoogleMapsUrl,
  formatINR,
  formatProductPriceDisplay,
  getCategoryLabel,
  getLowStockSummary,
  LOW_STOCK_THRESHOLD,
} from '../utils/storeLogic';
import { ProductArtwork } from './ProductArtwork';
import { ProfileSecuritySection } from './ProfileSecuritySection';
import { SalesInsightsSection } from './SalesInsightsSection';
import {
  DeliveryLogPanel,
  ManagerHubPanel,
  ManufacturerPanel,
} from './StaffOperationsPanels';

interface StaffDashboardViewProps {
  user: UserProfile;
  onOpenInvoice?: (order: Order) => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type StaffTab =
  | 'workstation'
  | 'orders'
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
    highlights: 'Add what was manufactured today, quantity made, unit cost, and batch notes.',
    Icon: Factory,
  },
  {
    id: 'delivery',
    title: 'Delivery',
    subtitle: 'Runs, orders & cash collection',
    highlights: 'Log delivered items, left to deliver, time taken, money collected, and live orders.',
    Icon: Truck,
  },
  {
    id: 'manager',
    title: 'Manager',
    subtitle: 'Revenue, profit & Admin report',
    highlights: 'View all combined data (revenue, profit, generation) and send reports to Admin.',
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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState<
    Record<string, { status: OrderStatus; paymentStatus: PaymentStatus; assignedTo: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);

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
      ] = await Promise.all([
        fetchStaffSummary(),
        fetchStaffOrders(),
        fetchStaffInventory(),
        fetchStaffCustomers(),
        fetchStockAlerts().catch(() => [] as StockAlert[]),
        fetchManufacturingLogs().catch(() => [] as ManufacturingLog[]),
        fetchDeliveryLogs().catch(() => [] as DeliveryLog[]),
        fetchManagerReports().catch(() => [] as ManagerReport[]),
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

  const filteredOrders = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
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
  }, [orders, statusFilter, query]);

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

  const handleMarkDelivered = async (orderId: string) => {
    setSavingId(orderId);
    try {
      const updated = await updateStaffOrder(orderId, {
        status: 'Delivered',
        paymentStatus: 'Paid',
      });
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
      onNotify(`Order ${updated.id} marked Delivered — Admin has been notified.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not mark order delivered.', true);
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

        <div className="relative w-full lg:w-72">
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
      </div>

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

            return (
              <article key={order.id} className="surface-card rounded-sm overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d9b875]/14 bg-[#220914] px-5 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="tabular-nums font-semibold text-[#e6cb91]">{order.id}</span>
                    <span className="text-[#8e7a7f]">·</span>
                    <span className="tabular-nums text-[#c9b7ba]">
                      {new Date(order.createdAt).toLocaleString('en-IN')}
                    </span>
                    <span className="text-[#8e7a7f]">·</span>
                    <span className="text-[#fff7ec] font-medium">{order.status}</span>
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
                    <div className="tabular-nums text-[#e8d9d2]">{order.delivery.phone}</div>
                    {order.customer?.email && (
                      <div className="text-[#b8a3a7]">{order.customer.email}</div>
                    )}
                    <div className="pt-1 leading-relaxed">
                      {order.delivery.address}
                      <br />
                      {order.delivery.city}, {order.delivery.state} —{' '}
                      <span className="tabular-nums text-[#fff7ec]">{order.delivery.pin}</span>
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
                        onClick={() => handleMarkDelivered(order.id)}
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

  return (
    <div className="mx-auto max-w-7xl px-6 py-10 md:py-14 space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-5 border-b border-[#d9b875]/18 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="text-xs tracking-[0.08em] text-[#d9b875]">
            Staff Operations Desk · Signed in as {user.name}
          </div>
          <h1 className="font-display text-4xl font-medium text-[#fff7ec]">
            {department === 'manufacturer'
              ? 'Manufacturer Workstation'
              : department === 'delivery'
              ? 'Delivery Workstation'
              : department === 'manager'
              ? 'Manager Command Hub'
              : 'Choose Your Staff Role'}
          </h1>
          <p className="text-sm text-[#c4b2b5]">
            {department === null
              ? 'Select one of the 3 options below to open your daily workspace.'
              : `Live cloud workspace · Switched to ${department.charAt(0).toUpperCase() + department.slice(1)}`}
            {summary?.serverTime && (
              <> · Refreshed {new Date(summary.serverTime).toLocaleTimeString('en-IN')}</>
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

      {/* 3-Option Role Selector right after Login */}
      {department === null ? (
        <div className="space-y-6">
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
                  <span className="text-xs font-semibold tracking-[0.08em] text-[#d9b875]">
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
                  Open {title} Panel →
                </div>
              </button>
            ))}
          </div>

          <div className="surface-card rounded-sm p-5 grid gap-4 grid-cols-2 lg:grid-cols-4 text-xs">
            <div>
              <div className="text-[#b8a3a7]">Live Store Orders</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#fff7ec]">
                {orders.length}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Production Logs</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#e6cb91]">
                {manufacturingLogs.length}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Delivery Logs</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#7ed9a6]">
                {deliveryLogs.length}
              </div>
            </div>
            <div>
              <div className="text-[#b8a3a7]">Reports Sent to Admin</div>
              <div className="mt-1 font-display text-2xl tabular-nums text-[#fff7ec]">
                {managerReports.length}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Compact 3-Mode Switcher Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#d9b875]/20 bg-[#220914] p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {ROLE_CARDS.map(({ id, title, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectDepartment(id)}
                  className={`inline-flex items-center gap-2 rounded-sm px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                    department === id && tab === 'workstation'
                      ? 'bg-[#d9b875] text-[#1a0710]'
                      : 'border border-[#d9b875]/20 text-[#dfd0cc] hover:border-[#d9b875]/60'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{title}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setDepartment(null)}
              className="text-xs text-[#e6cb91] hover:underline cursor-pointer px-2"
            >
              All 3 Options
            </button>
          </div>

          {/* Secondary Utility Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#d9b875]/14 pb-4">
            {[
              {
                id: 'workstation' as StaffTab,
                label:
                  department === 'manufacturer'
                    ? 'Production Desk'
                    : department === 'delivery'
                    ? 'Delivery Desk'
                    : 'Manager Hub & Report',
                Icon:
                  department === 'manufacturer'
                    ? Factory
                    : department === 'delivery'
                    ? Truck
                    : LayoutDashboard,
              },
              { id: 'orders' as StaffTab, label: `Orders Queue (${orders.length})`, Icon: Package },
              { id: 'sales' as StaffTab, label: 'Sales & Best Sellers', Icon: BarChart3 },
              {
                id: 'inventory' as StaffTab,
                label: `Inventory (${inventory.length})`,
                Icon: Package,
              },
              {
                id: 'alerts' as StaffTab,
                label: `Stock Alerts (${stockAlertRows.length})`,
                Icon: Bell,
              },
              {
                id: 'customers' as StaffTab,
                label: `Customers (${customers.length})`,
                Icon: Users,
              },
              { id: 'profile' as StaffTab, label: 'My Profile', Icon: UserIcon },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-2 rounded-sm px-3.5 py-2 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  tab === id
                    ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                    : 'border border-[#d9b875]/20 text-[#dfd0cc] hover:border-[#d9b875]/50 hover:text-[#fff7ec]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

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

          {/* Orders Queue Tab */}
          {tab === 'orders' && renderOrdersQueue()}

          {/* Daily Sales Chart & Top-Selling Products Tab */}
          {tab === 'sales' && <SalesInsightsSection orders={orders} />}

          {/* Inventory Tab */}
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
                    {stockAlerts.lowStock.length} low (≤ {LOW_STOCK_THRESHOLD} pcs). Notify Admin
                    to restock.
                  </span>
                </div>
              )}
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
                    {inventory.map((p) => (
                      <tr key={p.id} className="hover:bg-[#2a0c19]/40">
                        <td className="py-3 px-5">
                          <div className="flex items-center gap-3">
                            <div className="h-11 w-14 overflow-hidden rounded-sm border border-[#d9b875]/16 shrink-0">
                              <ProductArtwork product={p} className="h-full w-full" compact />
                            </div>
                            <span className="font-medium text-[#fff7ec]">{p.name}</span>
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

          {/* Customer Back-in-Stock Alerts Tab */}
          {tab === 'alerts' && (
            <div className="surface-card rounded-sm overflow-x-auto">
              {stockAlertRows.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#c4b2b5]">
                  No customer restock requests right now. Requests submitted on sold-out items
                  appear here.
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

          {/* Customers Tab */}
          {tab === 'customers' && (
            <div className="surface-card rounded-sm overflow-x-auto">
              {customers.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#c4b2b5]">
                  No registered customers yet.
                </div>
              ) : (
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-xs text-[#d9b875]">
                      <th className="py-3.5 px-5 font-medium">Customer</th>
                      <th className="py-3.5 px-4 font-medium">Contact</th>
                      <th className="py-3.5 px-4 font-medium">Verified</th>
                      <th className="py-3.5 px-4 font-medium text-right">Orders</th>
                      <th className="py-3.5 px-5 font-medium text-right">Total spent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d9b875]/10">
                    {customers.map((c) => (
                      <tr key={c.id} className="hover:bg-[#2a0c19]/40">
                        <td className="py-3 px-5 font-medium text-[#fff7ec]">{c.name}</td>
                        <td className="py-3 px-4 text-xs text-[#c9b7ba]">
                          <div>{c.email}</div>
                          <div className="tabular-nums">{c.phone || '—'}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#e6cb91]">
                          {c.verified ? 'Verified' : 'Unverified'}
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
          )}

          {/* Personal Profile Tab */}
          {tab === 'profile' && (
            <ProfileSecuritySection
              user={user}
              onUserUpdated={onUserUpdated}
              onNotify={onNotify}
            />
          )}
        </>
      )}
    </div>
  );
}
