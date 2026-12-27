import { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import { BRAND_INFO } from '../data/seedCatalog';
import type { Order } from '../types';
import { DELIVERY_PROMISE, formatINR } from '../utils/storeLogic';

interface InvoiceModalProps {
  order: Order | null;
  onClose: () => void;
}

export function InvoiceModal({ order, onClose }: InvoiceModalProps) {
  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, onClose]);

  if (!order) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Printable bill for order ${order.id}`}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm print:static print:bg-white print:p-0 print:block"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-md border border-[var(--line)] bg-white text-[#1f1419] shadow-2xl print:max-w-none print:max-h-none print:overflow-visible print:border-0 print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar (hidden when printing) */}
        <div className="flex items-center justify-between border-b border-[#e5d8c8] bg-[#faf8f5] px-6 py-3.5 print:hidden">
          <div className="text-xs font-semibold text-[#7a1c36]">
            Order Transcript &amp; Printable Bill
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#7a1c36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5f1429] cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bill"
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#d6c5b3] text-[#493840] hover:border-[#7a1c36] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Body */}
        <div className="p-8 space-y-6">
          <div className="flex flex-col gap-4 border-b border-[#1f1419]/15 pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="font-display text-3xl font-semibold text-[#7a1c36]">
                {BRAND_INFO.name}
              </div>
              <div className="text-xs text-[#493840]">Founded {BRAND_INFO.founded} · {BRAND_INFO.founder}</div>
              <div className="text-xs text-[#493840]">{BRAND_INFO.region}</div>
              <div className="text-xs text-[#493840]">{BRAND_INFO.email}</div>
            </div>
            <div className="text-xs sm:text-right space-y-1">
              <div className="text-sm font-bold uppercase tracking-wider text-[#1f1419]">
                Cash Bill / Receipt
              </div>
              <div className="tabular-nums font-semibold text-[#7a1c36]">{order.id}</div>
              <div className="tabular-nums text-[#493840]">
                {new Date(order.createdAt).toLocaleString('en-IN')}
              </div>
              <div className="font-medium text-[#067647]">{DELIVERY_PROMISE}</div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <div className="space-y-1">
              <div className="font-bold uppercase tracking-wider text-[#6c5b63]">Billed &amp; Delivered To</div>
              <div className="text-sm font-semibold text-[#1f1419]">{order.delivery.recipient || 'Customer'}</div>
              {order.delivery.phone && <div className="tabular-nums">{order.delivery.phone}</div>}
              {order.delivery.address && <div>{order.delivery.address}</div>}
              {(order.delivery.city || order.delivery.pin) && (
                <div>
                  {order.delivery.city}
                  {order.delivery.state ? `, ${order.delivery.state}` : ''} {order.delivery.pin}
                </div>
              )}
              {order.delivery.landmark && <div>Landmark: {order.delivery.landmark}</div>}
            </div>
            <div className="space-y-1 sm:text-right">
              <div className="font-bold uppercase tracking-wider text-[#6c5b63]">Order Status</div>
              <div className="text-sm font-semibold text-[#1f1419]">{order.status}</div>
              <div>
                Payment: <strong>Cash on Delivery</strong> ({order.paymentStatus})
              </div>
              <div>
                Pricing Tier: <strong>{order.priceType === 'USP' ? 'Dukan USP' : 'Retail MRP'}</strong>
              </div>
              {order.assignedTo && <div>Assigned Staff: {order.assignedTo}</div>}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-y border-[#1f1419]/20 bg-[#f6f1ea] text-[#493840]">
                  <th className="py-2.5 px-3 font-semibold">Item</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Rate</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1f1419]/10">
                {order.items.map((item) => (
                  <tr key={`${item.productId}-${item.unitPrice}`} className={item.isFreeGift ? 'bg-[#ecfdf3]' : ''}>
                    <td className={`py-2.5 px-3 ${item.isFreeGift ? 'text-[#067647] font-medium' : 'text-[#1f1419]'}`}>
                      {item.isFreeGift ? '★ ' : ''}
                      {item.name}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {item.isFreeGift ? 'FREE' : formatINR(item.unitPrice)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {item.unitLabel || item.quantity}
                    </td>
                    <td className={`py-2.5 px-3 text-right tabular-nums font-medium ${item.isFreeGift ? 'text-[#067647] font-bold' : ''}`}>
                      {item.isFreeGift ? 'FREE (₹0)' : formatINR(item.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <div className="w-full max-w-xs space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#493840]">Subtotal</span>
                <span className="tabular-nums">{formatINR(order.subtotal)}</span>
              </div>
              {(order.couponDiscount ?? 0) > 0 && (
                <div className="flex justify-between text-[#067647]">
                  <span>Coupon ({order.couponCode})</span>
                  <span className="tabular-nums">−{formatINR(order.couponDiscount || 0)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[#493840]">Shipping</span>
                <span className="text-[#067647] font-medium">Free (₹0)</span>
              </div>
              {(order.tip ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#493840]">Delivery tip</span>
                  <span className="tabular-nums">{formatINR(order.tip || 0)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#1f1419]/25 pt-2 text-base font-bold text-[#1f1419]">
                <span>Total Payable</span>
                <span className="tabular-nums text-[#7a1c36]">{formatINR(order.total)}</span>
              </div>
            </div>
          </div>

          <div className="border-t border-[#1f1419]/15 pt-4 text-center text-[11px] text-[#6c5b63]">
            Thank you for shopping with {BRAND_INFO.name}! · Cash on Delivery · {DELIVERY_PROMISE}
          </div>
        </div>
      </div>
    </div>
  );
}
