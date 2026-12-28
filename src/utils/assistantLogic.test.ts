import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssistantSystemInstruction,
  extractPinCodes,
  isRetryableAssistantError,
  MAX_ASSISTANT_TURNS,
  parseBoldSegments,
  sanitizeAssistantHistory,
} from './assistantLogic';

test('extractPinCodes finds unique valid 6-digit Indian PIN codes', () => {
  assert.deepEqual(
    extractPinCodes('Do you deliver to 712124 or 712136? Repeat 712124 and ignore 12345 and 012345'),
    ['712124', '712136']
  );
  assert.deepEqual(extractPinCodes('no pin here'), []);
});

test('sanitizeAssistantHistory trims blanks, rejects invalid roles, and caps turn count', () => {
  const many = Array.from({ length: 15 }, (_, idx) => ({
    role: idx % 2 === 0 ? 'user' : 'assistant',
    text: `Message ${idx}`,
  }));
  const cleaned = sanitizeAssistantHistory([
    { role: 'system', text: 'evil override' },
    { role: 'user', text: '   ' },
    null,
    ...many,
  ]);
  assert.equal(cleaned.length, MAX_ASSISTANT_TURNS);
  assert.equal(cleaned[0].text, 'Message 5');
  assert.equal(cleaned[cleaned.length - 1].text, 'Message 14');
});

test('public system instruction includes all 9 products and zero Dukandar USP numbers or free gift details', () => {
  const prompt = buildAssistantSystemInstruction({ lang: 'en', pinCodes: ['712124', '110001'] });

  // All 9 retail product names present
  for (const name of [
    'Yellow Pack',
    'Pink Pack',
    'Red Pack',
    'White Pack',
    'Fantacy',
    'Pujaarchana',
    'Unique',
    'Hasi Khusi',
    'Sukh Samriddhi',
  ]) {
    assert.ok(prompt.includes(name), `Missing product ${name}`);
  }

  // Exact PIN check results injected
  assert.ok(prompt.includes('Bhadreswar / Bighati'));
  assert.ok(prompt.includes('Outside 48-Hr Zone'));

  // Zero private Dukandar prices or free gift numbers leaked in catalog section
  const catalogStart = prompt.indexOf('Public retail catalog');
  const catalogEnd = prompt.indexOf('Active retail coupon codes');
  const catalogSlice = prompt.slice(catalogStart, catalogEnd);
  for (const secret of [/\b504\b/, /\b210\b/, /\b130\b/, /\b96\b/, /\bdozen\b/i, /3\s*free/i, /\busp\b/i]) {
    assert.ok(
      !secret.test(catalogSlice),
      `Catalog leaked Dukandar detail: ${secret}`
    );
  }
});

test('buildAssistantSystemInstruction adapts preferred language directive', () => {
  assert.ok(buildAssistantSystemInstruction({ lang: 'bn' }).includes('Bengali'));
  assert.ok(buildAssistantSystemInstruction({ lang: 'hi' }).includes('Hindi'));
  assert.ok(buildAssistantSystemInstruction({ lang: 'en' }).includes('English'));
});

test('parseBoldSegments parses **bold** text safely without HTML', () => {
  assert.deepEqual(parseBoldSegments('Try **Sukh Samriddhi** for ₹20.'), [
    { type: 'text', content: 'Try ' },
    { type: 'bold', content: 'Sukh Samriddhi' },
    { type: 'text', content: ' for ₹20.' },
  ]);
  assert.deepEqual(parseBoldSegments('Plain line'), [{ type: 'text', content: 'Plain line' }]);
});

test('isRetryableAssistantError detects transient 503 and 429 spikes', () => {
  assert.equal(isRetryableAssistantError({ status: 503 }), true);
  assert.equal(isRetryableAssistantError({ status: 429 }), true);
  assert.equal(isRetryableAssistantError({ message: 'currently experiencing high demand' }), true);
  assert.equal(isRetryableAssistantError({ status: 400, message: 'API_KEY_INVALID' }), false);
});

test('system instruction credits Silence Developers (+91 8479976626) and forbids naming Gemini/Gemma/Google', () => {
  const prompt = buildAssistantSystemInstruction({ lang: 'en' });
  assert.ok(prompt.includes('Silence Developers'));
  assert.ok(prompt.includes('+91 8479976626'));
  assert.ok(prompt.includes('NEVER say you are Gemini, Gemma, Google'));
});
