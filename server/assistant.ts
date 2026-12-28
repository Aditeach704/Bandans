import { GoogleGenAI } from '@google/genai';
import type { LanguageCode, Product } from '../src/types.ts';
import {
  ASSISTANT_MODEL,
  buildAssistantSystemInstruction,
  extractPinCodes,
  isRetryableAssistantError,
  MAX_MESSAGE_CHARS,
  sanitizeAssistantHistory,
} from '../src/utils/assistantLogic.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getAiClient(): GoogleGenAI | null {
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
}

export async function runStoreAssistant(input: {
  message: string;
  history: unknown;
  lang?: unknown;
  products: Product[];
}): Promise<AssistantReplyResult> {
  const ai = getAiClient();
  if (!ai) {
    const err = new Error(
      'AI assistant is not configured right now. Please check Settings > Secrets.'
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
  const interactionInput = buildInteractionInput(history, message);

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) await sleep(500);
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: ASSISTANT_MODEL,
          input: interactionInput,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
        18_000
      );
      const reply = String(interaction.output_text || '').trim();
      if (reply) {
        return { reply };
      }
      lastError = new Error('The assistant returned an empty response. Please try again.');
    } catch (err) {
      lastError = err;
      if (!isRetryableAssistantError(err)) {
        break;
      }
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
      'The AI assistant API key appears invalid. Please check Settings > Secrets.'
    ) as Error & { status?: number };
    out.status = 400;
    return out;
  }
  if (status === 403) {
    const out = new Error(
      'Permission denied for the AI assistant API key. Please check Settings > Secrets.'
    ) as Error & { status?: number };
    out.status = 403;
    return out;
  }
  if (status === 429) {
    const out = new Error(
      'The AI assistant is busy right now. Please wait a few seconds and try again.'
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
    'Could not reach the AI assistant right now. Please try again.'
  ) as Error & { status?: number };
  out.status = status >= 400 && status < 600 ? status : 502;
  return out;
}
