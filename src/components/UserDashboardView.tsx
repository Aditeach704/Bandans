import { useEffect, useState } from 'react';
import { CheckCircle2, LogOut } from 'lucide-react';
import type { Order, UserProfile } from '../types';
import { fetchMyOrders } from '../utils/api';
import { formatINR } from '../utils/storeLogic';
import { ProfileSecuritySection } from './ProfileSecuritySection';

interface UserDashboardViewProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
  onExplore: () => void;
  onTrackOrder: (orderId: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function UserDashboardView({
  user,
  onUserUpdated,
  onLogout,
  onExplore,
  onTrackOrder,
  onNotify,
}: UserDashboardViewProps) {
  const [tab, setTab] = useState<'orders' | 'profile'>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  useEffect(() => {
    setLoadingOrders(true);
    fetchMyOrders()
      .then(setOrders)
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Could not load orders.', true))
      .finally(() => setLoadingOrders(false));
  }, []);

  const activeOrders = orders.filter(
    (o) => o.status !== 'Delivered' && o.status !== 'Cancelled'
  ).length;
  const totalSpent = orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + o.total, 0);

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

      {/* Metrics Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total orders', value: String(orders.length) },
          { label: 'In progress', value: String(activeOrders) },
          { label: 'Total spent', value: formatINR(totalSpent) },
          {
            label: 'Account status',
            value: 'Active',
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
              Orders placed from your account will appear here and go straight to our Staff Panel
              for packing and delivery.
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
            {orders.map((order) => (
              <div key={order.id} className="surface-card rounded-sm p-6 space-y-4">
                <div className="flex flex-col gap-3 border-b border-[#d9b875]/12 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="tabular-nums text-sm font-semibold text-[#e6cb91]">
                      {order.id}
                    </div>
                    <div className="text-xs text-[#b8a3a7] tabular-nums">
                      Placed {new Date(order.createdAt).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <span className="text-[#fff7ec] font-medium">Status: {order.status}</span>
                    <span className="text-[#c4b2b5]">
                      Payment: {order.paymentStatus} (
                      {order.paymentMethod === 'cod' ? 'COD' : 'Online'})
                    </span>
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
                      <div key={item.productId} className="flex justify-between gap-4 text-[#e6d5d2]">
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
                    {(order.tip ?? 0) > 0 && (
                      <div>Delivery tip: {formatINR(order.tip || 0)}</div>
                    )}
                    <div className="pt-1 text-base font-semibold tabular-nums text-[#e6cb91]">
                      Total: {formatINR(order.total)}
                    </div>
                  </div>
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
