import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Heart,
  LogOut,
  MapPin,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import type { CustomerNotification, Order, OrderStatus, Product, UserProfile } from '../types';
import { cancelMyOrder, fetchMyOrders } from '../utils/api';
import {
  buildOrdersCsv,
  checkPinDelivery,
  downloadCsvFile,
  getTodayIsoDate,
} from '../utils/operationsLogic';
import {
  canCancelOrder,
  DELIVERY_PROMISE,
  formatINR,
  formatProductPriceDisplay,
  getAllowedPrices,
} from '../utils/storeLogic';
import { ProductArtwork } from './ProductArtwork';
import { ProfileSecuritySection } from './ProfileSecuritySection';

interface UserDashboardViewProps {
  user: UserProfile;
  products: Product[];
  wishlist: string[];
  notifications: CustomerNotification[];
  onMarkNotificationsRead: () => void;
  onToggleWishlist: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product, quantity: number, unitPrice: number) => void;
  onReorderOrder: (order: Order) => void;
  onOpenInvoice: (order: Order) => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
  onExplore: () => void;
  onTrackOrder: (orderId: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const PROGRESS_STEPS: OrderStatus[] = [
  'New',
  'Confirmed',
  'Packed',
  'Out for delivery',
  'Delivered',
];

export function UserDashboardView({
  user,
  products,
  wishlist,
  notifications,
  onMarkNotificationsRead,
  onToggleWishlist,
  onSelectProduct,
  onAddToCart,
  onReorderOrder,
  onOpenInvoice,
  onUserUpdated,
  onLogout,
  onExplore,
  onTrackOrder,
  onNotify,
}: UserDashboardViewProps) {
  const [tab, setTab] = useState<'orders' | 'favorites' | 'alerts' | 'profile'>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // OP Controls state
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all');
  const [orderSort, setOrderSort] = useState<'newest' | 'oldest' | 'highest'>('newest');
  const [favSearch, setFavSearch] = useState('');
  const [alertFilter, setAlertFilter] = useState<'all' | 'unread'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [quickPin, setQuickPin] = useState(user.defaultAddress?.pin || '');

  const loadOrders = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoadingOrders(true);
    try {
      const list = await fetchMyOrders();
      setOrders(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load orders.', true);
    } finally {
      setLoadingOrders(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, []);

  const unreadAlerts = notifications.filter((n) => !n.read).length;

  const favoriteProducts = useMemo(() => {
    const set = new Set(wishlist);
    const needle = favSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!set.has(p.id)) return false;
      if (!needle) return true;
      return `${p.name} ${p.category} ${p.pack}`.toLowerCase().includes(needle);
    });
  }, [products, wishlist, favSearch]);

  const totalSavedFavorites = useMemo(() => {
    const set = new Set(wishlist);
    return products.filter((p) => set.has(p.id)).length;
  }, [products, wishlist]);

  const nonCancelled = useMemo(
    () => orders.filter((o) => o.status !== 'Cancelled'),
    [orders]
  );
  const activeOrders = nonCancelled.filter((o) => o.status !== 'Delivered').length;
  const deliveredOrders = nonCancelled.filter((o) => o.status === 'Delivered').length;
  const totalSpent = nonCancelled.reduce((sum, o) => sum + o.total, 0);
  const totalSavings = nonCancelled.reduce(
    (sum, o) => sum + (Number(o.couponDiscount) || 0) + (Number(o.bulkDiscount) || 0),
    0
  );
  const avgOrderValue = nonCancelled.length > 0 ? Math.round(totalSpent / nonCancelled.length) : 0;

  const filteredOrders = useMemo(() => {
    const needle = orderSearch.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (orderFilter === 'active' && (o.status === 'Delivered' || o.status === 'Cancelled')) {
        return false;
      }
      if (orderFilter === 'delivered' && o.status !== 'Delivered') return false;
      if (orderFilter === 'cancelled' && o.status !== 'Cancelled') return false;
      if (!needle) return true;
      return [
        o.id,
        o.status,
        o.delivery.city,
        o.delivery.pin,
        o.couponCode || '',
        ...o.items.map((i) => i.name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
    return [...list].sort((a, b) => {
      if (orderSort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
      if (orderSort === 'highest') return b.total - a.total;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [orders, orderFilter, orderSearch, orderSort]);

  const filteredAlerts = useMemo(
    () => (alertFilter === 'unread' ? notifications.filter((n) => !n.read) : notifications),
    [notifications, alertFilter]
  );

  const pinStatus = useMemo(
    () => (quickPin.length === 6 ? checkPinDelivery(quickPin) : null),
    [quickPin]
  );

  const handleCopy = (value: string, label: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(value);
    onNotify(`Copied ${label}.`);
    window.setTimeout(() => setCopiedId((prev) => (prev === value ? null : prev)), 1600);
  };

  const handleAddAllFavorites = () => {
    const available = favoriteProducts.filter((p) => p.stock > 0);
    if (available.length === 0) {
      onNotify('No in-stock favorites to add.', true);
      return;
    }
    for (const p of available) {
      onAddToCart(p, 1, getAllowedPrices(p)[0]);
    }
    onNotify(`Added ${available.length} favorite item(s) to your bag.`);
  };

  const handleConfirmCancel = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      const updated = await cancelMyOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setConfirmCancelId(null);
      onNotify(`Order ${orderId} cancelled.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not cancel order.', true);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-10 md:py-14 space-y-8">
      {/* Header & Primary Controls */}
      <div className="flex flex-col gap-5 border-b border-[var(--line)] pb-6 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <div className="text-xs tracking-[0.06em] text-[var(--accent-gold)] font-medium">
            {user.role === 'dukandar'
              ? `Dukan / Shopkeeper Dashboard · USP Pricing${user.shopName ? ` · ${user.shopName}` : ''}`
              : 'Customer Dashboard · Active account'}
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-[var(--ink-primary)]">
            Welcome, {user.name}
          </h1>
          <p className="text-xs text-[var(--ink-muted)]">
            {user.email}
            {user.phone ? ` · ${user.phone}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadOrders(true)}
            className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={onExplore}
            className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>Shop</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadCsvFile(`my-bandanas-orders-${getTodayIsoDate()}.csv`, buildOrdersCsv(orders));
              onNotify(`Exported ${orders.length} order(s) to CSV.`);
            }}
            disabled={orders.length === 0}
            className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`px-4 py-2 text-xs font-semibold rounded-sm cursor-pointer transition-colors ${
            tab === 'orders'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
          }`}
        >
          My Orders ({orders.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('alerts')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-sm cursor-pointer transition-colors ${
            tab === 'alerts'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
          }`}
        >
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{unreadAlerts > 0 ? `Order Alerts (${unreadAlerts} new)` : `Order Alerts (${notifications.length})`}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('favorites')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-sm cursor-pointer transition-colors ${
            tab === 'favorites'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
          }`}
        >
          <Heart className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Favorites ({totalSavedFavorites})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('profile')}
          className={`px-4 py-2 text-xs font-semibold rounded-sm cursor-pointer transition-colors ${
            tab === 'profile'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
          }`}
        >
          Personal Details &amp; Address
        </button>
      </div>

      {/* Live Unread Alert Banner */}
      {unreadAlerts > 0 && tab !== 'alerts' && (
        <div className="surface-card rounded-sm border border-[var(--accent)]/45 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-[var(--ink-primary)]">
            <Bell className="h-4 w-4 text-[var(--accent-gold)] shrink-0" aria-hidden="true" />
            <span>
              <strong>{unreadAlerts} new order update{unreadAlerts === 1 ? '' : 's'}:</strong>{' '}
              {notifications.find((n) => !n.read)?.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className="gold-button rounded-sm px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            View updates
          </button>
        </div>
      )}

      {/* Enhanced Metrics Strip */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total orders', value: String(orders.length) },
          { label: 'In progress', value: String(activeOrders) },
          { label: 'Delivered', value: String(deliveredOrders) },
          { label: 'Total spent', value: formatINR(totalSpent) },
          { label: 'Avg order', value: formatINR(avgOrderValue) },
          { label: 'Savings', value: formatINR(totalSavings) },
        ].map((stat) => (
          <div key={stat.label} className="surface-card rounded-sm p-4">
            <div className="text-[11px] text-[var(--ink-muted)]">{stat.label}</div>
            <div className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Quick Delivery PIN Status Strip */}
      <div className="surface-card rounded-sm p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
          <MapPin className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
          <span>
            {pinStatus ? (
              <>
                <strong className={pinStatus.serviceable ? 'text-[var(--success)]' : 'text-[var(--accent-gold)]'}>
                  {pinStatus.etaLabel}:
                </strong>{' '}
                {pinStatus.message}
              </>
            ) : (
              'Check any 6-digit PIN code against our 15 km Bhadreswar 48-hour express zone.'
            )}
          </span>
        </div>
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={quickPin}
          onChange={(e) => setQuickPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="PIN e.g. 712124"
          aria-label="Check delivery PIN"
          className="field-input w-full md:w-44 rounded-sm px-3 py-1.5 text-xs tabular-nums"
        />
      </div>

      {tab === 'orders' ? (
        loadingOrders ? (
          <div className="surface-card rounded-sm p-10 text-center text-sm text-[var(--ink-muted)]">
            Loading your orders…
          </div>
        ) : orders.length === 0 ? (
          <div className="surface-card rounded-sm p-12 text-center space-y-4">
            <h2 className="font-display text-3xl text-[var(--ink-primary)]">No orders yet</h2>
            <p className="text-sm text-[var(--ink-secondary)]">
              Orders placed from your account will appear here with live status alerts, printable
              bills, and {DELIVERY_PROMISE.toLowerCase()}.
            </p>
            <button
              type="button"
              onClick={onExplore}
              className="gold-button rounded-sm px-6 py-2.5 text-xs font-semibold cursor-pointer"
            >
              Start shopping
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* One-Click Reorder Monthly Puja Pack (#7) */}
            {(() => {
              const latest = orders.find((o) => o.status !== 'Cancelled');
              if (!latest) return null;
              return (
                <div className="surface-card rounded-sm p-5 flex flex-wrap items-center justify-between gap-4 border border-[var(--accent)]/30">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
                      Quick Repeat Order
                    </div>
                    <div className="font-display text-xl text-[var(--ink-primary)]">
                      Reorder Monthly Puja Pack
                    </div>
                    <div className="text-xs text-[var(--ink-secondary)]">
                      Add all {latest.items.reduce((s, i) => s + i.quantity, 0)} item(s) from{' '}
                      <span className="font-mono text-[var(--accent-gold)]">{latest.id}</span> ({formatINR(latest.total)}) in one tap.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onReorderOrder(latest)}
                    className="gold-button inline-flex items-center gap-2 rounded-sm px-5 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reorder Now</span>
                  </button>
                </div>
              );
            })()}

            {/* Order Search, Filter & Sort Toolbar */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${orders.length})` },
                    { id: 'active', label: `Active (${activeOrders})` },
                    { id: 'delivered', label: `Delivered (${deliveredOrders})` },
                    { id: 'cancelled', label: `Cancelled (${orders.length - nonCancelled.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setOrderFilter(f.id)}
                    className={`rounded-sm px-3 py-1.5 text-xs cursor-pointer ${
                      orderFilter === f.id
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                        : 'border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-none sm:w-56">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search order ID, item, PIN…"
                    className="field-input w-full rounded-sm py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
                <select
                  aria-label="Sort orders"
                  value={orderSort}
                  onChange={(e) => setOrderSort(e.target.value as 'newest' | 'oldest' | 'highest')}
                  className="field-input rounded-sm px-2.5 py-1.5 text-xs"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="highest">Highest total</option>
                </select>
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="surface-card rounded-sm p-10 text-center text-xs text-[var(--ink-muted)]">
                No orders match your filter.
              </div>
            ) : (
              filteredOrders.map((order) => {
                const cancellable = canCancelOrder(order.status);
                const confirmingCancel = confirmCancelId === order.id;
                const stepIdx = PROGRESS_STEPS.indexOf(order.status);
                return (
                  <div key={order.id} className="surface-card rounded-sm p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col gap-3 border-b border-[var(--line)] pb-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tabular-nums text-sm font-semibold text-[var(--accent-gold)]">
                            {order.id}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(order.id, 'order ID')}
                            aria-label={`Copy order ID ${order.id}`}
                            className="text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer p-0.5"
                          >
                            {copiedId === order.id ? (
                              <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {order.status !== 'Cancelled' && order.status !== 'Delivered' && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--success)]">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {DELIVERY_PROMISE}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                          Placed {new Date(order.createdAt).toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <span className="text-[var(--ink-primary)] font-medium">Status: {order.status}</span>
                        <span className="text-[var(--ink-secondary)]">
                          Payment: {order.paymentStatus} (COD)
                        </span>
                        <button
                          type="button"
                          onClick={() => onReorderOrder(order)}
                          className="gold-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>Reorder</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(order)}
                          className="outline-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs cursor-pointer"
                        >
                          <Printer className="h-3 w-3" aria-hidden="true" />
                          <span>Print Bill</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onTrackOrder(order.id)}
                          className="text-[var(--accent)] underline underline-offset-4 cursor-pointer"
                        >
                          Track
                        </button>
                      </div>
                    </div>

                    {/* Visual Progress Bar */}
                    {order.status !== 'Cancelled' && stepIdx >= 0 && (
                      <div className="grid grid-cols-5 gap-1.5">
                        {PROGRESS_STEPS.map((st, idx) => (
                          <div key={st} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full ${
                                idx <= stepIdx ? 'bg-[var(--accent-gold)]' : 'bg-[var(--line)]'
                              }`}
                            />
                            <div
                              className={`text-[10px] truncate ${
                                idx <= stepIdx
                                  ? 'text-[var(--ink-primary)] font-medium'
                                  : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              {st}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid gap-4 md:grid-cols-12 text-sm">
                      <div className="space-y-1 md:col-span-7">
                        {order.items.map((item) => (
                          <div key={`${item.productId}-${item.unitPrice}`} className="flex justify-between gap-4 text-[var(--ink-secondary)]">
                            <span>
                              {item.name} × {item.quantity}
                            </span>
                            <span className="tabular-nums text-[var(--ink-primary)]">{formatINR(item.lineTotal)}</span>
                          </div>
                        ))}
                      </div>
                      <div className="md:col-span-5 md:text-right space-y-1 text-xs text-[var(--ink-secondary)]">
                        <div>
                          Deliver to: {order.delivery.recipient}, {order.delivery.city}{' '}
                          {order.delivery.pin}
                        </div>
                        {(order.couponDiscount ?? 0) > 0 && (
                          <div className="text-[var(--success)]">
                            Coupon {order.couponCode}: −{formatINR(order.couponDiscount || 0)}
                          </div>
                        )}
                        {(order.tip ?? 0) > 0 && (
                          <div>Delivery tip: {formatINR(order.tip || 0)}</div>
                        )}
                        <div className="pt-1 text-base font-semibold tabular-nums text-[var(--accent-gold)]">
                          Total: {formatINR(order.total)}
                        </div>
                      </div>
                    </div>

                    {cancellable && (
                      <div className="border-t border-[var(--line)] pt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-[var(--ink-muted)]">
                          Cancellation window open (before order is packed).
                        </span>
                        {confirmingCancel ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={cancellingId === order.id}
                              onClick={() => handleConfirmCancel(order.id)}
                              className="rounded-sm border border-[var(--danger-line)] bg-[var(--danger-bg)] px-3 py-1.5 font-semibold text-[var(--danger)] cursor-pointer"
                            >
                              {cancellingId === order.id ? 'Cancelling…' : 'Confirm cancel'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              className="outline-button rounded-sm px-3 py-1.5 cursor-pointer"
                            >
                              Keep order
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(order.id)}
                            className="text-[var(--danger)] underline underline-offset-4 cursor-pointer"
                          >
                            Cancel Order
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )
      ) : tab === 'alerts' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['all', 'unread'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setAlertFilter(f)}
                  className={`rounded-sm px-3 py-1.5 text-xs cursor-pointer ${
                    alertFilter === f
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                      : 'border border-[var(--line)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {f === 'all' ? `All (${notifications.length})` : `Unread (${unreadAlerts})`}
                </button>
              ))}
            </div>
            {unreadAlerts > 0 && (
              <button
                type="button"
                onClick={onMarkNotificationsRead}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>
          {filteredAlerts.length === 0 ? (
            <div className="surface-card rounded-sm p-12 text-center text-sm text-[var(--ink-muted)]">
              No order alerts matching this filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAlerts.map((note) => (
                <div
                  key={note.id}
                  className={`surface-card rounded-sm p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${
                    !note.read ? 'border-[var(--accent)]/60' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[var(--accent-gold)]">{note.status}</span>
                      {!note.read && <span className="font-semibold text-[var(--danger)]">• New</span>}
                      <span className="tabular-nums text-[var(--ink-muted)]">
                        {new Date(note.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--ink-primary)]">{note.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTrackOrder(note.orderId)}
                    className="outline-button rounded-sm px-3 py-1.5 text-xs cursor-pointer self-start sm:self-center shrink-0"
                  >
                    Track order
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'favorites' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
              <input
                type="search"
                value={favSearch}
                onChange={(e) => setFavSearch(e.target.value)}
                placeholder="Search saved favorites…"
                className="field-input w-full rounded-sm py-2 pl-9 pr-3 text-xs"
              />
            </div>
            {favoriteProducts.some((p) => p.stock > 0) && (
              <button
                type="button"
                onClick={handleAddAllFavorites}
                className="gold-button inline-flex items-center gap-1.5 rounded-sm px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>Add All In-Stock to Bag</span>
              </button>
            )}
          </div>
          {favoriteProducts.length === 0 ? (
            <div className="surface-card rounded-sm p-12 text-center space-y-4">
              <h2 className="font-display text-3xl text-[var(--ink-primary)]">No favorites found</h2>
              <p className="text-sm text-[var(--ink-secondary)]">
                Tap the heart icon on any agarbatti, dhoop, or combo pack to keep it here for quick
                reordering.
              </p>
              <button
                type="button"
                onClick={onExplore}
                className="gold-button rounded-sm px-6 py-2.5 text-xs font-semibold cursor-pointer"
              >
                Browse collection
              </button>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {favoriteProducts.map((p) => (
                <div key={p.id} className="surface-card rounded-sm overflow-hidden flex flex-col">
                  <button
                    type="button"
                    onClick={() => onSelectProduct(p)}
                    className="block aspect-[4/3] w-full cursor-pointer"
                  >
                    <ProductArtwork product={p} className="h-full w-full" />
                  </button>
                  <div className="p-4 flex flex-1 flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-display text-xl font-medium text-[var(--ink-primary)] truncate">
                          {p.name}
                        </div>
                        <div className="text-xs font-semibold tabular-nums text-[var(--accent-gold)]">
                          {formatProductPriceDisplay(p, user.role)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(p.id)}
                        aria-label={`Remove ${p.name} from favorites`}
                        className="text-[var(--ink-muted)] hover:text-[var(--danger)] p-1 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={p.stock <= 0}
                      onClick={() => onAddToCart(p, 1, getAllowedPrices(p)[0])}
                      className="gold-button mt-auto w-full rounded-sm py-2 text-xs font-semibold cursor-pointer"
                    >
                      {p.stock > 0 ? 'Add to bag' : 'Out of stock'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <ProfileSecuritySection
          user={user}
          showAddress
          onUserUpdated={onUserUpdated}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
