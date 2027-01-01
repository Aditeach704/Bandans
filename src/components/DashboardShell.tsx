import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Command,
  CornerDownLeft,
  Keyboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Rows3,
  Search,
  X,
} from 'lucide-react';

export interface DrawerNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  count?: number;
  highlight?: boolean;
  onClick: () => void;
  active?: boolean;
}

export interface DrawerNavGroup {
  title: string;
  items: DrawerNavItem[];
}

export interface DrawerQuickAction {
  id: string;
  label: string;
  icon: LucideIcon;
  variant?: 'primary' | 'default' | 'danger';
  disabled?: boolean;
  onClick: () => void;
}

interface DashboardShellProps {
  portalLabel: string;
  userName: string;
  userEmail: string;
  roleLabel: string;
  pageTitle: string;
  pageSubtitle?: string;
  headerSlot?: ReactNode;
  topDrawerSlot?: ReactNode;
  groups: DrawerNavGroup[];
  quickActions?: DrawerQuickAction[];
  toolbarActions?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  children: ReactNode;
}

const COLLAPSE_STORAGE_KEY = 'bandana_drawer_collapsed_v1';
const DENSITY_STORAGE_KEY = 'bandana_workspace_density_v1';

interface PaletteEntry {
  id: string;
  label: string;
  section: string;
  icon: LucideIcon;
  count?: number;
  run: () => void;
}

export function DashboardShell({
  portalLabel,
  userName,
  userEmail,
  roleLabel,
  pageTitle,
  pageSubtitle,
  headerSlot,
  topDrawerSlot,
  groups,
  quickActions = [],
  toolbarActions,
  onRefresh,
  refreshing = false,
  children,
}: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [compact, setCompact] = useState(() => {
    try {
      return window.localStorage.getItem(DENSITY_STORAGE_KEY) === 'compact';
    } catch {
      return false;
    }
  });
  const [navFilter, setNavFilter] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const paletteInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, desktopCollapsed ? '1' : '0');
    } catch {
      // Ignore storage errors.
    }
  }, [desktopCollapsed]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DENSITY_STORAGE_KEY, compact ? 'compact' : 'comfort');
    } catch {
      // Ignore storage errors.
    }
  }, [compact]);

  const allEntries = useMemo<PaletteEntry[]>(() => {
    const out: PaletteEntry[] = [];
    for (const g of groups) {
      for (const item of g.items) {
        out.push({
          id: `nav-${item.id}`,
          label: item.label,
          section: g.title,
          icon: item.icon,
          count: item.count,
          run: item.onClick,
        });
      }
    }
    for (const action of quickActions) {
      out.push({
        id: `act-${action.id}`,
        label: action.label,
        section: 'Quick Action',
        icon: action.icon,
        run: action.onClick,
      });
    }
    return out;
  }, [groups, quickActions]);

  const filteredPalette = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return allEntries;
    return allEntries.filter(
      (e) => e.label.toLowerCase().includes(q) || e.section.toLowerCase().includes(q)
    );
  }, [allEntries, paletteQuery]);

  const filteredGroups = useMemo(() => {
    const q = navFilter.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (i) => i.label.toLowerCase().includes(q) || g.title.toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, navFilter]);

  useEffect(() => {
    setPaletteIndex(0);
  }, [paletteQuery, paletteOpen]);

  useEffect(() => {
    if (paletteOpen) {
      window.setTimeout(() => paletteInputRef.current?.focus(), 20);
    } else {
      setPaletteQuery('');
    }
  }, [paletteOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setMobileOpen(false);
        return;
      }
      if (!inInput && !paletteOpen && !shortcutsOpen) {
        if (e.key.toLowerCase() === 'b' && !e.metaKey && !e.ctrlKey && !e.altKey) {
          setDesktopCollapsed((c) => !c);
        } else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey && onRefresh) {
          onRefresh();
        } else if (e.key === '?') {
          setShortcutsOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onRefresh, paletteOpen, shortcutsOpen]);

  const handlePaletteKey = (e: React.KeyboardEvent) => {
    if (filteredPalette.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setPaletteIndex((i) => (i + 1) % filteredPalette.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setPaletteIndex((i) => (i - 1 + filteredPalette.length) % filteredPalette.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = filteredPalette[paletteIndex];
      if (chosen) {
        chosen.run();
        setPaletteOpen(false);
      }
    }
  };

  const renderDrawerContent = (collapsed: boolean, isMobile: boolean) => (
    <div className="flex h-full flex-col bg-[var(--bg-surface)] text-[var(--ink-primary)]">
      {/* Drawer Header */}
      <div
        className={`flex items-center border-b border-[var(--line)] px-4 py-4 ${
          collapsed ? 'justify-center' : 'justify-between gap-2'
        }`}
      >
        {!collapsed && (
          <div className="min-w-0">
            <div className="font-display text-xl font-semibold leading-tight text-[var(--ink-primary)] truncate">
              {portalLabel}
            </div>
            <div className="text-[11px] text-[var(--ink-muted)] truncate">
              {userName} · {roleLabel}
            </div>
          </div>
        )}
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation drawer"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setDesktopCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar drawer' : 'Collapse sidebar drawer'}
            title={collapsed ? 'Expand drawer (B)' : 'Collapse drawer (B)'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {/* Optional top slot inside drawer (e.g. 3-Role Switcher for Staff) */}
      {topDrawerSlot && !collapsed && (
        <div className="border-b border-[var(--line)] px-3 py-3">{topDrawerSlot}</div>
      )}

      {/* Drawer Live Filter */}
      {!collapsed && (
        <div className="border-b border-[var(--line)] px-3 py-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={navFilter}
              onChange={(e) => setNavFilter(e.target.value)}
              placeholder="Filter controls…"
              aria-label="Filter drawer navigation"
              className="w-full rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] py-1.5 pl-8 pr-2.5 text-[11px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Navigation Groups */}
      <nav
        aria-label={`${portalLabel} navigation`}
        className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4"
      >
        {filteredGroups.length === 0 ? (
          <div className="px-2.5 py-6 text-center text-[11px] text-[var(--ink-muted)]">
            No matching section.
          </div>
        ) : (
          filteredGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              {!collapsed && (
                <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-[0.04em] text-[var(--ink-muted)]">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={collapsed ? item.label : undefined}
                      onClick={() => {
                        item.onClick();
                        if (isMobile) setMobileOpen(false);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-sm text-left text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        collapsed ? 'justify-center px-2 py-2.5' : 'px-2.5 py-2'
                      } ${
                        item.active
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!collapsed && (
                        <>
                          <span className="flex-1 truncate">{item.label}</span>
                          {item.count !== undefined && (
                            <span
                              className={`tabular-nums text-[11px] ${
                                item.active
                                  ? 'text-[var(--accent-fg)] opacity-90'
                                  : item.highlight && item.count > 0
                                  ? 'font-semibold text-[var(--danger)]'
                                  : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              {item.count}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>

      {/* Quick Actions Drawer Footer */}
      {quickActions.length > 0 && (
        <div className="border-t border-[var(--line)] bg-[var(--bg-subtle)] px-2.5 py-3 space-y-1.5">
          {!collapsed && (
            <div className="px-2 pb-1 text-[11px] font-semibold tracking-[0.04em] text-[var(--ink-muted)]">
              Quick Actions
            </div>
          )}
          <div className={collapsed ? 'space-y-1' : 'grid grid-cols-1 gap-1.5'}>
            {quickActions.map((action) => {
              const Icon = action.icon;
              const styleClass =
                action.variant === 'primary'
                  ? 'gold-button font-semibold'
                  : action.variant === 'danger'
                  ? 'border border-[var(--danger-line)] text-[var(--danger)] hover:bg-[var(--danger-bg)]'
                  : 'border border-[var(--line)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]';
              return (
                <button
                  key={action.id}
                  type="button"
                  disabled={action.disabled}
                  title={collapsed ? action.label : undefined}
                  onClick={() => {
                    action.onClick();
                    if (isMobile) setMobileOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-sm text-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    collapsed ? 'justify-center p-2' : 'px-3 py-2'
                  } ${styleClass}`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {!collapsed && <span className="truncate">{action.label}</span>}
                </button>
              );
            })}
          </div>
          {!collapsed && (
            <div className="px-2 pt-2 text-[10px] text-[var(--ink-muted)] truncate" title={userEmail}>
              {userEmail}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] w-full bg-[var(--bg-page)]">
      {/* Desktop Permanent Collapsible Sidebar Drawer */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-[var(--line)] transition-[width] duration-200 ${
          desktopCollapsed ? 'w-16' : 'w-72'
        }`}
      >
        <div className="sticky top-16 h-[calc(100vh-4rem)]">
          {renderDrawerContent(desktopCollapsed, false)}
        </div>
      </aside>

      {/* Mobile / Tablet Slide-out Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`${portalLabel} menu`}
        >
          <div
            className="absolute inset-0 bg-black/55 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative h-full w-80 max-w-[86vw] border-r border-[var(--line)] shadow-2xl">
            {renderDrawerContent(false, true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="min-w-0 flex-1 flex flex-col">
        {/* Workspace Toolbar */}
        <div className="sticky top-16 z-20 border-b border-[var(--line)] bg-[var(--bg-header)] sm:backdrop-blur-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation drawer"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm border border-[var(--line-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] cursor-pointer lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
                <span>Menu</span>
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)] truncate">
                  <span>{portalLabel}</span>
                  <span aria-hidden="true">/</span>
                  <span className="text-[var(--accent-gold)] font-medium truncate">{pageTitle}</span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold leading-tight text-[var(--ink-primary)] truncate">
                  {pageTitle}
                </h1>
                {pageSubtitle && (
                  <p className="text-xs text-[var(--ink-muted)] truncate mt-0.5">{pageSubtitle}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                title="Quick Jump Command Palette (Ctrl+K)"
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-2.5 py-2 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <Command className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Quick Jump</span>
                <kbd className="hidden md:inline-block rounded-sm border border-[var(--line)] px-1 text-[10px] text-[var(--ink-muted)]">
                  Ctrl+K
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => setCompact((c) => !c)}
                title={compact ? 'Switch to comfortable spacing' : 'Switch to compact spacing'}
                aria-label="Toggle workspace density"
                className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-2 text-xs font-medium cursor-pointer whitespace-nowrap ${
                  compact
                    ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">{compact ? 'Compact' : 'Comfort'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShortcutsOpen(true)}
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
                className="outline-button inline-flex h-9 w-9 items-center justify-center rounded-sm cursor-pointer"
              >
                <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {toolbarActions}
              {onRefresh && (
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={onRefresh}
                  title="Refresh live data (R)"
                  className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Refresh</span>
                </button>
              )}
            </div>
          </div>
          {headerSlot && (
            <div className="border-t border-[var(--line)] px-4 py-2 sm:px-6 lg:px-8">
              {headerSlot}
            </div>
          )}
        </div>

        {/* Viewport Canvas */}
        <div
          data-density={compact ? 'compact' : 'comfort'}
          className={
            compact
              ? 'flex-1 px-3 py-4 sm:px-5 lg:px-6 space-y-4'
              : 'flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 space-y-6'
          }
        >
          {children}
        </div>
      </div>

      {/* Quick Jump Command Palette (Ctrl+K) */}
      {paletteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick Jump Command Palette"
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-20 backdrop-blur-[1px]"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-sm border border-[var(--line-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-[var(--line)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
              <input
                ref={paletteInputRef}
                type="text"
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                onKeyDown={handlePaletteKey}
                placeholder={`Jump anywhere in ${portalLabel}…`}
                className="flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                aria-label="Close quick jump"
                className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto py-1.5">
              {filteredPalette.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[var(--ink-muted)]">
                  No controls match “{paletteQuery}”.
                </div>
              ) : (
                filteredPalette.map((entry, idx) => {
                  const Icon = entry.icon;
                  const selected = idx === paletteIndex;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onMouseEnter={() => setPaletteIndex(idx)}
                      onClick={() => {
                        entry.run();
                        setPaletteOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-xs cursor-pointer ${
                        selected
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1 truncate">{entry.label}</span>
                      <span
                        className={`text-[10px] ${
                          selected ? 'text-[var(--accent-fg)]/80' : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {entry.section}
                        {entry.count !== undefined ? ` · ${entry.count}` : ''}
                      </span>
                      {selected && <CornerDownLeft className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex items-center justify-between border-t border-[var(--line)] bg-[var(--bg-subtle)] px-4 py-2 text-[10px] text-[var(--ink-muted)]">
              <span>↑↓ navigate · Enter open</span>
              <span>Esc close</span>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Modal */}
      {shortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard shortcuts"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 backdrop-blur-[1px]"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-sm border border-[var(--line-strong)] bg-[var(--bg-surface)] p-5 text-[var(--ink-primary)] shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">Keyboard Shortcuts</h2>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts"
                className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-[var(--line)] text-xs">
              {[
                { key: 'Ctrl + K', desc: 'Open Quick Jump palette' },
                { key: 'B', desc: 'Collapse / expand sidebar drawer' },
                { key: 'R', desc: 'Refresh live cloud data' },
                { key: '?', desc: 'Show keyboard shortcuts' },
                { key: 'Esc', desc: 'Close modal or drawer' },
              ].map((row) => (
                <div key={row.key} className="flex items-center justify-between py-2.5">
                  <span className="text-[var(--ink-secondary)]">{row.desc}</span>
                  <kbd className="rounded-sm border border-[var(--line-strong)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[10px] font-semibold">
                    {row.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
