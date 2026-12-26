import { BRAND_INFO } from '../data/seedCatalog';
import type { AppView, LanguageCode, UserProfile } from '../types';
import { TRANSLATIONS } from '../utils/i18n';

interface FooterProps {
  onNavigate: (view: AppView) => void;
  currentUser?: UserProfile | null;
  lang: LanguageCode;
}

export function Footer({ onNavigate, currentUser, lang }: FooterProps) {
  const t = TRANSLATIONS[lang];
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
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-[var(--line)] pt-6 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {new Date().getFullYear()} {BRAND_INFO.name}. {t.hero.metaLine}.
          </span>
          <span>
            {BRAND_INFO.devCredit} · {BRAND_INFO.devPhone}
          </span>
        </div>
      </div>
    </footer>
  );
}
