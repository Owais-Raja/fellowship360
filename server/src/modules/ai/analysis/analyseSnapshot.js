import { AI_AUDIENCE } from '../../../shared/enums.js';
import { AppError } from '../../../shared/errors.js';
import { aiReportContentSchema, normalizedProviderResponseSchema, DEFAULT_AI_LIMITS, PROMPT_VERSIONS } from './contracts.js';
import { analysisTools, createSnapshotTools, invalidOutput } from './tools.js';
import { buildAnalysisMessages } from '../prompts/index.js';

const timeoutError = () => new AppError({ statusCode: 504, code: 'AI_TIMEOUT', message: 'AI analysis timed out; manual review remains available.' });
const unavailable = () => new AppError({ statusCode: 503, code: 'AI_UNAVAILABLE', message: 'AI analysis is unavailable; manual review remains available.' });
const checkAbort = (signal) => { if (signal?.aborted) throw timeoutError(); };

function resolveLimits(limits) {
  return Object.fromEntries(Object.entries(DEFAULT_AI_LIMITS).map(([key, ceiling]) => {
    const requested = limits?.[key] ?? ceiling;
    if (!Number.isInteger(requested) || requested < 1) throw invalidOutput();
    return [key, Math.min(requested, ceiling)];
  }));
}

// Stop waiting even if a faulty provider ignores cancellation. The adapter must
// still honor the passed signal to cancel its underlying network request.
function generate(provider, request) {
  return new Promise((resolve, reject) => {
    const { signal } = request;
    const abort = () => reject(timeoutError());
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) { signal.removeEventListener('abort', abort); return abort(); }
    Promise.resolve().then(() => { checkAbort(signal); return provider.generate(request); }).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort));
  });
}

function parseContent(content, snapshot, audience) {
  let value = content;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { throw invalidOutput(); }
  }
  const result = aiReportContentSchema.safeParse(value);
  if (!result.success) throw invalidOutput();
  const report = result.data;
  if (audience === AI_AUDIENCE.APPLICANT && report.correctionDrafts.length) throw invalidOutput();
  const evidenceIds = new Set(snapshot.evidence.map(({ id }) => id));
  for (const item of [...report.findings, ...report.correctionDrafts]) {
    if (item.evidenceIds.some((id) => !evidenceIds.has(id)) ||
        (item.target.field && !snapshot.allowedTargets.fields.includes(item.target.field)) ||
        (item.target.documentId && !snapshot.allowedTargets.documentIds.includes(item.target.documentId))) throw invalidOutput();
  }
  return report;
}

/** Lead-owned orchestration; provider transport and authorization belong to Member 3. */
export async function analyseSnapshot({ snapshot, audience, provider, signal, limits }) {
  checkAbort(signal);
  if (!Object.values(AI_AUDIENCE).includes(audience) || !snapshot ||
      !Array.isArray(snapshot.evidence) || !Array.isArray(snapshot.ruleChecks) ||
      !Array.isArray(snapshot.allowedTargets?.fields) || !Array.isArray(snapshot.allowedTargets?.documentIds)) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'A supported audience and authorized snapshot are required.' });
  }
  if (typeof provider?.generate !== 'function') throw unavailable();
  const budgets = resolveLimits(limits);
  const expiresAt = performance.now() + budgets.timeoutMs;
  // Freeze the source in time; later mutations by the caller must not widen access.
  const source = structuredClone(snapshot);
  const readTool = createSnapshotTools(source);
  const deadline = new AbortController();
  const runSignal = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
  const timer = setTimeout(() => deadline.abort(), budgets.timeoutMs);
  const checkDeadline = () => {
    if (performance.now() >= expiresAt) deadline.abort();
    checkAbort(runSignal);
  };
  const messages = buildAnalysisMessages(source, audience);
  const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  const toolTrace = [];
  const callIds = new Set();
  let rounds = 0;
  let invocations = 0;
  try {
    for (let modelCalls = 0; modelCalls < budgets.maxModelCalls; modelCalls += 1) {
      checkDeadline();
      let raw;
      try {
        raw = await generate(provider, { messages: structuredClone(messages), tools: structuredClone(analysisTools), signal: runSignal });
      } catch (error) {
        checkDeadline();
        if (error instanceof AppError && ['AI_RATE_LIMITED', 'AI_TIMEOUT', 'AI_UNAVAILABLE'].includes(error.code)) throw error;
        throw unavailable();
      }
      checkDeadline();
      const parsed = normalizedProviderResponseSchema.safeParse(raw);
      if (!parsed.success) throw invalidOutput();
      const response = parsed.data;
      for (const key of Object.keys(usage)) usage[key] += response.usage?.[key] ?? 0;
      if (response.type === 'final') {
        if (response.toolCalls?.length) throw invalidOutput();
        const report = parseContent(response.content, source, audience);
        checkDeadline();
        return { ...report, promptVersion: PROMPT_VERSIONS[audience], usage, toolTrace };
      }
      const calls = response.toolCalls;
      if (!calls?.length || response.content !== undefined) throw invalidOutput();
      if (rounds >= budgets.maxToolRounds || invocations + calls.length > budgets.maxToolInvocations || modelCalls + 1 >= budgets.maxModelCalls) throw unavailable();
      rounds += 1;
      invocations += calls.length;
      // Validate the whole batch before adding any results to the conversation.
      const results = calls.map((call) => {
        checkDeadline();
        if (callIds.has(call.id)) throw invalidOutput();
        callIds.add(call.id);
        return readTool(call);
      });
      messages.push({ role: 'assistant', toolCalls: calls });
      calls.forEach((call, index) => {
        messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: JSON.stringify(results[index].data) });
        toolTrace.push(results[index].trace);
      });
    }
    throw unavailable();
  } finally {
    clearTimeout(timer);
  }
}
