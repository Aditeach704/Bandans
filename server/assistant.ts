import { GoogleGenAI } from '@google/genai';
import type { LanguageCode, Product } from '../src/types.ts';
import {
  buildAssistantSystemInstruction,
  extractPinCodes,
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

// Simple in-memory per-IP rate limiter (20 requests / minute)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;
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

function buildConversationInput(
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
  latestMessage: string
) {
  if (history.length === 0) {
    return latestMessage;
  }
  return [
    ...history.map((turn) =>
      turn.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.text }] }
        : { type: 'model_output' as const, content: [{ type: 'text' as const, text: turn.text }] }
    ),
    { type: 'user_input' as const, content: [{ type: 'text' as const, text: latestMessage }] },
  ];
}

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  let combined = '';
  for (const step of interaction.steps || []) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const part of step.content) {
        if (part.type === 'text' && part.text) combined += part.text;
      }
    }
  }
  return combined.trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  const conversationInput = buildConversationInput(history, message);

  // Strictly use Gemma models via Gemini Interactions API, retrying briefly on 503/429
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: GEMMA_PRIMARY_MODEL, delayMs: 0 },
    { model: GEMMA_PRIMARY_MODEL, delayMs: 700 },
    { model: GEMMA_FALLBACK_MODEL, delayMs: 500 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) await sleep(attempt.delayMs);
    try {
      const interaction = await ai.interactions.create({
        model: attempt.model,
        input: conversationInput,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      const reply = extractInteractionText(interaction);
      if (reply) {
        return { reply, model: attempt.model };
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
  if (status === 503 || msg.toLowerCase().includes('high demand')) {
    const out = new Error(
      'Gemma is temporarily experiencing high demand. Please tap Retry in a moment.'
    ) as Error & { status?: number };
    out.status = 503;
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
