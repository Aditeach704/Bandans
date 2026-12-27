import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, Minus, Plus, Trash2, X } from 'lucide-react';
import type {
  DeliveryDetails,
  HydratedCartLine,
  LanguageCode,
  Order,
  UserProfile,
} from '../types';
import {
  calculateTotals,
  clampTip,
  formatINR,
  isDukandarRole,
  MAX_QTY_PER_ITEM,
  MAX_TIP_AMOUNT,
  validateDeliveryDetails,
} from '../utils/storeLogic';
import { TRANSLATIONS } from '../utils/i18n';
import { placeOrder, signInWithGoogleAccount } from '../utils/api';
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
  currentUser?: UserProfile | null;
  lang: LanguageCode;
  onClose: () => void;
  onUpdateQty: (productId: string, quantity: number, unitPrice?: number) => void;
  onClearCart: () => void;
  onAuthenticated: (user: UserProfile) => void;
  onOrderPlaced: (order: Order) => void;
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

export function CartDrawer({
  open,
  initialStep = 'bag',
  lines,
  currentUser,
  lang,
  onClose,
  onUpdateQty,
  onClearCart,
  onAuthenticated,
  onOrderPlaced,
  onTrackOrder,
}: CartDrawerProps) {
  const t = TRANSLATIONS[lang];
  const [step, setStep] = useState<DrawerStep>(initialStep);
  const [delivery, setDelivery] = useState<DeliveryDetails>(EMPTY_DELIVERY);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof DeliveryDetails, string>>>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [orderNotice, setOrderNotice] = useState('');

  // Inline checkout auth state (shown only when a guest clicks Proceed to checkout)
  const [authMode, setAuthMode] = useState<'signup' | 'login' | 'dukan_signup' | 'dukan_login'>('signup');
  const [authName, setAuthName] = useState('');
  const [authShopName, setAuthShopName] = useState('');
  const [authShopAddress, setAuthShopAddress] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Optional delivery tip (₹0 to ₹50)
  const [tipAmount, setTipAmount] = useState<number>(0);

  useEffect(() => {
    if (open && lines.length > 0 && initialStep === 'checkout') {
      setStep(currentUser ? 'checkout' : 'auth');
    } else if (open && step === 'confirmed' && !confirmedOrder) {
      setStep('bag');
    } else if (open && step === 'auth' && currentUser) {
      setStep('checkout');
    }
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

  if (!open) return null;

  const isDukandar = isDukandarRole(currentUser?.role);
  const totals = calculateTotals(lines, tipAmount);

  const handleClose = () => {
    if (step === 'confirmed') {
      setStep('bag');
      setConfirmedOrder(null);
      setOrderNotice('');
    }
    onClose();
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const lockedDelivery: DeliveryDetails = {
      ...delivery,
      recipient: currentUser?.name || delivery.recipient,
      phone: currentUser?.phone || delivery.phone,
    };
    const check = validateDeliveryDetails(lockedDelivery);
    if (!check.valid) {
      setFieldErrors(check.errors);
      setSubmitError('Please review the highlighted delivery address fields.');
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const result = await placeOrder({
        items: lines.map((l) => ({
          productId: l.product.id,
          unitPrice: l.baseUnitPrice,
          quantity: l.quantity,
        })),
        delivery: lockedDelivery,
        paymentMethod: 'cod',
        tip: clampTip(tipAmount),
      });
      setConfirmedOrder(result.order);
      setOrderNotice(result.notice);
      onOrderPlaced(result.order);
      onClearCart();
      setTipAmount(0);
      setDelivery({
        ...EMPTY_DELIVERY,
        recipient: currentUser?.name || '',
        phone: currentUser?.phone || '',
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
    if (authMode === 'dukan_signup') {
      if (authName.trim().length < 2) {
        setAuthError('Enter the shop owner name.');
        return;
      }
      if (authPhone.replace(/\D/g, '').length < 10) {
        setAuthError('Enter a valid 10-digit mobile number.');
        return;
      }
      if (authShopName.trim().length < 2) {
        setAuthError('Enter your Dukan / Shop name.');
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
      onAuthenticated(res.user);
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
            <div className="space-y-5 py-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-6 w-6 text-[var(--success)] shrink-0 mt-0.5" />
                <div>
                  <div className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                    Thank you, {confirmedOrder.delivery.recipient}
                  </div>
                  <p className="mt-1 text-sm text-[var(--ink-muted)]">{orderNotice}</p>
                </div>
              </div>

              <div className="surface-subtle rounded-md p-5 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">Order ID</span>
                  <span className="tabular-nums font-bold text-[var(--accent)]">{confirmedOrder.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">Status</span>
                  <span className="text-[var(--ink-primary)] font-medium">{confirmedOrder.status}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">Payment</span>
                  <span className="text-[var(--ink-primary)] font-medium">Cash on Delivery</span>
                </div>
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
                <div className="border-t border-[var(--line)] pt-2.5 flex justify-between font-bold text-[var(--ink-primary)]">
                  <span>{t.cart.total}</span>
                  <span className="tabular-nums text-[var(--accent)]">{formatINR(confirmedOrder.total)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const id = confirmedOrder.id;
                  handleClose();
                  onTrackOrder(id);
                }}
                className="gold-button w-full rounded-sm py-3 text-xs font-semibold cursor-pointer"
              >
                {t.nav.track}
              </button>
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
                <div className="flex items-center justify-between border-b border-[var(--line)] pb-3 text-xs">
                  <span className="font-medium text-[var(--success)]">
                    Free shipping on all orders (₹0)
                  </span>
                  {isDukandar && (
                    <span className="font-semibold text-[var(--accent-gold)]">
                      Dukan USP Active
                    </span>
                  )}
                </div>

                <div className="divide-y divide-[var(--line)]">
                  {lines.map(
                    ({ lineKey, product, baseUnitPrice, unitPrice, quantity, lineTotal }) => (
                      <div key={lineKey} className="flex gap-3.5 py-4 first:pt-0">
                        <div className="h-16 w-20 shrink-0 overflow-hidden rounded-sm border border-[var(--line)]">
                          <ProductArtwork product={product} className="h-full w-full" compact />
                        </div>
                        <div className="flex flex-1 flex-col min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-display text-lg font-semibold text-[var(--ink-primary)] truncate">
                                {product.name}
                              </h3>
                              <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                                {formatINR(unitPrice)} / pc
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
                                onClick={() => onUpdateQty(product.id, quantity - 1, baseUnitPrice)}
                                className="px-2 py-1 text-[var(--accent)] cursor-pointer"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={MAX_QTY_PER_ITEM}
                                value={quantity}
                                onChange={(e) =>
                                  onUpdateQty(
                                    product.id,
                                    Math.min(MAX_QTY_PER_ITEM, Math.max(1, Number(e.target.value) || 1)),
                                    baseUnitPrice
                                  )
                                }
                                aria-label="Item quantity"
                                className="w-12 bg-transparent text-center text-xs tabular-nums text-[var(--ink-primary)] focus:outline-none"
                              />
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                onClick={() => onUpdateQty(product.id, quantity + 1, baseUnitPrice)}
                                className="px-2 py-1 text-[var(--accent)] cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product.id, 0, baseUnitPrice)}
                              className="text-xs text-[var(--ink-muted)] hover:text-[var(--danger)] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  )}
                </div>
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

              {authMode === 'signup' && (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="bag-phone" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                      Phone number (optional — speeds up delivery)
                    </label>
                    <input
                      id="bag-phone"
                      type="tel"
                      value={authPhone}
                      onChange={(e) => setAuthPhone(e.target.value)}
                      placeholder="10-digit mobile"
                      className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                    Tap <strong className="text-[var(--ink-primary)]">Continue with Google</strong> below
                    to sign up instantly without remembering a password. Your orders sync across all phones.
                  </p>
                </div>
              )}

              {authMode === 'dukan_signup' && (
                <div className="space-y-3">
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
                      <label htmlFor="bag-phone" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                        Phone number *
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
                  <div>
                    <label htmlFor="bag-shop-addr" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                      Shop address (optional)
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
                  <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                    Then tap <strong className="text-[var(--ink-primary)]">Register Dukan with Google</strong>{' '}
                    below to unlock USP wholesale prices on every product.
                  </p>
                </div>
              )}

              {(authMode === 'login' || authMode === 'dukan_login') && (
                <div className="surface-subtle rounded-sm border border-[var(--line)] p-4 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {authMode === 'dukan_login'
                    ? 'Sign in with the Google account linked to your Dukan Registration to unlock USP prices instantly.'
                    : 'Sign in with your Google account to view your saved address and complete checkout.'}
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
              {/* Locked Account Details (read-only) */}
              <div className="surface-subtle rounded-md border border-[var(--line)] p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold)]">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Account details (locked — cannot be changed here)</span>
                </div>
                <div className="grid gap-1.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="text-[var(--ink-muted)]">Name</span>
                    <span className="font-medium text-[var(--ink-primary)]">
                      {currentUser?.name || delivery.recipient}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-[var(--ink-muted)]">Phone</span>
                    <span className="font-medium tabular-nums text-[var(--ink-primary)]">
                      {currentUser?.phone || delivery.phone}
                    </span>
                  </div>
                  {currentUser?.email && (
                    <div className="flex justify-between gap-3">
                      <span className="text-[var(--ink-muted)]">Email</span>
                      <span className="font-medium text-[var(--ink-primary)] truncate">
                        {currentUser.email}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div className="text-xs font-medium text-[var(--ink-secondary)] pt-1">
                Delivery details:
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

              {/* Optional Delivery Tip (up to ₹50) */}
              <fieldset className="pt-2 space-y-2">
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

              <fieldset className="pt-2 space-y-2">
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
                {submitting ? 'Placing order…' : `${t.cart.placeOrder} · ${formatINR(totals.total)}`}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
