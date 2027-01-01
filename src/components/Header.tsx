import { useEffect, useRef, useState } from 'react';
import { Menu, Moon, ShoppingBag, Sun, UserPlus, X } from 'lucide-react';
import type { AppView, LanguageCode, ThemeMode, UserProfile } from '../types';
import { TRANSLATIONS } from '../utils/i18n';
import { PWAInstallButton } from './InstallAppControls';

interface HeaderProps {
  activeView: AppView;
  cartCount: number;
  currentUser: UserProfile | null;
  lang: LanguageCode;
  theme: ThemeMode;
  onChangeLang: (lang: LanguageCode) => void;
  onToggleTheme: () => void;
  onNavigate: (view: AppView) => void;
  onOpenCart: () => void;
}

export function Header({
  activeView,
  cartCount,
  currentUser,
  lang,
  theme,
  onChangeLang,
  onToggleTheme,
  onNavigate,
  onOpenCart,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bagBump, setBagBump] = useState(false);
  const prevCartCountRef = useRef(cartCount);
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    if (cartCount > prevCartCountRef.current) {
      setBagBump(true);
      const timer = window.setTimeout(() => setBagBump(false), 320);
      prevCartCountRef.current = cartCount;
      return () => window.clearTimeout(timer);
    }
    prevCartCountRef.current = cartCount;
  }, [cartCount]);

  const navItems: { view: AppView; label: string }[] = [
    { view: 'home', label: t.nav.shop },
    { view: 'story', label: t.nav.story },
    { view: 'track', label: t.nav.track },
    { view: 'faq', label: t.nav.faq },
  ];
  if (currentUser) {
    navItems.push(
      currentUser.role === 'admin'
        ? { view: 'admin', label: t.nav.admin }
        : currentUser.role === 'staff'
        ? { view: 'staff', label: t.nav.staff }
        : { view: 'account', label: t.nav.account }
    );
  }

  const handleNav = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  return (
    <header className="app-header sticky top-0 z-40 sm:backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 sm:gap-4 px-4 sm:px-5 py-3.5">
        {/* Zone 1: Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display text-xl sm:text-2xl font-semibold tracking-[0.04em] text-[var(--ink-primary)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
        >
          Bandana's®
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 text-sm text-[var(--ink-secondary)]"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                data-active={isActive}
                onClick={() => handleNav(item.view)}
                className={`nav-link cursor-pointer whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                  isActive
                    ? 'text-[var(--accent)] font-medium'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Language, Theme, Sign up, and Bag */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            role="group"
            aria-label="Language"
            className="hidden sm:inline-flex items-center rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] p-0.5 text-[11px]"
          >
            {(
              [
                { code: 'en', label: 'EN' },
                { code: 'bn', label: 'বাং' },
                { code: 'hi', label: 'हि' },
              ] as { code: LanguageCode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => onChangeLang(opt.code)}
                className={`px-2 py-1 rounded-[2px] cursor-pointer whitespace-nowrap transition-colors ${
                  lang === opt.code
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <PWAInstallButton variant="header" />

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? t.theme.switchToDark : t.theme.switchToLight}
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] text-[var(--ink-primary)] transition-colors hover:border-[var(--accent)] cursor-pointer shrink-0"
          >
            {theme === 'light' ? (
              <Moon key="moon" className="h-4 w-4 animate-icon-spin-in" />
            ) : (
              <Sun key="sun" className="h-4 w-4 animate-icon-spin-in" />
            )}
          </button>

          {!currentUser && (
            <button
              type="button"
              onClick={() => handleNav('auth')}
              aria-label={t.auth.signupLink}
              title={t.auth.signupLink}
              className="outline-button inline-flex h-9 items-center justify-center gap-1.5 rounded-sm px-2.5 sm:px-3.5 text-xs font-semibold tracking-wide whitespace-nowrap shrink-0 cursor-pointer transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t.auth.signupLink}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open shopping bag (${cartCount} items)`}
            className={`gold-button inline-flex h-9 items-center gap-1.5 rounded-sm px-2.5 sm:px-3.5 text-xs font-semibold tracking-wide whitespace-nowrap shrink-0 cursor-pointer ${
              bagBump ? 'animate-bag-bump' : ''
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.nav.bag}</span>
            <span className="tabular-nums font-bold">({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--line)] text-[var(--ink-primary)] cursor-pointer shrink-0"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation dropdown */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden border-t border-[var(--line)] bg-[var(--bg-surface)] px-5 py-4 flex flex-col gap-1 animate-rise-in"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => handleNav(item.view)}
                className={`w-full text-left py-2.5 text-sm border-b border-[var(--line)] cursor-pointer ${
                  isActive ? 'text-[var(--accent)] font-semibold' : 'text-[var(--ink-secondary)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {!currentUser && (
            <button
              type="button"
              onClick={() => handleNav('auth')}
              className="outline-button mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-sm px-4 py-2.5 text-xs font-semibold cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.auth.signupLink}</span>
            </button>
          )}
          <div className="pt-3 flex items-center justify-between">
            <span className="text-xs text-[var(--ink-muted)]">Language</span>
            <div className="inline-flex items-center gap-1 rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] p-0.5 text-xs">
              {(
                [
                  { code: 'en', label: 'EN' },
                  { code: 'bn', label: 'বাংলা' },
                  { code: 'hi', label: 'हिन्दी' },
                ] as { code: LanguageCode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onChangeLang(opt.code)}
                  className={`px-2.5 py-1 rounded-[2px] cursor-pointer ${
                    lang === opt.code
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                      : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
