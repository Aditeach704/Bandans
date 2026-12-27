import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  Minus,
  Plus,
  Printer,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Coupon,
  DeliveryDetails,
  HydratedCartLine,
  LanguageCode,
  Order,
  Product,
  UserProfile,
} from '../types';
import {
  calculateTotals,
  clampTip,
  computeCouponDiscount,
  DELIVERY_PROMISE,
  formatDukandarQuantity,
  formatDukandarUnitShort,
  formatINR,
  formatProductPriceDisplay,
  getAllowedPrices,
  getDukandarPackConfig,
  isDukandarRole,
  MAX_QTY_PER_ITEM,
  MAX_TIP_AMOUNT,
  validateDeliveryDetails,
} from '../utils/storeLogic';
import { TRANSLATIONS } from '../utils/i18n';
import { placeOrder, signInWithGoogleAccount, updateMyProfile } from '../utils/api';
import { checkPinDelivery } from '../utils/operationsLogic';
import { ProductArtwork } from './ProductArtwork';

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.4 7.3 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.2 2.6 1.2 6.6l4 3.1c1-2.9 3.6-4.9 6.8-4.9z"
      />
    </svg>
  );
}

interface CartDrawerProps {
  open: boolean;
  initialStep?: 'bag' | 'checkout';
  lines: HydratedCartLine[];
  allProducts?: Product[];
  coupons?: Coupon[];
  currentUser?: UserProfile | null;
  lang: LanguageCode;
  onClose: () => void;
  onAddToCart?: (product: Product, quantity: number, unitPrice?: number) => void;
  onUpdateQty: (productId: string, quantity: number, unitPrice?: number) => void;
  onClearCart: () => void;
  onAuthenticated: (user: UserProfile) => void;
  onOrderPlaced: (order: Order, updatedUser?: UserProfile) => void;
  onOpenInvoice?: (order: Order) => void;
  onTrackOrder: (orderId: string) => void;
}

const EMPTY_DELIVERY: DeliveryDetails = {
  recipient: '',
  phone: '',
  address: '',
  city: '',
  state: 'West Bengal',
  pin: '',
  landmark: '',
  notes: '',
};

type DrawerStep = 'bag' | 'auth' | 'checkout' | 'confirmed';

function hasSavedExpressProfile(user?: UserProfile | null): boolean {
  if (!user) return false;
  const phoneDigits = (user.phone || '').replace(/\D/g, '');
  const addr = user.defaultAddress;
  return Boolean(
    phoneDigits.length >= 10 &&
      addr &&
      addr.address.trim().length >= 6 &&
      addr.city.trim().length >= 2 &&
      /^[0-9]{6}$/.test((addr.pin || '').trim())
  );
}

export function CartDrawer({
  open,
  initialStep = 'bag',
  lines,
  allProducts = [],
  coupons = [],
  currentUser,
  lang,
  onClose,
  onAddToCart,
  onUpdateQty,
  onClearCart,
  onAuthenticated,
  onOrderPlaced,
  onOpenInvoice,
  onTrackOrder,
}: CartDrawerProps) {
  const t = TRANSLATIONS[lang];
  const [step, setStep] = useState<DrawerStep>(initialStep);
  const [delivery, setDelivery] = useState<DeliveryDetails>(EMPTY_DELIVERY);
  const [editingAddress, setEditingAddress] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof DeliveryDetails, string>>>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [orderNotice, setOrderNotice] = useState('');

  // Inline checkout auth + one-time onboarding address state
  const [authMode, setAuthMode] = useState<'signup' | 'login' | 'dukan_signup' | 'dukan_login'>('signup');
  const [authName, setAuthName] = useState('');
  const [authShopName, setAuthShopName] = useState('');
  const [authShopAddress, setAuthShopAddress] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authStreet, setAuthStreet] = useState('');
  const [authCity, setAuthCity] = useState('');
  const [authState, setAuthState] = useState('West Bengal');
  const [authPin, setAuthPin] = useState('');
  const [authLandmark, setAuthLandmark] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Coupon / Festival promo code state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState('');

  // Optional delivery tip (₹0 to ₹50)
  const [tipAmount, setTipAmount] = useState<number>(0);

  const isExpressReady = hasSavedExpressProfile(currentUser);

  useEffect(() => {
    if (!open) return;
    if (lines.length > 0 && initialStep === 'checkout') {
      setStep(currentUser ? 'checkout' : 'auth');
    } else if (step === 'confirmed' && !confirmedOrder) {
      setStep('bag');
    } else if (step === 'auth' && currentUser) {
      setStep('checkout');
    } else if (initialStep === 'bag' && step !== 'confirmed') {
      setStep('bag');
    }
    // Only reset step when drawer opens or initialStep/auth changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialStep, currentUser]);

  useEffect(() => {
    if (!open || !currentUser) return;
    setDelivery((prev) => ({
      recipient: currentUser.name || prev.recipient || '',
      phone: currentUser.phone || prev.phone || '',
      address: prev.address || currentUser.defaultAddress?.address || '',
      city: prev.city || currentUser.defaultAddress?.city || '',
      state: prev.state || currentUser.defaultAddress?.state || 'West Bengal',
      pin: prev.pin || currentUser.defaultAddress?.pin || '',
      landmark: prev.landmark || currentUser.defaultAddress?.landmark || '',
      notes: prev.notes,
    }));
    if (hasSavedExpressProfile(currentUser)) {
      setEditingAddress(false);
    }
  }, [open, currentUser]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (open && step === 'confirmed' && !confirmedOrder) setStep('bag');
  }, [open, step, confirmedOrder]);

  const bagSuggestions = useMemo(() => {
    if (!allProducts.length || !lines.length) return [];
    const inBag = new Set(lines.map((l) => l.product.id));
    return allProducts.filter((p) => !inBag.has(p.id) && p.stock > 0).slice(0, 3);
  }, [allProducts, lines]);

  if (!open) return null;

  const isDukandar = isDukandarRole(currentUser?.role);
  const rawSubtotal = lines.reduce((sum, l) => sum + Math.max(0, l.lineTotal), 0);
  const activeCoupons = coupons.filter((c) => c.active);
  const couponDiscount = appliedCoupon ? computeCouponDiscount(appliedCoupon, rawSubtotal) : 0;
  const totals = calculateTotals(lines, tipAmount, couponDiscount);

  const handleClose = () => {
    if (step === 'confirmed') {
      setStep('bag');
      setConfirmedOrder(null);
      setOrderNotice('');
    }
    onClose();
  };

  const handleApplyCoupon = () => {
    setCouponError('');
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError('Enter a promo code.');
      return;
    }
    const found = activeCoupons.find((c) => c.code === code);
    if (!found) {
      setCouponError('Invalid or inactive promo code.');
      return;
    }
    const disc = computeCouponDiscount(found, rawSubtotal);
    if (disc <= 0) {
      setCouponError(`Minimum order ${formatINR(found.minOrder)} required for ${found.code}.`);
      return;
    }
    setAppliedCoupon(found);
    setCouponInput(found.code);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const useSaved = isExpressReady && !editingAddress && currentUser?.defaultAddress;
    const lockedDelivery: DeliveryDetails = {
      recipient: currentUser?.name || delivery.recipient,
      phone: currentUser?.phone || delivery.phone,
      address: useSaved ? currentUser!.defaultAddress!.address : delivery.address,
      city: useSaved ? currentUser!.defaultAddress!.city : delivery.city,
      state: useSaved ? currentUser!.defaultAddress!.state || 'West Bengal' : delivery.state,
      pin: useSaved ? currentUser!.defaultAddress!.pin : delivery.pin,
      landmark: useSaved ? currentUser!.defaultAddress!.landmark || '' : delivery.landmark,
      notes: delivery.notes,
    };
    const check = validateDeliveryDetails(lockedDelivery);
    if (!check.valid) {
      setEditingAddress(true);
      setFieldErrors(check.errors);
      setSubmitError('Please review the highlighted delivery address fields.');
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const result = await placeOrder({
        items: lines
          .filter((l) => !l.isFreeGift)
          .map((l) => ({
            productId: l.product.id,
            unitPrice: l.variantPrice ?? l.baseUnitPrice,
            quantity: l.quantity,
          })),
        delivery: lockedDelivery,
        paymentMethod: 'cod',
        tip: clampTip(tipAmount),
        couponCode: appliedCoupon && couponDiscount > 0 ? appliedCoupon.code : undefined,
        saveProfileAddress: true,
      });
      setConfirmedOrder(result.order);
      setOrderNotice(result.notice);
      onOrderPlaced(result.order, result.updatedUser);
      onClearCart();
      setTipAmount(0);
      setAppliedCoupon(null);
      setCouponInput('');
      setCouponError('');
      setEditingAddress(false);
      setDelivery({
        ...EMPTY_DELIVERY,
        recipient: (result.updatedUser || currentUser)?.name || '',
        phone: (result.updatedUser || currentUser)?.phone || '',
        address: (result.updatedUser || currentUser)?.defaultAddress?.address || '',
        city: (result.updatedUser || currentUser)?.defaultAddress?.city || '',
        state: (result.updatedUser || currentUser)?.defaultAddress?.state || 'West Bengal',
        pin: (result.updatedUser || currentUser)?.defaultAddress?.pin || '',
        landmark: (result.updatedUser || currentUser)?.defaultAddress?.landmark || '',
      });
      setStep('confirmed');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not place order.');
    } finally {
      setSubmitting(false);
    }
  };

  const updateField = (key: keyof DeliveryDetails, value: string) => {
    setDelivery((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const handleInlineAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const needsOnboarding = authMode === 'signup' || authMode === 'dukan_signup';
    if (needsOnboarding) {
      if (authPhone.replace(/\D/g, '').length < 10) {
        setAuthError('Enter a valid 10-digit mobile number.');
        return;
      }
      if (authMode === 'dukan_signup') {
        if (authName.trim().length < 2) {
          setAuthError('Enter the shop owner name.');
          return;
        }
        if (authShopName.trim().length < 2) {
          setAuthError('Enter your Dukan / Shop name.');
          return;
        }
      }
      if (authStreet.trim().length < 6) {
        setAuthError('Enter your complete delivery street address.');
        return;
      }
      if (authCity.trim().length < 2) {
        setAuthError('Enter your city or town.');
        return;
      }
      if (!/^[0-9]{6}$/.test(authPin.trim())) {
        setAuthError('Enter a valid 6-digit PIN code.');
        return;
      }
    }
    setAuthBusy(true);
    try {
      const modeMap = {
        signup: 'customer_signup',
        login: 'customer_login',
        dukan_signup: 'dukan_signup',
        dukan_login: 'dukan_login',
      } as const;
      const res = await signInWithGoogleAccount({
        mode: modeMap[authMode],
        name: authName.trim() || undefined,
        phone: authPhone.trim() || undefined,
        shopName: authShopName.trim() || undefined,
        shopAddress: authShopAddress.trim() || undefined,
      });
      let finalUser = res.user;
      if (needsOnboarding && authStreet.trim().length >= 6 && /^[0-9]{6}$/.test(authPin.trim())) {
        try {
          finalUser = await updateMyProfile({
            name: res.user.name,
            phone: authPhone.trim() || res.user.phone,
            defaultAddress: {
              address: authStreet.trim(),
              city: authCity.trim(),
              state: authState.trim() || 'West Bengal',
              pin: authPin.trim(),
              landmark: authLandmark.trim(),
            },
          });
        } catch {
          // Proceed to checkout where address is pre-filled for fallback save.
        }
        setDelivery({
          recipient: finalUser.name,
          phone: authPhone.trim() || finalUser.phone,
          address: authStreet.trim(),
          city: authCity.trim(),
          state: authState.trim() || 'West Bengal',
          pin: authPin.trim(),
          landmark: authLandmark.trim(),
          notes: '',
        });
      }
      onAuthenticated(finalUser);
      setEditingAddress(false);
      setStep('checkout');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not sign in with Google.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleProceedClick = () => {
    if (currentUser) {
      setStep('checkout');
    } else {
      setAuthError('');
      setStep('auth');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shopping bag and checkout"
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm animate-fade-in"
      onClick={handleClose}
    >
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-[var(--line)] bg-[var(--bg-surface)] shadow-2xl animate-slide-right"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--line)] px-6 py-4">
          <div className="flex items-center gap-3">
            {(step === 'checkout' || step === 'auth') && (
              <button
                type="button"
                aria-label="Back to bag"
                onClick={() => setStep('bag')}
                className="text-[var(--accent)] cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
              {step === 'bag' && t.cart.yourBag}
              {step === 'auth' &&
                (authMode === 'signup'
                  ? 'Sign up to checkout'
                  : authMode === 'login'
                  ? 'Login to checkout'
                  : authMode === 'dukan_signup'
                  ? 'Dukan Registration'
                  : 'Dukan Login')}
              {step === 'checkout' && t.cart.checkout}
              {step === 'confirmed' && t.cart.confirmed}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close shopping bag"
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--line-strong)] text-[var(--accent)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {step === 'confirmed' && confirmedOrder ? (
            <div className="space-y-5 py-2">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-6 w-6 text-[var(--success)] shrink-0 mt-0.5" />
                <div>
                  <div className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                    Order Confirmed, {confirmedOrder.delivery.recipient}
                  </div>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">{orderNotice}</p>
                </div>
              </div>

              {/* Order Transcript */}
              <div className="surface-subtle rounded-md border border-[var(--line)] p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                  <span className="font-bold uppercase tracking-wider text-[var(--accent-gold)]">
                    Order Transcript
                  </span>
                  <span className="tabular-nums font-bold text-[var(--accent)]">
                    {confirmedOrder.id}
                  </span>
                </div>

                <div className="inline-flex items-center gap-1.5 text-[var(--success)] font-semibold">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{DELIVERY_PROMISE}</span>
                </div>

                <div className="divide-y divide-[var(--line)]">
                  {confirmedOrder.items.map((item) => (
                    <div key={`${item.productId}-${item.unitPrice}`} className="flex justify-between gap-2 py-1.5">
                      <span className={item.isFreeGift ? 'text-[var(--success)] font-medium' : 'text-[var(--ink-primary)]'}>
                        {item.name} × {item.unitLabel || item.quantity}
                      </span>
                      <span className={`tabular-nums font-medium shrink-0 ${item.isFreeGift ? 'text-[var(--success)] font-bold' : 'text-[var(--ink-primary)]'}`}>
                        {item.isFreeGift ? 'FREE (₹0)' : formatINR(item.lineTotal)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-[var(--line)] pt-2.5 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-muted)]">Payment</span>
                    <span className="text-[var(--ink-primary)] font-medium">Cash on Delivery</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-muted)]">Subtotal</span>
                    <span className="tabular-nums text-[var(--ink-primary)]">
                      {formatINR(confirmedOrder.subtotal)}
                    </span>
                  </div>
                  {(confirmedOrder.couponDiscount ?? 0) > 0 && (
                    <div className="flex justify-between text-[var(--success)]">
                      <span>Coupon ({confirmedOrder.couponCode})</span>
                      <span className="tabular-nums">−{formatINR(confirmedOrder.couponDiscount || 0)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-muted)]">Shipping</span>
                    <span className="text-[var(--success)] font-medium">Free (₹0)</span>
                  </div>
                  {(confirmedOrder.tip ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">Delivery tip</span>
                      <span className="tabular-nums text-[var(--ink-primary)] font-medium">
                        {formatINR(confirmedOrder.tip || 0)}
                      </span>
                    </div>
                  )}
                  <div className="border-t border-[var(--line)] pt-2 flex justify-between text-sm font-bold text-[var(--ink-primary)]">
                    <span>{t.cart.total}</span>
                    <span className="tabular-nums text-[var(--accent)]">{formatINR(confirmedOrder.total)}</span>
                  </div>
                </div>

                <div className="border-t border-[var(--line)] pt-2 text-[var(--ink-muted)]">
                  Deliver to: <span className="text-[var(--ink-primary)]">{confirmedOrder.delivery.address}, {confirmedOrder.delivery.city} {confirmedOrder.delivery.pin}</span>
                </div>
              </div>

              <div className="space-y-2.5">
                {onOpenInvoice && (
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(confirmedOrder)}
                    className="gold-button w-full inline-flex items-center justify-center gap-2 rounded-sm py-3 text-xs font-semibold cursor-pointer"
                  >
                    <Printer className="h-4 w-4" aria-hidden="true" />
                    <span>Print / Save Bill (PDF)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const id = confirmedOrder.id;
                    handleClose();
                    onTrackOrder(id);
                  }}
                  className="outline-button w-full rounded-sm py-2.5 text-xs font-semibold cursor-pointer"
                >
                  {t.nav.track}
                </button>
              </div>
            </div>
          ) : step === 'bag' ? (
            lines.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center space-y-4 py-12">
                <p className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                  {t.cart.emptyTitle}
                </p>
                <p className="max-w-xs text-sm text-[var(--ink-muted)]">{t.cart.emptySub}</p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="outline-button rounded-sm px-5 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  {t.cart.browse}
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--success)]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{DELIVERY_PROMISE} · Free shipping (₹0)</span>
                  </span>
                  {isDukandar && (
                    <span className="font-semibold text-[var(--accent-gold)]">
                      Dukan USP Active
                    </span>
                  )}
                </div>

                <div className="divide-y divide-[var(--line)]">
                  {lines.map(
                    ({
                      lineKey,
                      product,
                      variantPrice,
                      baseUnitPrice,
                      unitPrice,
                      quantity,
                      lineTotal,
                      unitLabel,
                      isFreeGift,
                      giftNote,
                    }) => {
                      const keyPrice = variantPrice ?? baseUnitPrice;
                      const dukanCfg = isDukandar ? getDukandarPackConfig(product) : null;
                      const stepQty = dukanCfg ? dukanCfg.stepQty : 1;
                      const minQty = dukanCfg ? dukanCfg.minQty : 1;
                      const snapQty = (val: number) => {
                        const raw = Number(val);
                        const clean = Number.isFinite(raw) ? raw : minQty;
                        const snapped =
                          dukanCfg && dukanCfg.allowHalf
                            ? Math.round(clean * 2) / 2
                            : Math.floor(clean);
                        return Math.min(MAX_QTY_PER_ITEM, Math.max(minQty, snapped));
                      };

                      if (isFreeGift) {
                        return (
                          <div
                            key={lineKey}
                            className="flex gap-3.5 py-3 px-2 my-1 rounded-sm border border-[var(--success-line)] bg-[var(--success-bg)]"
                          >
                            <div className="h-14 w-16 shrink-0 overflow-hidden rounded-sm border border-[var(--success-line)]">
                              <ProductArtwork product={product} className="h-full w-full" compact />
                            </div>
                            <div className="flex flex-1 flex-col min-w-0 justify-center">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="inline-block rounded-sm bg-[var(--success)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                                      FREE
                                    </span>
                                    <h3 className="text-sm font-semibold text-[var(--success)] truncate">
                                      {product.name}
                                    </h3>
                                  </div>
                                  <p className="mt-0.5 text-[11px] font-medium text-[var(--success)]">
                                    {unitLabel}
                                    {giftNote ? ` · ${giftNote}` : ''}
                                  </p>
                                </div>
                                <span className="tabular-nums text-sm font-bold text-[var(--success)] shrink-0">
                                  ₹0
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={lineKey} className="flex gap-3.5 py-4 first:pt-0">
                          <div className="h-16 w-20 shrink-0 overflow-hidden rounded-sm border border-[var(--line)]">
                            <ProductArtwork product={product} className="h-full w-full" compact />
                          </div>
                          <div className="flex flex-1 flex-col min-w-0">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h3 className="font-display text-lg font-semibold text-[var(--ink-primary)] truncate">
                                  {product.name}
                                </h3>
                                <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                                  {formatINR(unitPrice)} /{' '}
                                  {isDukandar ? formatDukandarUnitShort(product) : 'pc'}
                                  {isDukandar && (
                                    <>
                                      {' · '}
                                      <span className="line-through">{formatINR(baseUnitPrice)}</span>
                                      <span className="ml-1 font-semibold text-[var(--accent-gold)]">
                                        USP
                                      </span>
                                    </>
                                  )}
                                </p>
                                {isDukandar && (
                                  <p className="text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums mt-0.5">
                                    {unitLabel || formatDukandarQuantity(quantity, product)}
                                  </p>
                                )}
                                {isDukandar && giftNote && (
                                  <p className="text-[11px] font-semibold text-[var(--success)] mt-0.5">
                                    {giftNote}
                                  </p>
                                )}
                              </div>
                              <span className="tabular-nums text-sm font-bold text-[var(--accent)] shrink-0">
                                {formatINR(lineTotal)}
                              </span>
                            </div>
                            <div className="mt-2.5 flex items-center justify-between">
                              <div className="inline-flex items-center rounded-sm border border-[var(--line-strong)]">
                                <button
                                  type="button"
                                  aria-label="Decrease quantity"
                                  onClick={() => {
                                    const next = Math.round((quantity - stepQty) * 2) / 2;
                                    onUpdateQty(product.id, next < minQty ? 0 : next, keyPrice);
                                  }}
                                  className="px-2 py-1 text-[var(--accent)] cursor-pointer"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <input
                                  type="number"
                                  min={minQty}
                                  step={stepQty}
                                  max={MAX_QTY_PER_ITEM}
                                  value={quantity}
                                  onChange={(e) =>
                                    onUpdateQty(
                                      product.id,
                                      snapQty(Number(e.target.value)),
                                      keyPrice
                                    )
                                  }
                                  aria-label="Item quantity"
                                  className="w-12 bg-transparent text-center text-xs tabular-nums text-[var(--ink-primary)] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  aria-label="Increase quantity"
                                  onClick={() =>
                                    onUpdateQty(
                                      product.id,
                                      Math.min(
                                        MAX_QTY_PER_ITEM,
                                        Math.round((quantity + stepQty) * 2) / 2
                                      ),
                                      keyPrice
                                    )
                                  }
                                  className="px-2 py-1 text-[var(--accent)] cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => onUpdateQty(product.id, 0, keyPrice)}
                                className="text-xs text-[var(--ink-muted)] hover:text-[var(--danger)] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>

                {/* Compact Related Items Suggestions */}
                {bagSuggestions.length > 0 && onAddToCart && (
                  <div className="border-t border-[var(--line)] pt-4 space-y-2.5">
                    <div className="text-xs font-semibold text-[var(--accent-gold)]">
                      You might also like
                    </div>
                    <div className="space-y-2">
                      {bagSuggestions.map((item) => {
                        const basePrice = getAllowedPrices(item)[0];
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] p-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="h-10 w-12 shrink-0 overflow-hidden rounded-sm">
                                <ProductArtwork product={item} className="h-full w-full" compact />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-[var(--ink-primary)] truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] tabular-nums text-[var(--accent-gold)]">
                                  {formatProductPriceDisplay(item, currentUser?.role)}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onAddToCart(item, 1, basePrice)}
                              className="outline-button shrink-0 rounded-sm px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                            >
                              + Add
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          ) : step === 'auth' ? (
            <form id="bag-auth-form" onSubmit={handleInlineAuthSubmit} className="space-y-4">
              <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                Customers sign up or log in normally. Shopkeepers (Dukandar) choose{' '}
                <strong className="text-[var(--ink-primary)]">Dukan Registration</strong> or{' '}
                <strong className="text-[var(--ink-primary)]">Dukan Login</strong> to get USP pricing.
              </p>

              <div className="grid grid-cols-2 gap-1.5 rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthError('');
                  }}
                  className={`rounded-[2px] py-2 font-semibold cursor-pointer transition-colors ${
                    authMode === 'signup'
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Customer Sign Up
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                  }}
                  className={`rounded-[2px] py-2 font-semibold cursor-pointer transition-colors ${
                    authMode === 'login'
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Customer Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('dukan_signup');
                    setAuthError('');
                  }}
                  className={`rounded-[2px] py-2 font-semibold cursor-pointer transition-colors ${
                    authMode === 'dukan_signup'
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Dukan Registration
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('dukan_login');
                    setAuthError('');
                  }}
                  className={`rounded-[2px] py-2 font-semibold cursor-pointer transition-colors ${
                    authMode === 'dukan_login'
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Dukan Login
                </button>
              </div>

              {authError && (
                <div className="rounded-sm border border-[var(--danger-line)] bg-[var(--danger-bg)] px-4 py-3 text-xs text-[var(--danger)]">
                  {authError}
                </div>
              )}

              {(authMode === 'signup' || authMode === 'dukan_signup') && (
                <div className="space-y-3">
                  <div className="rounded-sm border border-[var(--accent-gold)]/30 bg-[var(--accent-gold-bg)] px-3 py-2 text-[11px] text-[var(--accent-gold)]">
                    Enter your phone &amp; delivery address once — next time you can order with 1 click on Cash on Delivery!
                  </div>

                  {authMode === 'dukan_signup' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="bag-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                          Owner name *
                        </label>
                        <input
                          id="bag-name"
                          type="text"
                          required
                          value={authName}
                          onChange={(e) => setAuthName(e.target.value)}
                          placeholder="Owner full name"
                          className="field-input rounded-sm px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="bag-shop-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                          Dukan / Shop name *
                        </label>
                        <input
                          id="bag-shop-name"
                          type="text"
                          required
                          value={authShopName}
                          onChange={(e) => setAuthShopName(e.target.value)}
                          placeholder="e.g. Maa Kali Bhandar"
                          className="field-input rounded-sm px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="bag-phone" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                      10-digit mobile number *
                    </label>
                    <input
                      id="bag-phone"
                      type="tel"
                      required
                      value={authPhone}
                      onChange={(e) => setAuthPhone(e.target.value)}
                      placeholder="10-digit mobile"
                      className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label htmlFor="bag-street" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                      Full street address *
                    </label>
                    <textarea
                      id="bag-street"
                      rows={2}
                      required
                      value={authStreet}
                      onChange={(e) => setAuthStreet(e.target.value)}
                      placeholder="House / Lane / Area"
                      className="field-input rounded-sm px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="bag-city" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        City / Town *
                      </label>
                      <input
                        id="bag-city"
                        type="text"
                        required
                        value={authCity}
                        onChange={(e) => setAuthCity(e.target.value)}
                        placeholder="e.g. Bhadreswar"
                        className="field-input rounded-sm px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="bag-pin" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        6-digit PIN *
                      </label>
                      <input
                        id="bag-pin"
                        type="text"
                        required
                        maxLength={6}
                        inputMode="numeric"
                        value={authPin}
                        onChange={(e) => setAuthPin(e.target.value.replace(/\D/g, ''))}
                        placeholder="712124"
                        className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="bag-state" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        State *
                      </label>
                      <input
                        id="bag-state"
                        type="text"
                        required
                        value={authState}
                        onChange={(e) => setAuthState(e.target.value)}
                        className="field-input rounded-sm px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="bag-landmark" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        Landmark
                      </label>
                      <input
                        id="bag-landmark"
                        type="text"
                        value={authLandmark}
                        onChange={(e) => setAuthLandmark(e.target.value)}
                        placeholder="Optional"
                        className="field-input rounded-sm px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  {authMode === 'dukan_signup' && (
                    <div>
                      <label htmlFor="bag-shop-addr" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        Shop landmark / market (optional)
                      </label>
                      <input
                        id="bag-shop-addr"
                        type="text"
                        value={authShopAddress}
                        onChange={(e) => setAuthShopAddress(e.target.value)}
                        placeholder="Market / Area"
                        className="field-input rounded-sm px-3 py-2 text-sm"
                      />
                    </div>
                  )}
                </div>
              )}

              {(authMode === 'login' || authMode === 'dukan_login') && (
                <div className="surface-subtle rounded-sm border border-[var(--line)] p-4 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {authMode === 'dukan_login'
                    ? 'Sign in with the Google account linked to your Dukan Registration to unlock USP prices and express checkout.'
                    : 'Sign in with Google to use your saved delivery address for one-click Cash on Delivery checkout.'}
                </div>
              )}
            </form>
          ) : (
            <form id="checkout-form" onSubmit={handleSubmitOrder} className="space-y-4">
              {submitError && (
                <div className="rounded-sm border border-[var(--danger-line)] bg-[var(--danger-bg)] px-4 py-3 text-xs text-[var(--danger)]">
                  {submitError}
                </div>
              )}

              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--success)]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{DELIVERY_PROMISE} · Free shipping (₹0)</span>
              </div>

              {isDukandar && lines.length > 0 && (
                <div className="surface-subtle rounded-md border border-[var(--accent-gold)]/40 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-1.5">
                    <span className="font-bold uppercase tracking-wider text-[var(--accent-gold)]">
                      Dukan USP Order Summary
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)]">Dozen / Pack rates</span>
                  </div>
                  <div className="space-y-1.5">
                    {lines.map((l) => (
                      <div key={l.lineKey} className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className={l.isFreeGift ? 'font-semibold text-[var(--success)]' : 'font-medium text-[var(--ink-primary)]'}>
                            {l.isFreeGift ? 'FREE: ' : ''}
                            {l.product.name}
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                            {l.unitLabel || formatDukandarQuantity(l.quantity, l.product)}
                            {!l.isFreeGift ? ` · ${formatINR(l.unitPrice)} / ${formatDukandarUnitShort(l.product)}` : ''}
                          </div>
                        </div>
                        <span className={`tabular-nums font-semibold shrink-0 ${l.isFreeGift ? 'text-[var(--success)]' : 'text-[var(--ink-primary)]'}`}>
                          {l.isFreeGift ? 'FREE' : formatINR(l.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Express Checkout Saved Address Card vs Editable Form */}
              {isExpressReady && !editingAddress && currentUser?.defaultAddress ? (
                <div className="surface-subtle rounded-md border border-[var(--accent-gold)]/35 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-gold)]">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Express Checkout — Saved Address</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingAddress(true)}
                      className="text-[var(--accent)] underline underline-offset-4 cursor-pointer"
                    >
                      Change address
                    </button>
                  </div>
                  <div className="text-sm font-semibold text-[var(--ink-primary)]">
                    {currentUser.name}
                  </div>
                  <div className="tabular-nums text-[var(--ink-secondary)]">{currentUser.phone}</div>
                  <div className="text-[var(--ink-secondary)] leading-relaxed">
                    {currentUser.defaultAddress.address}, {currentUser.defaultAddress.city},{' '}
                    {currentUser.defaultAddress.state} {currentUser.defaultAddress.pin}
                    {currentUser.defaultAddress.landmark
                      ? ` (${currentUser.defaultAddress.landmark})`
                      : ''}
                  </div>
                  {(() => {
                    const check = checkPinDelivery(currentUser.defaultAddress.pin || '');
                    return (
                      <div className={`text-[11px] font-medium ${check.serviceable ? 'text-[var(--success)]' : 'text-[var(--accent-gold)]'}`}>
                        {check.etaLabel}: {check.message}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <>
                  <div className="surface-subtle rounded-md border border-[var(--line)] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold)]">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Account details</span>
                      </span>
                      {isExpressReady && (
                        <button
                          type="button"
                          onClick={() => setEditingAddress(false)}
                          className="text-xs text-[var(--accent)] underline underline-offset-4 cursor-pointer"
                        >
                          Use saved address
                        </button>
                      )}
                    </div>
                    <div className="grid gap-1 text-xs">
                      <div className="flex justify-between gap-3">
                        <span className="text-[var(--ink-muted)]">Name</span>
                        <span className="font-medium text-[var(--ink-primary)]">
                          {currentUser?.name || delivery.recipient}
                        </span>
                      </div>
                      {currentUser?.phone && (
                        <div className="flex justify-between gap-3">
                          <span className="text-[var(--ink-muted)]">Phone</span>
                          <span className="font-medium tabular-nums text-[var(--ink-primary)]">
                            {currentUser.phone}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  {!currentUser?.phone && (
                    <div>
                      <label htmlFor="checkout-phone" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        Delivery phone number *
                      </label>
                      <input
                        id="checkout-phone"
                        type="tel"
                        required
                        value={delivery.phone}
                        onChange={(e) => updateField('phone', e.target.value)}
                        placeholder="10-digit mobile number"
                        className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                      />
                      {fieldErrors.phone && (
                        <p className="mt-1 text-xs text-[var(--danger)]">{fieldErrors.phone}</p>
                      )}
                    </div>
                  )}
                  <div>
                    <label htmlFor="address" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                      Full street address *
                    </label>
                    <textarea
                      id="address"
                      rows={2}
                      value={delivery.address}
                      onChange={(e) => updateField('address', e.target.value)}
                      className="field-input rounded-sm px-3 py-2 text-sm"
                    />
                    {fieldErrors.address && <p className="mt-1 text-xs text-[var(--danger)]">{fieldErrors.address}</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="city" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        City *
                      </label>
                      <input
                        id="city"
                        type="text"
                        value={delivery.city}
                        onChange={(e) => updateField('city', e.target.value)}
                        className="field-input rounded-sm px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="pin" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        6-digit PIN *
                      </label>
                      <input
                        id="pin"
                        type="text"
                        maxLength={6}
                        inputMode="numeric"
                        value={delivery.pin}
                        onChange={(e) => updateField('pin', e.target.value.replace(/\D/g, ''))}
                        className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                  </div>
                  {delivery.pin.length === 6 && (() => {
                    const check = checkPinDelivery(delivery.pin);
                    return (
                      <p className={`text-[11px] font-medium ${check.serviceable ? 'text-[var(--success)]' : 'text-[var(--accent-gold)]'}`}>
                        {check.etaLabel}: {check.message}
                      </p>
                    );
                  })()}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="state" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        State *
                      </label>
                      <input
                        id="state"
                        type="text"
                        value={delivery.state}
                        onChange={(e) => updateField('state', e.target.value)}
                        className="field-input rounded-sm px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="landmark" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        Landmark
                      </label>
                      <input
                        id="landmark"
                        type="text"
                        value={delivery.landmark}
                        onChange={(e) => updateField('landmark', e.target.value)}
                        className="field-input rounded-sm px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Coupon / Festival Promo Code */}
              <div className="space-y-2 pt-1">
                <label htmlFor="coupon-input" className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                  <Tag className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
                  <span>Festival / Promo Coupon</span>
                </label>
                {appliedCoupon && couponDiscount > 0 ? (
                  <div className="flex items-center justify-between gap-2 rounded-sm border border-[var(--success)]/40 bg-[var(--bg-subtle)] px-3 py-2 text-xs">
                    <span className="text-[var(--success)] font-semibold">
                      {appliedCoupon.code} applied (−{formatINR(couponDiscount)})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon(null);
                        setCouponInput('');
                        setCouponError('');
                      }}
                      className="text-[var(--ink-muted)] hover:text-[var(--danger)] underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      id="coupon-input"
                      type="text"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        setCouponError('');
                      }}
                      placeholder="e.g. PUJA10"
                      className="field-input flex-1 rounded-sm px-3 py-2 text-xs uppercase tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="outline-button rounded-sm px-4 py-2 text-xs font-semibold cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                )}
                {couponError && <p className="text-xs text-[var(--danger)]">{couponError}</p>}
                {activeCoupons.length > 0 && !appliedCoupon && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeCoupons.slice(0, 3).map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => {
                          setCouponInput(c.code);
                          const disc = computeCouponDiscount(c, rawSubtotal);
                          if (disc > 0) {
                            setAppliedCoupon(c);
                            setCouponError('');
                          } else {
                            setCouponError(`Min order ${formatINR(c.minOrder)} for ${c.code}.`);
                          }
                        }}
                        className="rounded-sm border border-[var(--line)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent-gold)] hover:border-[var(--accent-gold)] cursor-pointer"
                      >
                        {c.code}: {c.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional Delivery Tip (up to ₹50) */}
              <fieldset className="pt-1 space-y-2">
                <legend className="text-xs font-medium text-[var(--ink-secondary)]">
                  Optional delivery tip (your choice, max ₹{MAX_TIP_AMOUNT})
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {[0, 10, 20, 30, 50].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTipAmount(amt)}
                      aria-pressed={tipAmount === amt}
                      className={`px-3 py-1.5 rounded-sm text-xs tabular-nums font-medium cursor-pointer transition-colors ${
                        tipAmount === amt
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'border border-[var(--line-strong)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {amt === 0 ? 'No tip' : `₹${amt}`}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={MAX_TIP_AMOUNT}
                    value={tipAmount}
                    onChange={(e) => setTipAmount(clampTip(e.target.value))}
                    aria-label="Custom tip amount in rupees"
                    placeholder="0–50"
                    className="field-input w-20 rounded-sm px-2.5 py-1 text-xs tabular-nums"
                  />
                </div>
              </fieldset>

              <fieldset className="pt-1 space-y-2">
                <legend className="text-xs font-medium text-[var(--ink-secondary)] mb-1">
                  Payment method (Cash on Delivery only)
                </legend>
                <label className="flex items-start gap-3 rounded-sm border border-[var(--accent)] bg-[var(--accent-gold-bg)] p-3 cursor-pointer">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked
                    readOnly
                    className="mt-1 accent-[var(--accent)]"
                  />
                  <div>
                    <div className="text-sm font-semibold text-[var(--ink-primary)]">{t.cart.cod}</div>
                    <div className="text-xs text-[var(--ink-secondary)]">{t.cart.codSub}</div>
                  </div>
                </label>
                <label
                  aria-disabled="true"
                  className="flex items-start gap-3 rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] p-3 opacity-60 cursor-not-allowed"
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={false}
                    disabled
                    readOnly
                    className="mt-1"
                  />
                  <div>
                    <div className="text-sm font-medium text-[var(--ink-muted)] line-through">
                      {t.cart.online}
                    </div>
                    <div className="text-xs text-[var(--danger)]">{t.cart.onlineSub}</div>
                  </div>
                </label>
              </fieldset>
            </form>
          )}
        </div>

        {/* Sticky Footer */}
        {step !== 'confirmed' && lines.length > 0 && (
          <div className="border-t border-[var(--line)] bg-[var(--bg-subtle)] px-6 py-4 space-y-3">
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-[var(--ink-secondary)]">
                <span>{t.cart.subtotal}</span>
                <span className="tabular-nums">{formatINR(totals.subtotal)}</span>
              </div>
              {totals.couponDiscount > 0 && appliedCoupon && (
                <div className="flex justify-between text-[var(--success)] font-medium">
                  <span>Coupon ({appliedCoupon.code})</span>
                  <span className="tabular-nums">−{formatINR(totals.couponDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[var(--ink-secondary)]">
                <span>{t.cart.shipping}</span>
                <span className="tabular-nums font-medium text-[var(--success)]">
                  {t.cart.free} (₹0)
                </span>
              </div>
              {totals.tip > 0 && (
                <div className="flex justify-between text-[var(--ink-secondary)]">
                  <span>Delivery tip</span>
                  <span className="tabular-nums">{formatINR(totals.tip)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-[var(--line)] font-bold text-[var(--ink-primary)]">
                <span>{t.cart.total}</span>
                <span className="tabular-nums text-[var(--accent)]">{formatINR(totals.total)}</span>
              </div>
            </div>

            {step === 'bag' ? (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={onClearCart}
                  className="outline-button rounded-sm px-4 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  {t.cart.clear}
                </button>
                <button
                  type="button"
                  onClick={handleProceedClick}
                  className="gold-button flex-1 rounded-sm py-2.5 text-xs font-semibold cursor-pointer"
                >
                  {t.cart.proceed}
                </button>
              </div>
            ) : step === 'auth' ? (
              <button
                type="submit"
                form="bag-auth-form"
                disabled={authBusy}
                className="gold-button w-full inline-flex items-center justify-center gap-2 rounded-sm py-3 text-xs font-semibold cursor-pointer"
              >
                <GoogleGlyph />
                <span>
                  {authBusy
                    ? 'Opening Google sign-in…'
                    : authMode === 'signup'
                    ? 'Continue with Google'
                    : authMode === 'dukan_signup'
                    ? 'Register Dukan with Google'
                    : authMode === 'dukan_login'
                    ? 'Dukan Login with Google'
                    : 'Login with Google'}
                </span>
              </button>
            ) : (
              <button
                type="submit"
                form="checkout-form"
                disabled={submitting}
                className="gold-button w-full rounded-sm py-3 text-xs font-semibold cursor-pointer"
              >
                {submitting
                  ? 'Placing order…'
                  : `Place Order (Cash on Delivery) · ${formatINR(totals.total)}`}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
