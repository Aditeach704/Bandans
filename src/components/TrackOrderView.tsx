import { useEffect, useState } from 'react';
import { Clock, ExternalLink, Printer, Search } from 'lucide-react';
import type { Order, UserProfile } from '../types';
import { cancelMyOrder, lookupOrder } from '../utils/api';
import {
  buildGoogleMapsUrl,
  canCancelOrder,
  DELIVERY_PROMISE,
  formatINR,
} from '../utils/storeLogic';

interface TrackOrderViewProps {
  initialOrderId?: string;
  currentUser?: UserProfile | null;
  onOpenInvoice?: (order: Order) => void;
  onNotify?: (msg: string, isError?: boolean) => void;
}

const PROGRESS_STEPS = ['New', 'Confirmed', 'Packed', 'Out for delivery', 'Delivered'];

export function TrackOrderView({
  initialOrderId = '',
  currentUser,
  onOpenInvoice,
  onNotify,
}: TrackOrderViewProps) {
  const [orderId, setOrderId] = useState(initialOrderId);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const runLookup = async (idToFetch: string) => {
    const clean = idToFetch.trim();
    if (!clean) {
      setError('Enter your order ID (for example, BND-...).');
      return;
    }
    setLoading(true);
    setError('');
    setOrder(null);
    setConfirmCancel(false);
    try {
      const found = await lookupOrder(clean);
      setOrder(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderId) {
      setOrderId(initialOrderId);
      runLookup(initialOrderId);
    }
  }, [initialOrderId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runLookup(orderId);
  };

  const handleCancelOrder = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      const updated = await cancelMyOrder(order.id);
      setOrder(updated);
      setConfirmCancel(false);
      onNotify?.(`Order ${order.id} cancelled.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not cancel order.';
      setError(msg);
      onNotify?.(msg, true);
    } finally {
      setCancelling(false);
    }
  };

  const activeStepIndex = order ? PROGRESS_STEPS.indexOf(order.status) : -1;
  const isOwner = Boolean(order && currentUser && order.userId === currentUser.id);
  const canOwnerCancel = Boolean(order && isOwner && canCancelOrder(order.status));

  return (
    <div className="mx-auto max-w-4xl px-6 py-16 md:py-24 space-y-10">
      <div className="space-y-3 animate-hero-reveal">
        <div className="text-xs tracking-[0.08em] text-[#d9b875]">
          Order Status
        </div>
        <h1 className="font-display text-4xl md:text-5xl font-medium text-[#fff7ec]">
          Track your order
        </h1>
        <p className="max-w-xl text-base text-[#c9b7ba]">
          Enter your Bandana's® Agarbatti order ID to check live fulfillment, printable bill, and{' '}
          {DELIVERY_PROMISE.toLowerCase()}.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#b8a3a7]"
            aria-hidden="true"
          />
          <label htmlFor="track-order-input" className="sr-only">
            Order ID
          </label>
          <input
            id="track-order-input"
            type="text"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            placeholder="Enter order ID (e.g. BND-...)"
            className="field-input rounded-sm py-3 pl-10 pr-4 text-sm tabular-nums"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="gold-button rounded-sm px-7 py-3 text-xs font-semibold tracking-wide cursor-pointer whitespace-nowrap"
        >
          {loading ? 'Searching…' : 'Check status'}
        </button>
      </form>

      {error && (
        <div className="rounded-sm border border-[#e08c8c]/35 bg-[#2e0e18] p-5 text-sm text-[#f3d1d1]">
          {error}
        </div>
      )}

      {order && (
        <div className="surface-card rounded-sm p-7 space-y-8 animate-rise-in">
          <div className="flex flex-col gap-4 border-b border-[#d9b875]/15 pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-xs text-[#d9b875]">Order ID</div>
              <div className="mt-1 font-display text-3xl font-medium text-[#fff7ec] tabular-nums">
                {order.id}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#b8a3a7] tabular-nums">
                <span>Placed {new Date(order.createdAt).toLocaleString('en-IN')}</span>
                {order.status !== 'Cancelled' && order.status !== 'Delivered' && (
                  <span className="inline-flex items-center gap-1 font-medium text-[var(--success)]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {DELIVERY_PROMISE}
                  </span>
                )}
              </div>
            </div>
            <div className="text-sm sm:text-right space-y-1.5">
              <div className="text-xs text-[#b8a3a7]">Status</div>
              <div className="text-lg font-medium text-[#e6cb91]">{order.status}</div>
              <div className="text-xs text-[#c4b2b5]">
                Payment: {order.paymentStatus} · Cash on Delivery
              </div>
              {onOpenInvoice && (
                <button
                  type="button"
                  onClick={() => onOpenInvoice(order)}
                  className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Print Bill</span>
                </button>
              )}
            </div>
          </div>

          {order.status !== 'Cancelled' ? (
            <div className="grid grid-cols-5 gap-2">
              {PROGRESS_STEPS.map((stage, idx) => {
                const reached = idx <= activeStepIndex;
                return (
                  <div key={stage} className="space-y-2">
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
                      <div
                        className={`h-full rounded-full transition-[width,background-color] duration-500 ${
                          reached
                            ? 'w-full bg-[var(--accent)] animate-progress-grow'
                            : 'w-0 bg-[var(--accent)]'
                        }`}
                        style={{ animationDelay: `${idx * 90}ms` }}
                      />
                    </div>
                    <div
                      className={`text-[11px] leading-tight transition-colors duration-300 ${
                        reached ? 'font-medium text-[#fff7ec]' : 'text-[#8e7a7f]'
                      }`}
                    >
                      {stage}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-sm text-[#f0a8a8]">This order has been cancelled.</div>
          )}

          <div className="grid gap-8 md:grid-cols-2">
            <div className="space-y-3">
              <h2 className="font-display text-xl text-[#fff7ec]">Items ordered</h2>
              <div className="divide-y divide-[#d9b875]/12 text-sm">
                {order.items.map((item, idx) => {
                  const isFree = Boolean(item.isFreeGift) || item.unitPrice === 0;
                  const qtyDisplay = item.unitLabel || `× ${item.quantity}`;
                  return (
                    <div
                      key={`${item.productId}-${item.unitPrice}-${isFree ? 'gift' : idx}`}
                      className="flex justify-between py-2.5 gap-4"
                    >
                      <span className="text-[#e6d5d2]">
                        {item.name}{' '}
                        <span className="text-xs text-[#b8a3a7]">{qtyDisplay}</span>
                      </span>
                      <span
                        className={`tabular-nums shrink-0 ${
                          isFree ? 'font-semibold text-[var(--success)]' : 'text-[#fff7ec]'
                        }`}
                      >
                        {isFree ? 'FREE (₹0)' : formatINR(item.lineTotal)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="space-y-1 border-t border-[#d9b875]/15 pt-3 text-sm">
                <div className="flex justify-between text-[#b8a3a7]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatINR(order.subtotal)}</span>
                </div>
                {(order.couponDiscount ?? 0) > 0 && (
                  <div className="flex justify-between text-[var(--success)]">
                    <span>Coupon ({order.couponCode})</span>
                    <span className="tabular-nums">−{formatINR(order.couponDiscount || 0)}</span>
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
                <div className="flex justify-between font-semibold text-[#fff7ec] pt-1">
                  <span>Total</span>
                  <span className="tabular-nums text-[#e6cb91]">{formatINR(order.total)}</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 text-sm">
              <h2 className="font-display text-xl text-[#fff7ec]">Delivery details</h2>
              <div className="space-y-1 text-[#d5c3c5]">
                <div className="font-medium text-[#fff7ec]">{order.delivery.recipient}</div>
                <div className="tabular-nums">{order.delivery.phone}</div>
                <div>{order.delivery.address}</div>
                <div>
                  {order.delivery.city}, {order.delivery.state} {order.delivery.pin}
                </div>
                {order.delivery.landmark && (
                  <div className="text-xs text-[#b8a3a7]">Landmark: {order.delivery.landmark}</div>
                )}
                {order.delivery.notes && (
                  <div className="text-xs text-[#b8a3a7]">Notes: {order.delivery.notes}</div>
                )}
              </div>
              {order.assignedTo && (
                <div className="pt-2 text-xs text-[#e6cb91]">
                  Assigned to: {order.assignedTo}
                </div>
              )}
              <a
                href={buildGoogleMapsUrl(order.delivery)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 pt-2 text-xs text-[#e6cb91] underline underline-offset-4 hover:text-[#fff7ec]"
              >
                <span>Open address in Google Maps</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {canOwnerCancel && (
            <div className="border-t border-[#d9b875]/15 pt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-[#b8a3a7]">
                You can cancel this order before it is packed.
              </span>
              {confirmCancel ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleCancelOrder}
                    className="rounded-sm border border-[#e08c8c]/60 bg-[#4b141a] px-3.5 py-1.5 font-semibold text-[#ffd7d7] cursor-pointer"
                  >
                    {cancelling ? 'Cancelling…' : 'Confirm cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="outline-button rounded-sm px-3.5 py-1.5 cursor-pointer"
                  >
                    Keep order
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="text-[#f0a8a8] underline underline-offset-4 hover:text-[#ffd7d7] cursor-pointer"
                >
                  Cancel Order
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
