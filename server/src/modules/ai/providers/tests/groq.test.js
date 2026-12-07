import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createGroqProvider } from '../groq.js';
import { createProviderFromEnv } from '../index.js';
import { normalizedProviderResponseSchema } from '../../analysis/contracts.js';

const examples = JSON.parse(readFileSync(new URL('../fixtures/provider-generate-examples.json', import.meta.url), 'utf8'));
const KEY = 'test-key-not-real';

function fakeFetch(...replies) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    if (typeof reply === 'function') return reply(init);
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      headers: new Headers(reply.headers || {}),
      json: async () => reply.body,
      text: async () => JSON.stringify(reply.body)
    };
  };
  return { calls, fetchImpl };
}
const ok = (body) => ({ status: 200, body });
const signal = () => new AbortController().signal;

describe('Groq provider adapter: request mapping', () => {
  it('translates normalized messages and tools to the Groq wire format', async () => {
    const { calls, fetchImpl } = fakeFetch(ok(examples.responseMapping[0].groqWire));
    const provider = createGroqProvider({ apiKey: KEY, model: 'openai/gpt-oss-120b', fetchImpl });
    await provider.generate({ ...examples.requestMapping.normalized, signal: signal() });
    expect(calls[0].url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(calls[0].body).toEqual(examples.requestMapping.groqWire);
    expect(calls[0].init.headers.Authorization).toBe(`Bearer ${KEY}`);
  });

  it('omits tools, tool_choice and response_format when no tools are attached', async () => {
    const { calls, fetchImpl } = fakeFetch(ok(examples.responseMapping[1].groqWire));
    const provider = createGroqProvider({ apiKey: KEY, model: 'm', fetchImpl });
    await provider.generate({ messages: [{ role: 'user', content: 'hi' }], tools: [], signal: signal() });
    expect(calls[0].body).not.toHaveProperty('tools');
    expect(calls[0].body).not.toHaveProperty('tool_choice');
    expect(calls[0].body).not.toHaveProperty('response_format');
  });

  it('passes the caller signal to fetch so the engine deadline cancels the request', async () => {
    const { calls, fetchImpl } = fakeFetch(ok(examples.responseMapping[1].groqWire));
    const s = signal();
    await createGroqProvider({ apiKey: KEY, model: 'm', fetchImpl }).generate({ messages: [], tools: [], signal: s });
    expect(calls[0].init.signal).toBe(s);
  });
});

describe('Groq provider adapter: response mapping', () => {
  it.each(examples.responseMapping.map((r) => [r.name, r]))('%s maps to the normalized response', async (_, example) => {
    const { fetchImpl } = fakeFetch(ok(example.groqWire));
    const result = await createGroqProvider({ apiKey: KEY, model: 'm', fetchImpl }).generate({ messages: [], tools: [], signal: signal() });
    expect(result).toEqual(example.normalized);
    expect(normalizedProviderResponseSchema.safeParse(result).success).toBe(true);
  });

  it('rejects unparseable tool arguments and empty choices as AI_INVALID_OUTPUT', async () => {
    const badArgs = { choices: [{ message: { tool_calls: [{ id: 'c', type: 'function', function: { name: 'readEvidence', arguments: '{not json' } }] } }] };
    for (const body of [badArgs, { choices: [] }, { choices: [{ message: { content: null } }] }]) {
      const { fetchImpl } = fakeFetch(ok(body));
      await expect(createGroqProvider({ apiKey: KEY, model: 'm', fetchImpl }).generate({ messages: [], tools: [], signal: signal() }))
        .rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT', statusCode: 503 });
    }
  });
});

describe('Groq provider adapter: typed transport errors, no retries', () => {
  const run = async (...replies) => {
    const { calls, fetchImpl } = fakeFetch(...replies);
    const error = await createGroqProvider({ apiKey: KEY, model: 'm', fetchImpl })
      .generate({ messages: [], tools: [], signal: signal() }).catch((e) => e);
    return { error, calls };
  };

  it('429 maps to AI_RATE_LIMITED with retryAfterMs from Retry-After, in one request', async () => {
    const { error, calls } = await run({ status: 429, headers: { 'retry-after': '7' }, body: { error: { message: 'rate' } } });
    expect(error).toMatchObject({ statusCode: 429, code: 'AI_RATE_LIMITED', retryAfterMs: 7000 });
    expect(calls).toHaveLength(1);
  });

  it('429 without Retry-After still carries a bounded default', async () => {
    const { error } = await run({ status: 429, body: {} });
    expect(error.retryAfterMs).toBeGreaterThan(0);
  });

  it('abort maps to AI_TIMEOUT', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    expect((await run(abort)).error).toMatchObject({ statusCode: 504, code: 'AI_TIMEOUT' });
  });

  it('an abort while reading an error body is AI_TIMEOUT, not AI_UNAVAILABLE', async () => {
    const controller = new AbortController();
    const fetchImpl = async () => ({ ok: false, status: 500, headers: new Headers(), json: async () => { controller.abort(); throw Object.assign(new Error('aborted'), { name: 'AbortError' }); } });
    const error = await createGroqProvider({ apiKey: KEY, model: 'm', fetchImpl }).generate({ messages: [], tools: [], signal: controller.signal }).catch((e) => e);
    expect(error).toMatchObject({ statusCode: 504, code: 'AI_TIMEOUT' });
  });

  it('tool_use_failed maps to AI_INVALID_OUTPUT', async () => {
    const { error } = await run({ status: 400, body: { error: { code: 'tool_use_failed', message: 'json' } } });
    expect(error).toMatchObject({ statusCode: 503, code: 'AI_INVALID_OUTPUT' });
  });

  it.each([[401], [403], [500], [503]])('HTTP %i maps to AI_UNAVAILABLE', async (status) => {
    expect((await run({ status, body: { error: { message: 'x' } } })).error).toMatchObject({ statusCode: 503, code: 'AI_UNAVAILABLE' });
  });

  it('network failure maps to AI_UNAVAILABLE and never leaks the key', async () => {
    const { error } = await run(new TypeError(`fetch failed for ${KEY}`));
    expect(error).toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(JSON.stringify({ m: error.message, s: error.stack })).not.toContain(KEY);
  });
});

describe('createProviderFromEnv', () => {
  it('returns null (AI disabled) unless enabled with a key and a model', () => {
    expect(createProviderFromEnv({ aiEnabled: false, aiApiKey: KEY, aiModel: 'm', aiProvider: 'groq' })).toBeNull();
    expect(createProviderFromEnv({ aiEnabled: true, aiApiKey: '', aiModel: 'm', aiProvider: 'groq' })).toBeNull();
    expect(createProviderFromEnv({ aiEnabled: true, aiApiKey: KEY, aiModel: '', aiProvider: 'groq' })).toBeNull();
  });

  it('builds the Groq provider and rejects unsupported providers', () => {
    expect(createProviderFromEnv({ aiEnabled: true, aiApiKey: KEY, aiModel: 'm', aiProvider: 'groq' })).toMatchObject({ id: 'groq', model: 'm' });
    expect(() => createProviderFromEnv({ aiEnabled: true, aiApiKey: KEY, aiModel: 'm', aiProvider: 'other' })).toThrow(/Unsupported AI_PROVIDER/);
  });
});
