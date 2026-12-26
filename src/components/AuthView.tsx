import { useEffect, useState } from 'react';
import { Moon, ShieldCheck, Sun, UserCheck, Users } from 'lucide-react';
import type {
  AuthBootstrapStatus,
  LanguageCode,
  ThemeMode,
  UserProfile,
  UserRole,
} from '../types';
import {
  fetchAuthStatus,
  loginWithRole,
  registerCustomer,
  setupAdminAccount,
} from '../utils/api';
import { validateRegistrationInput } from '../utils/storeLogic';
import { TRANSLATIONS } from '../utils/i18n';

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

type PortalView = 'user_signup' | 'user_login' | 'staff_login' | 'admin_login';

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
    return initialUserMode === 'login' ? 'user_login' : 'user_signup';
  };

  const [portal, setPortal] = useState<PortalView>(resolveInitialPortal);
  const [bootstrap, setBootstrap] = useState<AuthBootstrapStatus>({
    adminClaimed: true,
    smtpConfigured: false,
  });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchAuthStatus()
      .then((status) => setBootstrap(status))
      .catch(() => undefined);
  }, []);

  const switchPortal = (next: PortalView) => {
    setPortal(next);
    setError('');
  };

  const handleLogin = async (e: React.FormEvent, role: UserRole) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { user } = await loginWithRole({ email, password, role });
      onNotify(`Welcome back, ${user.name}.`);
      const target =
        user.role === 'admin' ? 'admin' : user.role === 'staff' ? 'staff' : 'home';
      onAuthenticated(user, target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const check = validateRegistrationInput({ name, email, phone, password, confirmPassword });
    if (!check.valid) {
      setError(Object.values(check.errors)[0] || 'Check your registration details.');
      return;
    }
    setBusy(true);
    try {
      const res = await registerCustomer({ name, email, phone, password });
      onNotify(res.notice || "Account created! Welcome to Bandana's®.");
      onAuthenticated(res.user, 'home');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const check = validateRegistrationInput({
      name,
      email,
      phone: phone || '6290514708',
      password,
      confirmPassword,
    });
    if (!check.valid) {
      setError(Object.values(check.errors)[0] || 'Check admin setup fields.');
      return;
    }
    setBusy(true);
    try {
      const { user } = await setupAdminAccount({ name, email, phone, password });
      setBootstrap((b) => ({ ...b, adminClaimed: true }));
      onNotify('Admin account created and secured.');
      onAuthenticated(user, 'admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create admin account.');
    } finally {
      setBusy(false);
    }
  };

  const showAdminBootstrap = portal === 'admin_login' && !bootstrap.adminClaimed;

  return (
    <div className={standalone ? 'min-h-screen flex flex-col bg-[var(--bg-page)]' : 'py-12'}>
      {/* Minimal Top Bar on Standalone Auth Gate */}
      {standalone && (
        <header className="app-header sticky top-0 z-30 backdrop-blur-md">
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
                Madan Mohan Ghatak · 26/1 Swami Abhaynanda Lane · 712124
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
                {portal === 'staff_login' && t.auth.staffLoginTitle}
                {portal === 'admin_login' &&
                  (showAdminBootstrap ? t.auth.adminSetupTitle : t.auth.adminLoginTitle)}
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                {portal === 'user_signup' ? t.auth.signupSub : t.auth.subhead}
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

            {/* 1. Primary Screen: User Sign Up */}
            {portal === 'user_signup' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="su-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                      {t.auth.fullName} *
                    </label>
                    <input
                      id="su-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Full name"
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

                <div>
                  <label htmlFor="su-email" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                    {t.auth.email} *
                  </label>
                  <input
                    id="su-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="su-pass" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                      {t.auth.password} *
                    </label>
                    <input
                      id="su-pass"
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 characters"
                      className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="su-confirm" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                      {t.auth.confirmPassword} *
                    </label>
                    <input
                      id="su-confirm"
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="gold-button w-full rounded-sm py-3 text-sm font-semibold cursor-pointer"
                >
                  {busy ? t.auth.creating : t.auth.createAccountBtn}
                </button>
              </form>
            )}

            {/* 2. First-Time Admin Setup */}
            {showAdminBootstrap && (
              <form onSubmit={handleSetupAdmin} className="space-y-4">
                <p className="text-xs text-[var(--ink-muted)]">
                  No admin account is set up yet. Create your store owner account once to lock admin
                  controls (or configure <code className="font-semibold">ADMIN_EMAIL</code> &amp;{' '}
                  <code className="font-semibold">ADMIN_PASSWORD</code> in Secrets).
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="adm-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                      {t.auth.fullName} *
                    </label>
                    <input
                      id="adm-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Owner name"
                      className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="adm-phone" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                      {t.auth.phone}
                    </label>
                    <input
                      id="adm-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile"
                      className="field-input rounded-sm px-3.5 py-2.5 text-sm tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="adm-email" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                    {t.auth.email} *
                  </label>
                  <input
                    id="adm-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@bandana.local"
                    className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="adm-pass" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                      {t.auth.password} *
                    </label>
                    <input
                      id="adm-pass"
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="adm-confirm" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                      {t.auth.confirmPassword} *
                    </label>
                    <input
                      id="adm-confirm"
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="gold-button w-full rounded-sm py-3 text-sm font-semibold cursor-pointer"
                >
                  {busy ? t.auth.creating : t.auth.createAdminBtn}
                </button>
              </form>
            )}

            {/* 4. Login Form (User / Staff / Admin) */}
            {(portal === 'user_login' ||
              portal === 'staff_login' ||
              (portal === 'admin_login' && bootstrap.adminClaimed)) && (
              <form
                onSubmit={(e) =>
                  handleLogin(
                    e,
                    portal === 'admin_login'
                      ? 'admin'
                      : portal === 'staff_login'
                      ? 'staff'
                      : 'customer'
                  )
                }
                className="space-y-4"
              >
                <div>
                  <label htmlFor="lg-email" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                    {t.auth.email}
                  </label>
                  <input
                    id="lg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="lg-pass" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                    {t.auth.password}
                  </label>
                  <input
                    id="lg-pass"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="field-input rounded-sm px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="gold-button w-full rounded-sm py-3 text-sm font-semibold cursor-pointer"
                >
                  {busy
                    ? t.auth.signingIn
                    : portal === 'admin_login'
                    ? t.auth.signInAdminBtn
                    : portal === 'staff_login'
                    ? t.auth.signInStaffBtn
                    : t.auth.signInUserBtn}
                </button>
              </form>
            )}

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
