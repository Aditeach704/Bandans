import { useEffect, useMemo } from 'react';
import { MapPin, Printer, X } from 'lucide-react';
import { BRAND_INFO } from '../data/seedCatalog';
import type { Order } from '../types';
import { getTodayIsoDate, groupOrdersByArea } from '../utils/operationsLogic';
import { formatINR } from '../utils/storeLogic';

interface DeliveryRunSheetModalProps {
  open: boolean;
  orders: Order[];
  title?: string;
  onClose: () => void;
}

export function DeliveryRunSheetModal({
  open,
  orders,
  title = 'Daily Delivery Run Sheet',
  onClose,
}: DeliveryRunSheetModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'Cancelled' && o.status !== 'Delivered'),
    [orders]
  );

  const displayOrders = activeOrders.length > 0 ? activeOrders : orders.filter((o) => o.status !== 'Cancelled');
  const groups = useMemo(() => groupOrdersByArea(displayOrders), [displayOrders]);
  const totalCod = useMemo(
    () =>
      displayOrders
        .filter((o) => o.paymentStatus !== 'Paid')
        .reduce((sum, o) => sum + (Number(o.total) || 0), 0),
    [displayOrders]
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-4 sm:p-6 print:static print:bg-white print:p-0"
    >
      <div className="w-full max-w-4xl rounded-sm border border-[var(--line-strong)] bg-white text-[#1e1217] shadow-2xl print:max-w-none print:border-0 print:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5d8c8] bg-[#faf8f5] px-6 py-3.5 print:hidden">
          <div className="text-sm font-semibold text-[#1e1217]">
            {title} — {displayOrders.length} stop(s)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#1e1217] px-4 py-2 text-xs font-semibold text-[#faf8f5] hover:opacity-90 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print Sheet</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close run sheet"
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#d6c7b4] text-[#493840] hover:bg-[#efe6da] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#d8cbb9] pb-4">
            <div>
              <div className="font-display text-2xl font-semibold text-[#1e1217]">
                {BRAND_INFO.name}
              </div>
              <div className="text-xs text-[#493840]">{title} · Date: {getTodayIsoDate()}</div>
              <div className="text-xs text-[#69555e]">{BRAND_INFO.region}</div>
            </div>
            <div className="text-right text-xs space-y-1">
              <div>
                <span className="text-[#69555e]">Total Stops:</span>{' '}
                <strong className="tabular-nums">{displayOrders.length}</strong>
              </div>
              <div>
                <span className="text-[#69555e]">COD To Collect:</span>{' '}
                <strong className="tabular-nums text-sm">{formatINR(totalCod)}</strong>
              </div>
              <div>
                <span className="text-[#69555e]">Zones / PINs:</span>{' '}
                <strong className="tabular-nums">{groups.length}</strong>
              </div>
            </div>
          </div>

          {groups.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#69555e]">
              No active orders to include in this run sheet.
            </div>
          ) : (
            <div className="space-y-6">
              {groups.map((grp) => (
                <section key={grp.key} className="space-y-2 break-inside-avoid">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#f5efe6] px-3 py-2 text-xs font-semibold text-[#1e1217] border border-[#e3d6c3]">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {grp.city} — PIN {grp.pin}
                    </span>
                    <span className="tabular-nums">
                      {grp.orderCount} stop(s) · Value {formatINR(grp.totalValue)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[#d8cbb9] text-[#493840]">
                          <th className="py-2 pr-2">#</th>
                          <th className="py-2 pr-2">Order</th>
                          <th className="py-2 pr-2">Buyer &amp; Address</th>
                          <th className="py-2 pr-2">Items</th>
                          <th className="py-2 pr-2 text-right">COD</th>
                          <th className="py-2 pl-2 w-24">Sign / Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {grp.orders.map((order, idx) => (
                          <tr key={order.id} className="border-b border-[#ece3d7] align-top">
                            <td className="py-2.5 pr-2 tabular-nums text-[#69555e]">{idx + 1}</td>
                            <td className="py-2.5 pr-2 font-mono font-semibold whitespace-nowrap">
                              {order.id}
                              <div className="font-sans text-[10px] font-normal text-[#69555e]">
                                {order.status}
                              </div>
                            </td>
                            <td className="py-2.5 pr-2">
                              <div className="font-semibold text-[#1e1217]">
                                {order.delivery.recipient}
                              </div>
                              <div className="tabular-nums text-[#493840]">{order.delivery.phone}</div>
                              <div className="text-[#493840]">
                                {order.delivery.address}
                                {order.delivery.landmark ? ` (${order.delivery.landmark})` : ''}
                              </div>
                              {order.delivery.notes && (
                                <div className="italic text-[#69555e]">Note: {order.delivery.notes}</div>
                              )}
                            </td>
                            <td className="py-2.5 pr-2 text-[#2d1f25]">
                              {order.items.map((item) => (
                                <div key={`${item.productId}-${item.unitPrice}`}>
                                  {item.name} × {item.quantity}
                                </div>
                              ))}
                            </td>
                            <td className="py-2.5 pr-2 text-right tabular-nums whitespace-nowrap font-semibold">
                              {order.paymentStatus === 'Paid' ? (
                                <span className="text-emerald-700">PAID</span>
                              ) : (
                                formatINR(order.total)
                              )}
                            </td>
                            <td className="py-2.5 pl-2">
                              <div className="h-7 border-b border-dashed border-[#8a7a68]" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-6 border-t border-[#d8cbb9] pt-5 text-xs text-[#493840]">
            <div>Delivery Rider Signature: ___________________________</div>
            <div>Total Cash Handed Over: ₹ ______________</div>
          </div>
        </div>
      </div>
    </div>
  );
}
