import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Loader2, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import type { LanguageCode, Product } from '../types';
import {
  type AssistantMessage,
  buildLocalStoreReply,
  DEVELOPER_CREDIT,
  DEVELOPER_PHONE,
  isStaticMethodNotAllowed,
  MAX_MESSAGE_CHARS,
  parseBoldSegments,
} from '../utils/assistantLogic';

interface GeminiAssistantWidgetProps {
  lang: LanguageCode;
  hidden?: boolean;
  products?: Product[];
}

interface CopyBundle {
  launcher: string;
  title: string;
  subtitle: string;
  welcome: string;
  placeholder: string;
  thinking: string;
  clearLabel: string;
  closeLabel: string;
  sendLabel: string;
  retryLabel: string;
  starters: string[];
}

const COPY: Record<LanguageCode, CopyBundle> = {
  en: {
    launcher: 'Ask AI',
    title: "Bandana's® AI",
    subtitle: `Made by ${DEVELOPER_CREDIT} · ${DEVELOPER_PHONE}`,
    welcome:
      'Namaskar! Ask me about our 9 agarbatti & dhoop products, retail prices, Bhadreswar 48-hour delivery, PIN codes, or order tracking.',
    placeholder: 'Ask about products, prices, or PIN…',
    thinking: 'Thinking…',
    clearLabel: 'Clear chat',
    closeLabel: 'Close AI assistant',
    sendLabel: 'Send message',
    retryLabel: 'Retry',
    starters: [
      'Prices of all 9 products',
      'Check 48-hr delivery for 712124',
      'Best incense for daily puja?',
      'How do I track my order?',
    ],
  },
  bn: {
    launcher: 'AI সহায়ক',
    title: "Bandana's® AI",
    subtitle: `Made by ${DEVELOPER_CREDIT} · ${DEVELOPER_PHONE}`,
    welcome:
      'নমস্কার! আমাদের ৯টি ধূপকাঠি ও ধুপের দাম, ভদ্রেশ্বর ৪৮ ঘণ্টায় ডেলিভারি, পিন কোড বা অর্ডার ট্র্যাকিং সম্পর্কে জিজ্ঞাসা করুন।',
    placeholder: 'পণ্য, দাম বা পিন কোড লিখুন…',
    thinking: 'উত্তর লিখছে…',
    clearLabel: 'চ্যাট মুছুন',
    closeLabel: 'AI সহায়ক বন্ধ করুন',
    sendLabel: 'বার্তা পাঠান',
    retryLabel: 'আবার চেষ্টা করুন',
    starters: [
      'সব ৯টি পণ্যের দাম বলুন',
      '৭১২১২৪ পিন-এ ডেলিভারি আছে?',
      'প্রতিদিনের পূজার জন্য কোনটি ভালো?',
      'অর্ডার ট্র্যাক করব কীভাবে?',
    ],
  },
  hi: {
    launcher: 'AI सहायक',
    title: "Bandana's® AI",
    subtitle: `Made by ${DEVELOPER_CREDIT} · ${DEVELOPER_PHONE}`,
    welcome:
      'नमस्कार! हमारे 9 अगरबत्ती व धूप उत्पादों, कीमत, भद्रेश्वर 48-घंटे डिलीवरी, पिन कोड या ऑर्डर ट्रैकिंग के बारे में पूछें।',
    placeholder: 'उत्पाद, कीमत या पिन पूछें…',
    thinking: 'जवाब लिख रहा है…',
    clearLabel: 'चैट साफ़ करें',
    closeLabel: 'AI सहायक बंद करें',
    sendLabel: 'संदेश भेजें',
    retryLabel: 'फिर कोशिश करें',
    starters: [
      'सभी 9 उत्पादों की कीमत बताएं',
      '712124 में 48-घंटे डिलीवरी है?',
      'रोज़ की पूजा के लिए कौन सी अच्छी है?',
      'ऑर्डर ट्रैक कैसे करें?',
    ],
  },
};

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 leading-relaxed break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" aria-hidden="true" />;
        const isBullet = /^[-*•]\s+/.test(line);
        const content = isBullet ? line.replace(/^[-*•]\s+/, '') : line;
        const segments = parseBoldSegments(content);
        const rendered = segments.map((seg, sIdx) =>
          seg.type === 'bold' ? (
            <strong key={sIdx} className="font-semibold">
              {seg.content}
            </strong>
          ) : (
            <span key={sIdx}>{seg.content}</span>
          )
        );
        if (isBullet) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span
                className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">{rendered}</span>
            </div>
          );
        }
        return <p key={idx}>{rendered}</p>;
      })}
    </div>
  );
}

export function GeminiAssistantWidget({ lang, hidden = false, products }: GeminiAssistantWidgetProps) {
  const t = COPY[lang] || COPY.en;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (hidden && open) {
      setOpen(false);
    }
  }, [hidden, open]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, loading, error, open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const sendMessage = async (rawText: string, appendUserMessage = true) => {
    const prompt = rawText.trim().slice(0, MAX_MESSAGE_CHARS);
    if (!prompt || loading) return;

    const historyBefore = appendUserMessage ? messages : messages.slice(0, -1);
    if (appendUserMessage) {
      setMessages((prev) => [...prev, { role: 'user', text: prompt }]);
    }
    setInput('');
    setError('');
    setLastFailedPrompt('');
    setLoading(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 55_000);

    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'BandanaApp',
        },
        body: JSON.stringify({
          message: prompt,
          history: historyBefore,
          lang,
        }),
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = isJson
        ? ((await res.json().catch(() => ({}))) as {
            reply?: string;
            model?: string;
            error?: string;
          })
        : {};

      if (!res.ok) {
        if (isStaticMethodNotAllowed(res.status, isJson)) {
          const fallbackReply = buildLocalStoreReply({
            message: prompt,
            lang,
            products,
          });
          setMessages((prev) => [...prev, { role: 'assistant', text: fallbackReply }]);
          return;
        }
        if (res.status === 502 || res.status === 504) {
          throw new Error(
            'The assistant took too long to respond or the server is restarting. Please tap Retry.'
          );
        }
        throw new Error(
          data.error || `Assistant request failed (HTTP ${res.status}). Please tap Retry.`
        );
      }

      if (!isJson || !data.reply) {
        throw new Error(
          'Received an unexpected response from the AI assistant server. Please tap Retry.'
        );
      }

      setMessages((prev) => [...prev, { role: 'assistant', text: data.reply! }]);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (timedOut) {
          setError('The assistant is taking longer than usual. Please tap Retry in a moment.');
          setLastFailedPrompt(prompt);
        }
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not reach the AI assistant right now. Please try again.';
      setError(msg);
      setLastFailedPrompt(prompt);
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input, true);
  };

  const handleClear = () => {
    abortRef.current?.abort();
    setLoading(false);
    setMessages([]);
    setError('');
    setLastFailedPrompt('');
    inputRef.current?.focus();
  };

  if (hidden) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-3 print:hidden sm:bottom-5 sm:right-5"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="Bandana's AI Assistant — Made by Silence Developers"
          data-testid="gemini-assistant-panel"
          className="flex h-[min(520px,calc(100vh-6rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border border-[var(--line-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xl animate-modal-pop"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--bg-subtle)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm"
                aria-hidden="true"
              >
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate font-display text-lg font-semibold leading-tight text-[var(--ink-primary)]">
                  {t.title}
                </h2>
                <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                  Made by {DEVELOPER_CREDIT} ·{' '}
                  <a
                    href="tel:+918479976626"
                    className="whitespace-nowrap underline decoration-[var(--line-strong)] underline-offset-2 hover:text-[var(--ink-primary)]"
                  >
                    {DEVELOPER_PHONE}
                  </a>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label={t.clearLabel}
                  title={t.clearLabel}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t.closeLabel}
                title={t.closeLabel}
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3 text-xs">
            <div className="rounded-md border border-[var(--line)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[var(--ink-secondary)] leading-relaxed">
              {t.welcome}
            </div>

            {messages.length === 0 && (
              <div className="space-y-1.5 pt-1">
                {t.starters.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => void sendMessage(starter, true)}
                    disabled={loading}
                    className="block w-full rounded-sm border border-[var(--line)] bg-[var(--bg-page)] px-3 py-2 text-left text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-gold-bg)] disabled:opacity-50 cursor-pointer"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            )}

            {messages.map((msg, idx) =>
              msg.role === 'user' ? (
                <div key={idx} className="flex justify-end animate-rise-in">
                  <div className="max-w-[85%] rounded-md bg-[var(--accent)] px-3.5 py-2 text-[var(--accent-fg)] leading-relaxed break-words shadow-sm">
                    {msg.text}
                  </div>
                </div>
              ) : (
                <div key={idx} className="flex justify-start animate-rise-in">
                  <div className="max-w-[90%] rounded-md border border-[var(--line)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[var(--ink-primary)]">
                    {renderFormattedText(msg.text)}
                  </div>
                </div>
              )
            )}

            {loading && (
              <div
                className="flex items-center gap-2 rounded-md border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-[var(--ink-muted)]"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" aria-hidden="true" />
                <span>{t.thinking}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-md border border-[var(--danger-line)] bg-[var(--danger-bg)] px-3 py-2.5 text-[var(--danger)] space-y-2"
              >
                <p className="leading-snug">{error}</p>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => void sendMessage(lastFailedPrompt, false)}
                    className="inline-flex items-center gap-1 rounded-sm border border-[var(--danger-line)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--danger)] hover:opacity-90 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>{t.retryLabel}</span>
                  </button>
                )}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Input composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2.5"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={MAX_MESSAGE_CHARS}
              placeholder={t.placeholder}
              aria-label={t.placeholder}
              disabled={loading}
              className="field-input flex-1 rounded-sm px-3 py-2 text-xs disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label={t.sendLabel}
              className="gold-button inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-sm cursor-pointer"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </form>
        </section>
      )}

      {/* Floating Bottom-Right Launcher */}
      <div className="relative">
        {!open && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] animate-launcher-glow"
          />
        )}
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={open ? t.closeLabel : "Open Bandana's AI Assistant — Made by Silence Developers"}
          aria-expanded={open}
          data-testid="gemini-assistant-launcher"
          className="gold-button relative inline-flex h-12 items-center gap-2 rounded-full border border-[var(--line-strong)] px-4 shadow-xl cursor-pointer transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98]"
        >
          {open ? (
            <X key="close" className="h-5 w-5 animate-icon-spin-in" aria-hidden="true" />
          ) : (
            <>
              <Sparkles key="sparkle" className="h-4 w-4 animate-icon-spin-in" aria-hidden="true" />
              <span className="text-xs font-semibold tracking-wide whitespace-nowrap">
                {t.launcher}
              </span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
