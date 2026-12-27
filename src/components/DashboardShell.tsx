import { useEffect, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Menu, PanelLeftClose, PanelLeftOpen, RefreshCw, X } from 'lucide-react';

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
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
            title={collapsed ? 'Expand drawer' : 'Collapse drawer'}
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

      {/* Navigation Groups */}
      <nav
        aria-label={`${portalLabel} navigation`}
        className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4"
      >
        {groups.map((group) => (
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
                      collapsed ? 'justify-center px-2 py-2.5' : 'px-2.5 py-2.5'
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
        ))}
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
        className={`hidden lg:block shrink-0 border-r border-[var(--line)] transition-all duration-200 ${
          desktopCollapsed ? 'w-16' : 'w-72'
        }`}
      >
        <div className="sticky top-16 h-[calc(100vh-4rem)]">
          {renderDrawerContent(desktopCollapsed, false)}
        </div>
      </aside>

      {/* Mobile / Tablet Slide-out Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={`${portalLabel} menu`}>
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
        <div className="sticky top-16 z-20 border-b border-[var(--line)] bg-[var(--bg-header)] backdrop-blur-md">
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
              {toolbarActions}
              {onRefresh && (
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={onRefresh}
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
        <div className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 space-y-6">{children}</div>
      </div>
    </div>
  );
}
