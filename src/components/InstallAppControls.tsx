import { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface PWAInstallButtonProps {
  variant?: 'header' | 'footer' | 'banner';
  className?: string;
}

export function PWAInstallButton({
  variant = 'header',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuideOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [guideOpen]);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) setGuideOpen(true);
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      {variant === 'banner' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`gold-button inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${className}`}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isInstallable ? 'Install Android App' : 'Get Android App'}</span>
        </button>
      ) : variant === 'footer' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`outline-button inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${className}`}
        >
          <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isInstallable ? 'Install Android App' : 'Install App'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Install Bandana's Android App"
          title="Install Bandana's App"
          className={`outline-button inline-flex h-9 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${className}`}
        >
          <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden xl:inline">{isInstallable ? 'Install App' : 'App'}</span>
        </button>
      )}

      {guideOpen && (
        <InstallGuideModal
          isIOS={isIOS}
          isInstallable={isInstallable}
          onInstall={install}
          onClose={() => setGuideOpen(false)}
        />
      )}
    </>
  );
}

interface InstallGuideModalProps {
  isIOS: boolean;
  isInstallable: boolean;
  onInstall: () => Promise<boolean>;
  onClose: () => void;
}

export function InstallGuideModal({
  isIOS,
  isInstallable,
  onInstall,
  onClose,
}: InstallGuideModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install Bandana's App"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-xl sm:rounded-sm border border-[var(--line-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--bg-subtle)] px-5 py-4">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="Bandana's app icon"
              className="h-10 w-10 rounded-lg border border-[var(--line-strong)] object-cover"
            />
            <div>
              <h2 className="font-display text-lg font-semibold leading-tight text-[var(--ink-primary)]">
                Bandana's® App
              </h2>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Fast standalone app · Offline ready
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install guide"
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm text-[var(--ink-secondary)]">
          {isInstallable ? (
            <div className="space-y-3">
              <p>
                Install <strong>Bandana's® Agarbatti</strong> directly to your phone's home
                screen for full-screen shopping, faster loading, and instant order tracking.
              </p>
              <button
                type="button"
                onClick={async () => {
                  await onInstall();
                  onClose();
                }}
                className="gold-button w-full inline-flex items-center justify-center gap-2 rounded-sm py-3 text-sm font-semibold cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Install Now</span>
              </button>
            </div>
          ) : isIOS ? (
            <ol className="space-y-2.5 list-decimal list-inside leading-relaxed">
              <li>
                Open this page in <strong>Safari</strong> on your iPhone or iPad.
              </li>
              <li>
                Tap the <strong>Share</strong> icon in the toolbar.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
              </li>
            </ol>
          ) : (
            <div className="space-y-3">
              <p className="font-medium text-[var(--ink-primary)]">
                Install on Android (no Play Store needed):
              </p>
              <ol className="space-y-2.5 list-decimal list-inside leading-relaxed">
                <li>
                  Open this store in <strong>Google Chrome</strong> on your Android phone.
                </li>
                <li>
                  Tap the <strong>⋮ Menu</strong> button in the top-right corner.
                </li>
                <li>
                  Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>, then
                  confirm <strong>Install</strong>.
                </li>
              </ol>
              <p className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-muted)]">
                Long-press the Bandana's® icon on your Android home screen for quick shortcuts to
                Shop, Track Order, Staff Panel, and Admin Panel.
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="outline-button w-full rounded-sm py-2.5 text-xs font-medium cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-4 right-4 z-[75] mx-auto flex max-w-sm items-center justify-center gap-2 rounded-sm border border-[#e6cb91]/40 bg-[#200410] px-4 py-2 text-xs font-medium text-[#fff7ec] shadow-xl md:bottom-4 md:right-auto print:hidden"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#e6cb91]" aria-hidden="true" />
      <span>Offline mode — showing saved catalog</span>
    </div>
  );
}
