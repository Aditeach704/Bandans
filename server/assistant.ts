import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { LanguageCode, Product } from '../src/types.ts';
import {
  buildAssistantSystemInstruction,
  extractPinCodes,
  GEMINI_OVERFLOW_MODEL,
  GEMMA_FALLBACK_MODEL,
  GEMMA_PRIMARY_MODEL,
  isRetryableAssistantError,
  MAX_MESSAGE_CHARS,
  sanitizeAssistantHistory,
} from '../src/utils/assistantLogic.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export function isAssistantConfigured(): boolean {
  return Boolean(String(process.env.GEMINI_API_KEY || '').trim());
}

// Simple in-memory per-IP rate limiter (25 requests / minute)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 25;
const ipHits = new Map<string, number[]>();

export function checkAssistantRateLimit(ip: string): boolean {
  const now = Date.now();
  const key = ip || 'unknown';
  const prev = (ipHits.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQUESTS) {
    ipHits.set(key, prev);
    return false;
  }
  prev.push(now);
  ipHits.set(key, prev);
  if (ipHits.size > 1000) {
    for (const [k, list] of ipHits) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) ipHits.delete(k);
    }
  }
  return true;
}

function buildGenerateContents(
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
  latestMessage: string
) {
  return [
    ...history.map((turn) => ({
      role: turn.role === 'assistant' ? ('model' as const) : ('user' as const),
      parts: [{ text: turn.text }],
    })),
    {
      role: 'user' as const,
      parts: [{ text: latestMessage }],
    },
  ];
}

function buildInteractionInput(
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
  latestMessage: string
) {
  if (history.length === 0) return latestMessage;
  return [
    ...history.map((turn) =>
      turn.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.text }] }
        : { type: 'model_output' as const, content: [{ type: 'text' as const, text: turn.text }] }
    ),
    { type: 'user_input' as const, content: [{ type: 'text' as const, text: latestMessage }] },
  ];
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('Assistant request timed out. Please try again.') as Error & {
        status?: number;
      };
      err.status = 504;
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export interface AssistantReplyResult {
  reply: string;
  model: string;
}

export async function runGemmaAssistant(input: {
  message: string;
  history: unknown;
  lang?: unknown;
  products: Product[];
}): Promise<AssistantReplyResult> {
  const ai = getGeminiClient();
  if (!ai) {
    const err = new Error(
      'AI assistant is not configured right now. Please check the API key in Settings > Secrets.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const message = String(input.message || '').trim().slice(0, MAX_MESSAGE_CHARS);
  if (!message) {
    const err = new Error('Please type a question first.') as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const lang: LanguageCode =
    input.lang === 'bn' || input.lang === 'hi' ? input.lang : 'en';
  const history = sanitizeAssistantHistory(input.history);
  const pinCodes = extractPinCodes(message);

  const systemInstruction = buildAssistantSystemInstruction({
    lang,
    products: input.products,
    pinCodes,
  });
  const contents = buildGenerateContents(history, message);

  // 1) Try Gemma 4 models first via native generateContent with ThinkingLevel.MINIMAL.
  // Short per-attempt timeouts ensure transient 503/latency spikes fail over immediately.
  const gemmaModels: Array<{ model: string; timeoutMs: number }> = [
    { model: GEMMA_PRIMARY_MODEL, timeoutMs: 8_000 },
    { model: GEMMA_FALLBACK_MODEL, timeoutMs: 8_000 },
  ];

  let lastError: unknown;
  let shouldFallbackToGemini = false;

  for (const attempt of gemmaModels) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        }),
        attempt.timeoutMs
      );
      const reply = String(response.text || '').trim();
      if (reply) {
        return { reply, model: attempt.model };
      }
      shouldFallbackToGemini = true;
    } catch (err) {
      lastError = err;
      if (!isRetryableAssistantError(err)) {
        break;
      }
      shouldFallbackToGemini = true;
    }
  }

  // 2) If both Gemma 4 models hit transient high-demand 503/timeout, seamlessly answer
  // using Gemini 3.5 Flash Lite via the Interactions API (transparently reports model name).
  if (shouldFallbackToGemini) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: GEMINI_OVERFLOW_MODEL,
          input: buildInteractionInput(history, message),
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
        14_000
      );
      const reply = String(interaction.output_text || '').trim();
      if (reply) {
        return { reply, model: GEMINI_OVERFLOW_MODEL };
      }
    } catch (err) {
      lastError = err;
    }
  }

  throw mapUpstreamError(lastError);
}

function mapUpstreamError(err: unknown): Error & { status?: number } {
  const raw = err as { status?: number; message?: string } | undefined;
  const status = Number(raw?.status) || 502;
  const msg = String(raw?.message || '');

  if (status === 400 && msg.includes('API_KEY')) {
    const out = new Error(
      'The Gemini API key appears invalid. Please check it in Settings > Secrets.'
    ) as Error & { status?: number };
    out.status = 400;
    return out;
  }
  if (status === 403) {
    const out = new Error(
      'Permission denied for the Gemini API key. Please check Settings > Secrets.'
    ) as Error & { status?: number };
    out.status = 403;
    return out;
  }
  if (status === 429) {
    const out = new Error(
      'The AI assistant is busy right now (rate limit reached). Please wait a few seconds and try again.'
    ) as Error & { status?: number };
    out.status = 429;
    return out;
  }
  if (
    status === 503 ||
    status === 504 ||
    msg.toLowerCase().includes('high demand') ||
    msg.toLowerCase().includes('timed out')
  ) {
    const out = new Error(
      'The AI assistant is temporarily busy. Please tap Retry in a moment.'
    ) as Error & { status?: number };
    out.status = status === 504 ? 504 : 503;
    return out;
  }

  const out = new Error(
    msg && msg.length < 180
      ? `Assistant error: ${msg}`
      : 'Could not reach the AI assistant right now. Please try again.'
  ) as Error & { status?: number };
  out.status = status >= 400 && status < 600 ? status : 502;
  return out;
}
