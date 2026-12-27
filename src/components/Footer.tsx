import { useRef, useState } from 'react';
import { ShieldCheck, UserCheck } from 'lucide-react';
import { BRAND_INFO } from '../data/seedCatalog';
import type { AppView, LanguageCode, UserProfile } from '../types';
import { TRANSLATIONS } from '../utils/i18n';
import { PWAInstallButton } from './InstallAppControls';

interface FooterProps {
  onNavigate: (view: AppView) => void;
  onOpenStaffLogin?: () => void;
  onOpenAdminLogin?: () => void;
  currentUser?: UserProfile | null;
  lang: LanguageCode;
}

export function Footer({
  onNavigate,
  onOpenStaffLogin,
  onOpenAdminLogin,
  currentUser,
  lang,
}: FooterProps) {
  const t = TRANSLATIONS[lang];
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const clickRef = useRef<{ count: number; timer: number | null }>({ count: 0, timer: null });

  const portalTarget: AppView | null = currentUser
    ? currentUser.role === 'admin'
      ? 'admin'
      : currentUser.role === 'staff'
      ? 'staff'
      : 'account'
    : null;
  const portalLabel =
    currentUser?.role === 'admin'
      ? t.nav.admin
      : currentUser?.role === 'staff'
      ? t.nav.staff
      : t.nav.account;

  const handleSecretTap = () => {
    const state = clickRef.current;
    state.count += 1;
    if (state.timer !== null) {
      window.clearTimeout(state.timer);
    }
    if (state.count >= 3) {
      state.count = 0;
      state.timer = null;
      setHiddenOpen((prev) => !prev);
      return;
    }
    state.timer = window.setTimeout(() => {
      state.count = 0;
      state.timer = null;
    }, 900);
  };

  return (
    <footer className="app-footer">
      <div className="mx-auto max-w-6xl px-5 py-12">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-md space-y-2.5">
            <div className="font-display text-2xl font-semibold tracking-[0.04em] text-[var(--ink-primary)]">
              {BRAND_INFO.name}
            </div>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              {t.brandTag} · {BRAND_INFO.founder} · {BRAND_INFO.region}.
            </p>
            <p className="text-xs text-[var(--ink-muted)]">
              {BRAND_INFO.email} · Facebook: {BRAND_INFO.facebook}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-7 gap-y-3 text-sm text-[var(--ink-secondary)]">
            <button type="button" onClick={() => onNavigate('home')} className="hover:text-[var(--accent)] cursor-pointer whitespace-nowrap">
              {t.nav.shop}
            </button>
            <button type="button" onClick={() => onNavigate('story')} className="hover:text-[var(--accent)] cursor-pointer whitespace-nowrap">
              {t.nav.story}
            </button>
            <button type="button" onClick={() => onNavigate('track')} className="hover:text-[var(--accent)] cursor-pointer whitespace-nowrap">
              {t.nav.track}
            </button>
            <button type="button" onClick={() => onNavigate('faq')} className="hover:text-[var(--accent)] cursor-pointer whitespace-nowrap">
              {t.nav.faq}
            </button>
            {portalTarget && (
              <button type="button" onClick={() => onNavigate(portalTarget)} className="hover:text-[var(--accent)] cursor-pointer whitespace-nowrap">
                {portalLabel}
              </button>
            )}
            <PWAInstallButton variant="footer" />
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-[var(--line)] pt-6 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:justify-between">
          <span
            onClick={handleSecretTap}
            className="select-none cursor-default"
          >
            © {new Date().getFullYear()} {BRAND_INFO.name}. {t.hero.metaLine}.
          </span>
          <span>
            {BRAND_INFO.devCredit} ·{' '}
            <a
              href={`tel:${BRAND_INFO.devPhone.replace(/\s+/g, '')}`}
              className="tabular-nums underline-offset-2 hover:text-[var(--accent)] hover:underline"
            >
              {BRAND_INFO.devPhone}
            </a>
          </span>
        </div>

        {hiddenOpen && (
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--line)] pt-4 animate-fade-in">
            <span className="mr-auto text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              Team Access
            </span>
            <button
              type="button"
              onClick={() => {
                setHiddenOpen(false);
                if (onOpenStaffLogin) onOpenStaffLogin();
                else onNavigate('staff');
              }}
              className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Staff Login</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setHiddenOpen(false);
                if (onOpenAdminLogin) onOpenAdminLogin();
                else onNavigate('admin');
              }}
              className="gold-button inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Admin Login</span>
            </button>
          </div>
        )}
      </div>
    </footer>
  );
}
