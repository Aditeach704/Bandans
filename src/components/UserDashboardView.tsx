import { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, Clock, Heart, LogOut, Printer, RotateCcw, Trash2 } from 'lucide-react';
import type { CustomerNotification, Order, Product, UserProfile } from '../types';
import { cancelMyOrder, fetchMyOrders } from '../utils/api';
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
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    setLoadingOrders(true);
    fetchMyOrders()
      .then(setOrders)
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Could not load orders.', true))
      .finally(() => setLoadingOrders(false));
  }, []);

  const unreadAlerts = notifications.filter((n) => !n.read).length;

  const favoriteProducts = useMemo(() => {
    const set = new Set(wishlist);
    return products.filter((p) => set.has(p.id));
  }, [products, wishlist]);

  const activeOrders = orders.filter(
    (o) => o.status !== 'Delivered' && o.status !== 'Cancelled'
  ).length;
  const totalSpent = orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + o.total, 0);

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
    <div className="mx-auto max-w-6xl px-6 py-12 md:py-16 space-y-10">
      <div className="flex flex-col gap-5 border-b border-[#d9b875]/18 pb-7 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <div className="text-xs tracking-[0.08em] text-[#d9b875]">
            {user.role === 'dukandar'
              ? `Dukan / Shopkeeper Dashboard · USP Pricing${user.shopName ? ` · ${user.shopName}` : ''}`
              : 'Customer Dashboard · Active account'}
          </div>
          <h1 className="font-display text-4xl font-medium text-[#fff7ec]">
            Welcome, {user.name}
          </h1>
          <p className="text-sm text-[#c4b2b5]">
            {user.email}
            {user.phone ? ` · ${user.phone}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`px-4 py-2 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
              tab === 'orders'
                ? 'bg-[#d9b875] text-[#1a0710]'
                : 'border border-[#d9b875]/22 text-[#e0cfd0] hover:border-[#d9b875]'
            }`}
          >
            My Orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
              tab === 'alerts'
                ? 'bg-[#d9b875] text-[#1a0710]'
                : 'border border-[#d9b875]/22 text-[#e0cfd0] hover:border-[#d9b875]'
            }`}
          >
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{unreadAlerts > 0 ? `Order Alerts (${unreadAlerts} new)` : `Order Alerts (${notifications.length})`}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('favorites')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
              tab === 'favorites'
                ? 'bg-[#d9b875] text-[#1a0710]'
                : 'border border-[#d9b875]/22 text-[#e0cfd0] hover:border-[#d9b875]'
            }`}
          >
            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Favorites ({favoriteProducts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`px-4 py-2 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
              tab === 'profile'
                ? 'bg-[#d9b875] text-[#1a0710]'
                : 'border border-[#d9b875]/22 text-[#e0cfd0] hover:border-[#d9b875]'
            }`}
          >
            Personal Details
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

      {/* Live Unread Alert Banner */}
      {unreadAlerts > 0 && tab !== 'alerts' && (
        <div className="rounded-sm border border-[#d9b875]/45 bg-[#2a0c19] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-[#fff7ec]">
            <Bell className="h-4 w-4 text-[#d9b875] shrink-0" aria-hidden="true" />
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

      {/* Metrics Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total orders', value: String(orders.length) },
          { label: 'In progress', value: String(activeOrders) },
          { label: 'Total spent', value: formatINR(totalSpent) },
          {
            label: 'Favorites saved',
            value: String(favoriteProducts.length),
            icon: true,
          },
        ].map((stat) => (
          <div key={stat.label} className="surface-card rounded-sm p-5">
            <div className="text-xs text-[#b8a3a7]">{stat.label}</div>
            <div className="mt-2 flex items-center gap-2 font-display text-3xl font-medium tabular-nums text-[#fff7ec]">
              {stat.icon && <CheckCircle2 className="h-5 w-5 text-[#d9b875]" />}
              <span>{stat.value}</span>
            </div>
          </div>
        ))}
      </div>

      {tab === 'orders' ? (
        loadingOrders ? (
          <div className="surface-card rounded-sm p-10 text-center text-sm text-[#c4b2b5]">
            Loading your orders…
          </div>
        ) : orders.length === 0 ? (
          <div className="surface-card rounded-sm p-12 text-center space-y-4">
            <h2 className="font-display text-3xl text-[#fff7ec]">No orders yet</h2>
            <p className="text-sm text-[#c4b2b5]">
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
                <div className="surface-card rounded-sm p-5 flex flex-wrap items-center justify-between gap-4 border border-[#d9b875]/30">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#e6cb91]">
                      Quick Repeat Order
                    </div>
                    <div className="font-display text-xl text-[#fff7ec]">
                      Reorder Monthly Puja Pack
                    </div>
                    <div className="text-xs text-[#c4b2b5]">
                      Add all {latest.items.reduce((s, i) => s + i.quantity, 0)} item(s) from{' '}
                      <span className="font-mono text-[#e6cb91]">{latest.id}</span> ({formatINR(latest.total)}) in one tap.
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
            {orders.map((order) => {
              const cancellable = canCancelOrder(order.status);
              const confirmingCancel = confirmCancelId === order.id;
              return (
                <div key={order.id} className="surface-card rounded-sm p-6 space-y-4">
                  <div className="flex flex-col gap-3 border-b border-[#d9b875]/12 pb-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tabular-nums text-sm font-semibold text-[#e6cb91]">
                          {order.id}
                        </span>
                        {order.status !== 'Cancelled' && order.status !== 'Delivered' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#7ed9a6]">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {DELIVERY_PROMISE}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#b8a3a7] tabular-nums">
                        Placed {new Date(order.createdAt).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="text-[#fff7ec] font-medium">Status: {order.status}</span>
                      <span className="text-[#c4b2b5]">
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
                        className="text-[#e6cb91] underline underline-offset-4 hover:text-[#fff7ec] cursor-pointer"
                      >
                        Track
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-12 text-sm">
                    <div className="space-y-1 md:col-span-7">
                      {order.items.map((item) => (
                        <div key={`${item.productId}-${item.unitPrice}`} className="flex justify-between gap-4 text-[#e6d5d2]">
                          <span>
                            {item.name} × {item.quantity}
                          </span>
                          <span className="tabular-nums">{formatINR(item.lineTotal)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="md:col-span-5 md:text-right space-y-1 text-xs text-[#c4b2b5]">
                      <div>
                        Deliver to: {order.delivery.recipient}, {order.delivery.city}{' '}
                        {order.delivery.pin}
                      </div>
                      {(order.couponDiscount ?? 0) > 0 && (
                        <div className="text-[#7ed9a6]">
                          Coupon {order.couponCode}: −{formatINR(order.couponDiscount || 0)}
                        </div>
                      )}
                      {(order.tip ?? 0) > 0 && (
                        <div>Delivery tip: {formatINR(order.tip || 0)}</div>
                      )}
                      <div className="pt-1 text-base font-semibold tabular-nums text-[#e6cb91]">
                        Total: {formatINR(order.total)}
                      </div>
                    </div>
                  </div>

                  {cancellable && (
                    <div className="border-t border-[#d9b875]/10 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#b8a3a7]">
                        Cancellation window open (before order is packed).
                      </span>
                      {confirmingCancel ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={cancellingId === order.id}
                            onClick={() => handleConfirmCancel(order.id)}
                            className="rounded-sm border border-[#e08c8c]/60 bg-[#4b141a] px-3 py-1.5 font-semibold text-[#ffd7d7] hover:bg-[#611a22] cursor-pointer"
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
                          className="text-[#f0a8a8] underline underline-offset-4 hover:text-[#ffd7d7] cursor-pointer"
                        >
                          Cancel Order
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'alerts' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[#c4b2b5]">
              Live alerts arrive here whenever your order is Confirmed, Packed, Out for delivery, or
              Delivered.
            </p>
            {unreadAlerts > 0 && (
              <button
                type="button"
                onClick={onMarkNotificationsRead}
                className="outline-button rounded-sm px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <div className="surface-card rounded-sm p-12 text-center text-sm text-[#c4b2b5]">
              No order alerts yet. Updates appear automatically when staff pack or deliver your
              orders.
            </div>
          ) : (
            <div className="space-y-3">
              {notifications.map((note) => (
                <div
                  key={note.id}
                  className={`surface-card rounded-sm p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${
                    !note.read ? 'border-[#d9b875]/60' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#e6cb91]">{note.status}</span>
                      {!note.read && (
                        <span className="font-semibold text-[#f3d1d1]">• New</span>
                      )}
                      <span className="tabular-nums text-[#b8a3a7]">
                        {new Date(note.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-sm text-[#fff7ec]">{note.message}</p>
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
        favoriteProducts.length === 0 ? (
          <div className="surface-card rounded-sm p-12 text-center space-y-4">
            <h2 className="font-display text-3xl text-[#fff7ec]">No favorites saved yet</h2>
            <p className="text-sm text-[#c4b2b5]">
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
                      <div className="font-display text-xl font-medium text-[#fff7ec] truncate">
                        {p.name}
                      </div>
                      <div className="text-xs font-semibold tabular-nums text-[#e6cb91]">
                        {formatProductPriceDisplay(p, user.role)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleWishlist(p.id)}
                      aria-label={`Remove ${p.name} from favorites`}
                      className="text-[#c9b7ba] hover:text-[#f0a8a8] p-1 cursor-pointer"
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
        )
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
