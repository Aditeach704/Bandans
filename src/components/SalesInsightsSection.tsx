import { useMemo, useState } from 'react';
import { Award, TrendingUp } from 'lucide-react';
import type { Order } from '../types';
import { ORDER_STATUS_OPTIONS } from '../data/seedCatalog';
import {
  computeDailySalesSeries,
  computeTopSellingProducts,
  formatINR,
} from '../utils/storeLogic';

interface SalesInsightsSectionProps {
  orders: Order[];
  days?: number;
}

export function SalesInsightsSection({ orders, days: initialDays = 14 }: SalesInsightsSectionProps) {
  const [days, setDays] = useState<number>(initialDays);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const series = useMemo(() => computeDailySalesSeries(orders, days), [orders, days]);
  const topProducts = useMemo(() => computeTopSellingProducts(orders, 8), [orders]);

  const maxRevenue = Math.max(100, ...series.map((d) => d.revenue));
  const totalPeriodRevenue = series.reduce((s, d) => s + d.revenue, 0);
  const totalPeriodOrders = series.reduce((s, d) => s + d.orders, 0);
  const avgOrderValue = totalPeriodOrders > 0 ? totalPeriodRevenue / totalPeriodOrders : 0;
  const activePoint = hoveredIdx !== null ? series[hoveredIdx] : null;

  const statusBreakdown = useMemo(() => {
    const total = Math.max(1, orders.length);
    return ORDER_STATUS_OPTIONS.map((status) => {
      const count = orders.filter((o) => o.status === status).length;
      const value = orders
        .filter((o) => o.status === status)
        .reduce((s, o) => s + (Number(o.total) || 0), 0);
      return {
        status,
        count,
        value,
        pct: Math.round((count / total) * 100),
      };
    });
  }, [orders]);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Daily Sales Bar Chart */}
        <div className="surface-card rounded-sm p-6 space-y-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#d9b875]">
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sales trend</span>
              </div>
              <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
                Daily Sales Chart
              </h2>
              <div className="flex items-center gap-1 pt-1">
                {[7, 14, 30].map((range) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => {
                      setDays(range);
                      setHoveredIdx(null);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-sm cursor-pointer transition-colors ${
                      days === range
                        ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                        : 'border border-[#d9b875]/20 text-[#d8c7c4] hover:border-[#d9b875]/50'
                    }`}
                  >
                    {range} Days
                  </button>
                ))}
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="text-[#b8a3a7]">
                {activePoint ? activePoint.label : `Total (${totalPeriodOrders} orders)`}
              </div>
              <div className="font-display text-3xl font-medium tabular-nums text-[#e6cb91]">
                {formatINR(activePoint ? activePoint.revenue : totalPeriodRevenue)}
              </div>
              <div className="text-[11px] text-[#c4b2b5] tabular-nums">
                {activePoint
                  ? `${activePoint.orders} order${activePoint.orders === 1 ? '' : 's'}`
                  : `Avg order: ${formatINR(avgOrderValue)}`}
              </div>
            </div>
          </div>

          <div className="pt-2">
            <div className="flex h-52 items-end gap-1 sm:gap-1.5 border-b border-[#d9b875]/20 pb-2">
              {series.map((point, idx) => {
                const heightPct =
                  point.revenue > 0 ? Math.max(8, Math.round((point.revenue / maxRevenue) * 100)) : 2;
                const isHovered = hoveredIdx === idx;
                return (
                  <button
                    key={point.dateKey}
                    type="button"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setHoveredIdx(idx)}
                    onBlur={() => setHoveredIdx(null)}
                    aria-label={`${point.label}: ${formatINR(point.revenue)} from ${point.orders} orders`}
                    className="group flex h-full flex-1 flex-col items-center justify-end gap-1 cursor-pointer focus:outline-none"
                  >
                    <div
                      className={`w-full rounded-t-[2px] transition-[height,background-color] duration-150 ${
                        point.revenue > 0
                          ? isHovered
                            ? 'bg-[#f1d594]'
                            : 'bg-[#d9b875]'
                          : 'bg-[#381423]'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex justify-between text-[10px] text-[#b8a3a7] tabular-nums">
              <span>{series[0]?.label}</span>
              <span>{series[Math.floor(series.length / 2)]?.label}</span>
              <span>{series[series.length - 1]?.label}</span>
            </div>
          </div>
        </div>

        {/* Top Selling Products */}
        <div className="surface-card rounded-sm p-6 space-y-4 lg:col-span-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#d9b875]">
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ranked by units sold</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#fff7ec]">
              Top-Selling Products
            </h2>
          </div>

          {topProducts.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#c4b2b5]">
              No completed or active sales yet. Once orders arrive, best sellers appear here.
            </p>
          ) : (
            <div className="space-y-3">
              {topProducts.map((row, idx) => {
                const pct = Math.round((row.unitsSold / Math.max(1, topProducts[0].unitsSold)) * 100);
                return (
                  <div key={row.productId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="tabular-nums font-bold text-[#d9b875]">#{idx + 1}</span>
                        <span className="truncate font-medium text-[#fff7ec]">{row.name}</span>
                        {row.isBestSeller && (
                          <span className="shrink-0 text-[10px] font-semibold text-[#e6cb91]">
                            · Best Seller
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 tabular-nums text-[#e6cb91]">
                        {row.unitsSold} pcs · {formatINR(row.revenue)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#381423]">
                      <div className="h-full bg-[#d9b875]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Order Status Breakdown Strip */}
      <div className="surface-card rounded-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xl font-medium text-[#fff7ec]">
            Orders by Status &amp; Value
          </h3>
          <span className="text-xs tabular-nums text-[#b8a3a7]">
            {orders.length} total order{orders.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {statusBreakdown.map((row) => (
            <div key={row.status} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#e0cfd0]">{row.status}</span>
                <span className="tabular-nums text-[#e6cb91]">
                  {row.count} ({row.pct}%) · {formatINR(row.value)}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#381423] overflow-hidden">
                <div className="h-full bg-[#d9b875]" style={{ width: `${row.pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
