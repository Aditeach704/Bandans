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
  formatINR,
  FREE_SHIPPING_THRESHOLD,
  MAX_QTY_PER_ITEM,
  validateDeliveryDetails,
  validateRegistrationInput,
} from '../utils/storeLogic';
import { TRANSLATIONS } from '../utils/i18n';
import { loginWithRole, placeOrder, registerCustomer } from '../utils/api';
import { ProductArtwork } from './ProductArtwork';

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
  const [authMode, setAuthMode] = useState<'signup' | 'login'>('signup');
  const [authName, setAuthName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirm, setAuthConfirm] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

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

  const totals = calculateTotals(lines);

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
      });
      setConfirmedOrder(result.order);
      setOrderNotice(result.notice);
      onOrderPlaced(result.order);
      onClearCart();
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
    setAuthBusy(true);
    try {
      if (authMode === 'signup') {
        const check = validateRegistrationInput({
          name: authName,
          email: authEmail,
          phone: authPhone,
          password: authPassword,
          confirmPassword: authConfirm,
        });
        if (!check.valid) {
          setAuthError(Object.values(check.errors)[0] || 'Check your details.');
          setAuthBusy(false);
          return;
        }
        const res = await registerCustomer({
          name: authName,
          email: authEmail,
          phone: authPhone,
          password: authPassword,
        });
        onAuthenticated(res.user);
      } else {
        const { user } = await loginWithRole({
          email: authEmail,
          password: authPassword,
          role: 'customer',
        });
        onAuthenticated(user);
      }
      setAuthPassword('');
      setAuthConfirm('');
      setStep('checkout');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not sign in.');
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
              {step === 'auth' && (authMode === 'signup' ? 'Sign up to checkout' : 'Login to checkout')}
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
                <div className="space-y-2 border-b border-[var(--line)] pb-4">
                  <div className="flex justify-between text-xs text-[var(--ink-secondary)]">
                    <span>
                      {totals.amountToFreeShipping > 0
                        ? `${t.cart.freeShipRemaining} (${formatINR(totals.amountToFreeShipping)})`
                        : t.cart.freeShipQualified}
                    </span>
                    <span className="tabular-nums font-semibold text-[var(--accent-gold)]">
                      ₹{FREE_SHIPPING_THRESHOLD}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${totals.freeShippingProgress}%` }}
                    />
                  </div>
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
                Sign up or log in here to continue placing your Cash on Delivery order. No email verification required.
              </p>

              <div className="grid grid-cols-2 gap-1 rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] p-1 text-xs">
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
                  Create account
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
                  Already have account?
                </button>
              </div>

              {authError && (
                <div className="rounded-sm border border-[var(--danger-line)] bg-[var(--danger-bg)] px-4 py-3 text-xs text-[var(--danger)]">
                  {authError}
                </div>
              )}

              {authMode === 'signup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="bag-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                      Full name *
                    </label>
                    <input
                      id="bag-name"
                      type="text"
                      required
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      placeholder="Full name"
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
                      className="field-input rounded-sm px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="bag-email" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                  Email address *
                </label>
                <input
                  id="bag-email"
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="field-input rounded-sm px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="bag-pass" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                  Password *
                </label>
                <input
                  id="bag-pass"
                  type="password"
                  required
                  minLength={authMode === 'signup' ? 8 : 1}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder={authMode === 'signup' ? 'Min 8 characters' : 'Enter password'}
                  className="field-input rounded-sm px-3 py-2 text-sm"
                />
              </div>

              {authMode === 'signup' && (
                <div>
                  <label htmlFor="bag-confirm" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                    Confirm password *
                  </label>
                  <input
                    id="bag-confirm"
                    type="password"
                    required
                    minLength={8}
                    value={authConfirm}
                    onChange={(e) => setAuthConfirm(e.target.value)}
                    placeholder="Repeat password"
                    className="field-input rounded-sm px-3 py-2 text-sm"
                  />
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
                Only delivery address can be updated below:
              </div>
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
                <span className="tabular-nums">
                  {totals.shipping === 0 ? t.cart.free : formatINR(totals.shipping)}
                </span>
              </div>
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
                className="gold-button w-full rounded-sm py-3 text-xs font-semibold cursor-pointer"
              >
                {authBusy
                  ? 'Please wait…'
                  : authMode === 'signup'
                  ? 'Create account & continue to checkout'
                  : 'Login & continue to checkout'}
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
