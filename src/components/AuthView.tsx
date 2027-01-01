import { useState } from 'react';
import { Moon, ShieldCheck, Sun, UserCheck, Users } from 'lucide-react';
import type { LanguageCode, ThemeMode, UserProfile, UserRole } from '../types';
import { BOOTSTRAPPED_ADMIN_EMAILS, signInWithGoogleAccount, type GoogleSignInMode } from '../utils/api';
import { TRANSLATIONS } from '../utils/i18n';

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

const HERO_IMG = '/src/assets/images/hero_incense_ritual_1798201653836.jpg';

interface AuthViewProps {
  initialRole?: UserRole;
  lockedRole?: 'staff' | 'admin';
  initialUserMode?: 'signup' | 'login';
  lang: LanguageCode;
  theme: ThemeMode;
  onChangeLang: (lang: LanguageCode) => void;
  onToggleTheme: () => void;
  standalone?: boolean;
  onBackHome?: () => void;
  onAuthenticated: (user: UserProfile, target?: 'home' | 'account' | 'staff' | 'admin') => void;
  onNotify: (message: string, isError?: boolean) => void;
}

type PortalView =
  | 'user_signup'
  | 'user_login'
  | 'dukan_signup'
  | 'dukan_login'
  | 'staff_login'
  | 'admin_login';

export function AuthView({
  initialRole = 'customer',
  lockedRole,
  initialUserMode = 'signup',
  lang,
  theme,
  onChangeLang,
  onToggleTheme,
  standalone = false,
  onBackHome,
  onAuthenticated,
  onNotify,
}: AuthViewProps) {
  const t = TRANSLATIONS[lang];

  const resolveInitialPortal = (): PortalView => {
    if (lockedRole === 'admin' || initialRole === 'admin') return 'admin_login';
    if (lockedRole === 'staff' || initialRole === 'staff') return 'staff_login';
    if (initialRole === 'dukandar') return 'dukan_login';
    return initialUserMode === 'login' ? 'user_login' : 'user_signup';
  };

  const [portal, setPortal] = useState<PortalView>(resolveInitialPortal);

  const [name, setName] = useState('');
  const [shopName, setShopName] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [phone, setPhone] = useState('');

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const switchPortal = (next: PortalView) => {
    setPortal(next);
    setError('');
  };

  const handleGoogleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (portal === 'dukan_signup') {
      if (name.trim().length < 2) {
        setError('Enter the shop owner name.');
        return;
      }
      if (phone.replace(/\D/g, '').length < 10) {
        setError('Enter a valid 10-digit mobile number.');
        return;
      }
      if (shopName.trim().length < 2) {
        setError('Enter your Dukan / Shop name.');
        return;
      }
    }

    const modeMap: Record<PortalView, GoogleSignInMode> = {
      user_signup: 'customer_signup',
      user_login: 'customer_login',
      dukan_signup: 'dukan_signup',
      dukan_login: 'dukan_login',
      staff_login: 'staff_login',
      admin_login: 'admin_login',
    };

    setBusy(true);
    try {
      const res = await signInWithGoogleAccount({
        mode: modeMap[portal],
        name: name.trim() || undefined,
        phone: phone.trim() || undefined,
        shopName: shopName.trim() || undefined,
        shopAddress: shopAddress.trim() || undefined,
      });
      onNotify(res.notice);
      const target =
        res.user.role === 'admin'
          ? 'admin'
          : res.user.role === 'staff'
          ? 'staff'
          : 'home';
      onAuthenticated(res.user, target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={standalone ? 'min-h-screen flex flex-col bg-[var(--bg-page)]' : 'py-12'}>
      {/* Minimal Top Bar on Standalone Auth Gate */}
      {standalone && (
        <header className="app-header sticky top-0 z-30 sm:backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onBackHome}
                className="font-display text-2xl font-semibold tracking-[0.04em] text-[var(--ink-primary)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Bandana's®
              </button>
              {onBackHome && (
                <button
                  type="button"
                  onClick={onBackHome}
                  className="text-xs text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer whitespace-nowrap"
                >
                  ← Back to store
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div
                role="group"
                aria-label="Language selector"
                className="inline-flex items-center rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] p-0.5 text-xs"
              >
                {(
                  [
                    { code: 'en', label: 'EN' },
                    { code: 'bn', label: 'বাংলা' },
                    { code: 'hi', label: 'हिन्दी' },
                  ] as { code: LanguageCode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => onChangeLang(item.code)}
                    className={`px-2 py-1 rounded-[2px] cursor-pointer whitespace-nowrap transition-colors ${
                      lang === item.code
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'light' ? t.theme.switchToDark : t.theme.switchToLight}
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--accent)] cursor-pointer"
              >
                {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </header>
      )}

      <div className="flex-1 flex items-center justify-center px-5 py-10">
        <div className="mx-auto w-full max-w-5xl grid gap-0 overflow-hidden rounded-md border border-[var(--line)] bg-[var(--bg-surface)] shadow-xl lg:grid-cols-12">
          {/* Brand Heritage Side Panel */}
          <div className="relative hidden lg:flex lg:col-span-5 flex-col justify-between overflow-hidden bg-[#1e0812] p-9">
            <img
              src={HERO_IMG}
              alt="Bandana's® traditional incense stick beside glowing diya"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover opacity-55"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-[#16050c] via-[#1a0710]/65 to-[#16050c]/75"
              aria-hidden="true"
            />
            <div className="relative z-10 space-y-2">
              <div className="text-xs font-medium tracking-[0.08em] photo-overlay-gold">
                {t.brandTag}
              </div>
              <div className="font-display text-4xl font-semibold photo-overlay-ink">
                Bandana's®
              </div>
            </div>
            <div className="relative z-10 space-y-4">
              <h2 className="font-display text-3xl font-medium leading-tight photo-overlay-ink">
                {t.hero.title}
              </h2>
              <p className="text-sm leading-relaxed photo-overlay-sub">
                {t.hero.metaLine}
              </p>
              <div className="border-t border-[#d9b875]/30 pt-4 text-xs photo-overlay-gold">
                Madan Mohan Ghatak · 8/2 Sarkar Para Lane, Bhadreswar, Hooghly · Near Malgudam
              </div>
            </div>
          </div>

          {/* Auth Form Panel */}
          <div className="p-7 sm:p-10 lg:col-span-7 flex flex-col justify-center space-y-6">
            <div className="space-y-1.5">
              <div className="text-xs font-medium tracking-[0.06em] text-[var(--accent-gold)]">
                {t.auth.eyebrow}
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--ink-primary)] leading-tight">
                {portal === 'user_signup' && t.auth.signupTitle}
                {portal === 'user_login' && t.auth.userLoginTitle}
                {portal === 'dukan_signup' && 'Dukan Registration (Shopkeeper)'}
                {portal === 'dukan_login' && 'Dukan Login (USP Pricing)'}
                {portal === 'staff_login' && t.auth.staffLoginTitle}
                {portal === 'admin_login' && t.auth.adminLoginTitle}
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                {portal === 'dukan_signup' || portal === 'dukan_login'
                  ? 'Dukandar accounts receive USP wholesale prices instead of MRP on every product.'
                  : portal === 'admin_login'
                  ? 'Owner-only console for live orders, inventory, staff access, and sales exports.'
                  : portal === 'staff_login'
                  ? 'Sign in for Manufacturer, Delivery, and Manager daily operations.'
                  : portal === 'user_login'
                  ? 'Sign in with Google to view your orders, track deliveries, and check out faster.'
                  : t.auth.signupSub}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-sm border border-[var(--danger-line)] bg-[var(--danger-bg)] px-4 py-3 text-xs font-medium text-[var(--danger)]"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleGoogleSubmit} className="space-y-4">
              {portal === 'user_signup' && (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="su-phone" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                      {t.auth.phone} (optional)
                    </label>
                    <input
                      id="su-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="field-input rounded-sm px-3.5 py-2.5 text-sm tabular-nums"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                    No separate password needed. Continue with your Google account and your orders
                    will sync across every phone and device.
                  </p>
                </div>
              )}

              {portal === 'dukan_signup' && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="su-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                        Owner name *
                      </label>
                      <input
                        id="su-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Owner full name"
                        className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="su-phone" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                        {t.auth.phone} *
                      </label>
                      <input
                        id="su-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile number"
                        className="field-input rounded-sm px-3.5 py-2.5 text-sm tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="su-shop" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                        Dukan / Shop name *
                      </label>
                      <input
                        id="su-shop"
                        type="text"
                        required
                        value={shopName}
                        onChange={(e) => setShopName(e.target.value)}
                        placeholder="e.g. Maa Kali Bhandar"
                        className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="su-shop-addr" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                        Shop address (optional)
                      </label>
                      <input
                        id="su-shop-addr"
                        type="text"
                        value={shopAddress}
                        onChange={(e) => setShopAddress(e.target.value)}
                        placeholder="Market / Area"
                        className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              {(portal === 'user_login' ||
                portal === 'dukan_login' ||
                portal === 'staff_login' ||
                portal === 'admin_login') && (
                <div className="surface-subtle rounded-sm border border-[var(--line)] p-4 text-xs leading-relaxed text-[var(--ink-secondary)] space-y-1.5">
                  {portal === 'admin_login' && (
                    <p>
                      Authorized owner accounts:{' '}
                      <strong className="text-[var(--accent-gold)]">
                        {BOOTSTRAPPED_ADMIN_EMAILS.join(' · ')}
                      </strong>
                      . Sign in with Google to open the live Admin dashboard (or any Admin email
                      added by them).
                    </p>
                  )}
                  {portal === 'staff_login' && (
                    <p>
                      Sign in with the Google email added by the Admin under{' '}
                      <strong className="text-[var(--ink-primary)]">Team &amp; Admin Access</strong>.
                      After login you can choose Manufacturer, Delivery, or Manager.
                    </p>
                  )}
                  {portal === 'dukan_login' && (
                    <p>
                      Sign in with the Google account linked to your Dukan Registration to unlock USP
                      wholesale prices.
                    </p>
                  )}
                  {portal === 'user_login' && (
                    <p>
                      Sign in with Google to view your saved orders, track deliveries, and check out
                      faster.
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="gold-button w-full inline-flex items-center justify-center gap-2.5 rounded-sm py-3 text-sm font-semibold cursor-pointer"
              >
                <GoogleGlyph />
                <span>
                  {busy
                    ? t.auth.signingIn
                    : portal === 'admin_login'
                    ? 'Sign in to Admin with Google'
                    : portal === 'staff_login'
                    ? 'Sign in to Staff with Google'
                    : portal === 'dukan_signup'
                    ? 'Register Dukan with Google'
                    : portal === 'dukan_login'
                    ? 'Dukan Login with Google'
                    : portal === 'user_signup'
                    ? 'Continue with Google'
                    : 'Login with Google'}
                </span>
              </button>
            </form>

            {/* Show portal switchers only when NOT on a locked /staff-login or /admin-login route */}
            {lockedRole ? (
              onBackHome && (
                <div className="border-t border-[var(--line)] pt-5 text-center">
                  <button
                    type="button"
                    onClick={onBackHome}
                    className="text-xs text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                  >
                    ← Return to Bandana's® storefront
                  </button>
                </div>
              )
            ) : (
              <div className="border-t border-[var(--line)] pt-5 space-y-2.5 text-sm">
                {portal === 'user_signup' ? (
                  <button
                    type="button"
                    onClick={() => switchPortal('user_login')}
                    className="flex w-full items-center justify-between rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-4 py-2.5 text-left hover:border-[var(--accent)] transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-[var(--ink-secondary)]">
                      <Users className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                      <span>{t.auth.alreadyHaveAccount}</span>
                    </span>
                    <span className="font-semibold text-[var(--accent)]">{t.auth.loginLink} →</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchPortal('user_signup')}
                    className="flex w-full items-center justify-between rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-4 py-2.5 text-left hover:border-[var(--accent)] transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-[var(--ink-secondary)]">
                      <Users className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                      <span>{t.auth.needAccount}</span>
                    </span>
                    <span className="font-semibold text-[var(--accent)]">{t.auth.signupLink} →</span>
                  </button>
                )}

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => switchPortal('dukan_signup')}
                    className={`flex items-center justify-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-semibold cursor-pointer transition-colors ${
                      portal === 'dukan_signup'
                        ? 'border-[var(--accent)] bg-[var(--accent-gold-bg)] text-[var(--accent)]'
                        : 'border-[var(--line-strong)] text-[var(--ink-primary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <span>Dukan Registration</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchPortal('dukan_login')}
                    className={`flex items-center justify-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-semibold cursor-pointer transition-colors ${
                      portal === 'dukan_login'
                        ? 'border-[var(--accent)] bg-[var(--accent-gold-bg)] text-[var(--accent)]'
                        : 'border-[var(--line-strong)] text-[var(--ink-primary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <span>Dukan Login</span>
                  </button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => switchPortal('staff_login')}
                    className={`flex items-center justify-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-medium cursor-pointer transition-colors ${
                      portal === 'staff_login'
                        ? 'border-[var(--accent)] bg-[var(--accent-gold-bg)] text-[var(--accent)]'
                        : 'border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.auth.alreadyStaff} {t.auth.staffLoginLink}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => switchPortal('admin_login')}
                    className={`flex items-center justify-center gap-2 rounded-sm border px-3 py-2.5 text-xs font-medium cursor-pointer transition-colors ${
                      portal === 'admin_login'
                        ? 'border-[var(--accent)] bg-[var(--accent-gold-bg)] text-[var(--accent)]'
                        : 'border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.auth.alreadyAdmin} {t.auth.adminLoginLink}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
