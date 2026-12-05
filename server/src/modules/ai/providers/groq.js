// M4 Groq transport adapter for the lead's analyseSnapshot engine.
// provider.generate({ messages, tools, signal }) -> normalized response (analysis/contracts.js).
// One HTTP request per call: no retries, no repair, no fallback provider. The supplied signal
// is passed to fetch so the engine's deadline cancels the network request.
import { AppError } from '../../../shared/errors.js';
import { ERROR_CODES } from '../../../shared/enums.js';

export const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_RETRY_AFTER_MS = 10_000;
const MAX_RETRY_AFTER_MS = 5 * 60_000;

export function aiError(code, extra = {}) {
  const table = {
    [ERROR_CODES.AI_RATE_LIMITED]: [429, 'AI provider rate limit reached; try again shortly. Manual review remains available.'],
    [ERROR_CODES.AI_TIMEOUT]: [504, 'AI analysis timed out; manual review remains available.'],
    [ERROR_CODES.AI_INVALID_OUTPUT]: [503, 'AI returned an unsupported analysis; manual review remains available.'],
    [ERROR_CODES.AI_UNAVAILABLE]: [503, 'AI analysis is unavailable; manual review remains available.'],
    [ERROR_CODES.AI_DISABLED]: [503, 'AI analysis is not enabled; manual review remains available.']
  };
  const [statusCode, message] = table[code];
  return Object.assign(new AppError({ statusCode, code, message }), extra);
}

function retryAfterMs(headers) {
  const raw = headers?.get?.('retry-after');
  if (raw == null) return DEFAULT_RETRY_AFTER_MS;
  const seconds = Number(raw);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(raw) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? Math.min(Math.ceil(ms), MAX_RETRY_AFTER_MS) : DEFAULT_RETRY_AFTER_MS;
}

function toWireMessage(message) {
  if (message.role === 'assistant' && Array.isArray(message.toolCalls)) {
    return {
      role: 'assistant',
      content: null,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) }
      }))
    };
  }
  if (message.role === 'tool') return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
  return { role: message.role, content: message.content };
}

function toWireTool(tool) {
  return { type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.parameters } };
}

function usageOf(body) {
  const u = body?.usage;
  if (!u) return undefined;
  return { promptTokens: u.prompt_tokens ?? 0, completionTokens: u.completion_tokens ?? 0, totalTokens: u.total_tokens ?? 0 };
}

function fromWire(body) {
  const message = body?.choices?.[0]?.message;
  if (!message) throw aiError(ERROR_CODES.AI_INVALID_OUTPUT);
  const usage = usageOf(body);
  if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
    const toolCalls = message.tool_calls.map((call) => {
      let args;
      try {
        args = JSON.parse(call.function?.arguments ?? '');
      } catch {
        throw aiError(ERROR_CODES.AI_INVALID_OUTPUT);
      }
      if (!args || typeof args !== 'object' || Array.isArray(args)) throw aiError(ERROR_CODES.AI_INVALID_OUTPUT);
      return { id: call.id, name: call.function?.name, arguments: args };
    });
    return { type: 'tool_calls', toolCalls, ...(usage && { usage }) };
  }
  if (typeof message.content !== 'string' || message.content.length === 0) throw aiError(ERROR_CODES.AI_INVALID_OUTPUT);
  return { type: 'final', content: message.content, ...(usage && { usage }) };
}

async function errorFromResponse(response, signal) {
  if (response.status === 429) return aiError(ERROR_CODES.AI_RATE_LIMITED, { retryAfterMs: retryAfterMs(response.headers) });
  let body = null;
  try { body = await response.json(); } catch { /* body is not needed beyond the error code */ }
  if (signal?.aborted) return aiError(ERROR_CODES.AI_TIMEOUT);
  if (response.status === 400 && body?.error?.code === 'tool_use_failed') return aiError(ERROR_CODES.AI_INVALID_OUTPUT);
  return aiError(ERROR_CODES.AI_UNAVAILABLE);
}

/**
 * @param {{ apiKey: string, model: string, fetchImpl?: typeof fetch, url?: string, temperature?: number }} options
 */
export function createGroqProvider({ apiKey, model, fetchImpl = globalThis.fetch, url = GROQ_CHAT_COMPLETIONS_URL, temperature = 0 }) {
  if (!apiKey || !model) throw new TypeError('Groq provider needs an API key and a model id');
  return Object.freeze({
    id: 'groq',
    model,
    async generate({ messages, tools = [], signal }) {
      const body = { model, messages: messages.map(toWireMessage) };
      if (tools.length > 0) {
        // Groq rejects response_format json mode combined with tools.
        body.tools = tools.map(toWireTool);
        body.tool_choice = 'auto';
      }
      body.temperature = temperature;
      let response;
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(body),
          signal
        });
      } catch (error) {
        // Never propagate the original error: its message could echo request details.
        if (error?.name === 'AbortError' || signal?.aborted) throw aiError(ERROR_CODES.AI_TIMEOUT);
        throw aiError(ERROR_CODES.AI_UNAVAILABLE);
      }
      if (!response.ok) throw await errorFromResponse(response, signal);
      let payload;
      try {
        payload = await response.json();
      } catch (error) {
        if (error?.name === 'AbortError' || signal?.aborted) throw aiError(ERROR_CODES.AI_TIMEOUT);
        throw aiError(ERROR_CODES.AI_INVALID_OUTPUT);
      }
      return fromWire(payload);
    }
  });
}
