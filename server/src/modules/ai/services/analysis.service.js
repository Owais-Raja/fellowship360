// M4 AI analysis infrastructure around the lead's analyseSnapshot engine.
// Owns: authorization, audience derivation, lifecycle/revision checks, snapshot + fingerprint,
// cache, duplicate-run coalescing, global concurrency, rate-limit cooldown, total deadline,
// source recheck before persisting, and the stored report. The engine owns prompts, tools,
// budgets and report validation. Nothing here writes application, document, eligibility,
// deficiency or decision state.
import { randomUUID } from 'node:crypto';
import { AI_AUDIENCE, AI_STATUS, APPLICATION_STATUS, ERROR_CODES, ROLES } from '../../../shared/enums.js';
import { AppError, createConflictError, createForbiddenError, createNotFoundError } from '../../../shared/errors.js';
import { assertEntityAccess } from '../../auth/access.js';
import { analyseSnapshot } from '../analysis/analyseSnapshot.js';
import { PROMPT_VERSIONS } from '../analysis/contracts.js';
import { buildSnapshot } from '../snapshots/buildSnapshot.js';
import { fingerprintSnapshot } from '../snapshots/fingerprint.js';
import { aiError } from '../providers/index.js';

const ALLOWED_STATES = Object.freeze({
  [AI_AUDIENCE.APPLICANT]: [APPLICATION_STATUS.DRAFT, APPLICATION_STATUS.NEEDS_CORRECTION],
  [AI_AUDIENCE.OFFICER]: [APPLICATION_STATUS.UNDER_REVIEW]
});
const REVIEWERS = [ROLES.OFFICER, ROLES.ADMIN];
const CONCURRENCY_RETRY_MS = 2000;

/**
 * @param {object} deps
 * @param {{ loadCase(applicationId): Promise<{application, documents, deficiencies?, reviewNotes?}|null> }} deps.ports M3 (+ M5 review info)
 * @param {{ getCycleConfiguration, getRuleSources, evaluateForCycle }} deps.schemes M2 service
 * @param {{ latestForDocuments(documents): Promise<object[]> }} deps.ocr M4 OCR service
 * @param {object|null} deps.provider from providers/index.js; null means AI disabled
 */
export function createAnalysisService({
  ports, schemes, ocr, repository, provider, analyse = analyseSnapshot,
  clock = () => new Date(), ids = randomUUID, limits = {}, maxConcurrent = 2
}) {
  const timeoutMs = limits.timeoutMs ?? 30_000;
  const inflight = new Map();
  let active = 0;
  let cooldownUntil = 0;
  let sequence = 0;

  function authorize(actor, application, audience) {
    if (audience === AI_AUDIENCE.OFFICER) {
      if (!REVIEWERS.includes(actor?.role)) throw createForbiddenError();
      if (application.status === APPLICATION_STATUS.DRAFT) throw createNotFoundError('Application not found');
      return;
    }
    if (audience !== AI_AUDIENCE.APPLICANT) throw createForbiddenError();
    // Applicant audience: only the owning applicant; officers use their own audience.
    assertEntityAccess({ user: actor, ownerId: application.ownerId, allowReviewers: false });
  }

  async function loadAuthorizedCase(actor, applicationId, audience) {
    const caseData = await ports.loadCase(applicationId);
    if (!caseData) throw createNotFoundError('Application not found');
    authorize(actor, caseData.application, audience);
    return caseData;
  }

  async function source(caseData, audience) {
    const { application } = caseData;
    const [config, ruleSources, evaluation, extractions] = await Promise.all([
      schemes.getCycleConfiguration(application.cycleId),
      schemes.getRuleSources(application.cycleId),
      schemes.evaluateForCycle({ cycleId: application.cycleId, schemeVersion: application.schemeVersion, inputs: application.declared || {}, inputSource: 'DECLARED' }),
      ocr.latestForDocuments(caseData.documents.filter((d) => d.isCurrent !== false))
    ]);
    const snapshot = buildSnapshot({ audience, caseData, extractions, scheme: { config, ruleSources, evaluation } });
    return { snapshot, fingerprint: fingerprintSnapshot(snapshot, audience) };
  }

  async function currentFingerprint(applicationId, audience) {
    const caseData = await ports.loadCase(applicationId);
    return caseData ? (await source(caseData, audience)).fingerprint : null;
  }

  function toDto(record, { isStale, cached }) {
    return {
      analysisId: record.analysisId,
      applicationId: record.applicationId,
      audience: record.audience,
      status: record.status,
      sourceFingerprint: record.sourceFingerprint,
      applicationRevision: record.applicationRevision,
      schemeVersion: record.schemeVersion,
      generatedAt: record.generatedAt,
      provider: record.provider,
      model: record.model,
      promptVersion: record.promptVersion,
      isStale,
      cached,
      summary: record.summary,
      checklist: record.checklist,
      ruleChecks: record.ruleChecks,
      findings: record.findings,
      correctionDrafts: record.correctionDrafts,
      limitations: record.limitations,
      evidence: record.evidence
    };
  }

  async function execute({ actor, applicationId, audience, snapshot, fingerprint }) {
    const now = clock().getTime();
    if (now < cooldownUntil) throw aiError(ERROR_CODES.AI_RATE_LIMITED, { retryAfterMs: cooldownUntil - now });
    if (active >= maxConcurrent) throw aiError(ERROR_CODES.AI_RATE_LIMITED, { retryAfterMs: CONCURRENCY_RETRY_MS });
    active += 1;
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), timeoutMs);
    let result;
    try {
      result = await analyse({ snapshot, audience, provider, signal: deadline.signal, limits: { timeoutMs, ...(limits.maxModelCalls && { maxModelCalls: limits.maxModelCalls }) } });
    } catch (error) {
      if (error instanceof AppError) {
        if (error.code === ERROR_CODES.AI_RATE_LIMITED && Number.isFinite(error.retryAfterMs)) cooldownUntil = clock().getTime() + error.retryAfterMs;
        throw error;
      }
      throw aiError(ERROR_CODES.AI_UNAVAILABLE);
    } finally {
      clearTimeout(timer);
      active -= 1;
    }

    // Inputs may have changed while the model was running: never persist a report for an old source.
    if (await currentFingerprint(applicationId, audience) !== fingerprint) {
      throw createConflictError('The application changed while the analysis was running. Run it again.', ERROR_CODES.AI_SOURCE_CHANGED);
    }
    const record = {
      analysisId: ids(),
      sequence: ++sequence,
      applicationId,
      audience,
      status: AI_STATUS.COMPLETED,
      sourceFingerprint: fingerprint,
      applicationRevision: snapshot.applicationRevision,
      schemeVersion: snapshot.schemeVersion,
      generatedAt: clock().toISOString(),
      provider: provider.id,
      model: provider.model,
      promptVersion: result.promptVersion,
      requestedBy: actor.id,
      summary: result.summary,
      findings: result.findings,
      correctionDrafts: result.correctionDrafts,
      limitations: result.limitations,
      checklist: snapshot.checklist,
      ruleChecks: snapshot.ruleChecks.map(({ checkId, outcome }) => ({ checkId, outcome })),
      evidence: snapshot.evidence,
      // Safe run metadata only: token counts and tool names/ids, never prompts or reasoning.
      usage: result.usage,
      toolTrace: result.toolTrace
    };
    await repository.create(record);
    return record;
  }

  return {
    /** POST /applications/:id/ai-check (APPLICANT) and POST /officer/applications/:id/ai-analysis (OFFICER). */
    async run({ actor, applicationId, audience, expectedRevision }) {
      const caseData = await loadAuthorizedCase(actor, applicationId, audience);
      const { application } = caseData;
      if (!ALLOWED_STATES[audience].includes(application.status)) {
        throw createConflictError(`AI analysis is not available while the application is ${application.status}.`);
      }
      if (expectedRevision !== application.revision) {
        throw createConflictError(`Application revision ${expectedRevision} is out of date (current: ${application.revision}). Reload and try again.`);
      }
      if (!provider) throw aiError(ERROR_CODES.AI_DISABLED);

      const { snapshot, fingerprint } = await source(caseData, audience);
      const promptVersion = PROMPT_VERSIONS[audience];
      const key = `${applicationId}|${audience}|${fingerprint}|${provider.id}|${provider.model}|${promptVersion}`;
      if (!inflight.has(key)) {
        const cached = await repository.findCached({ applicationId, audience, sourceFingerprint: fingerprint, provider: provider.id, model: provider.model, promptVersion });
        if (cached) return toDto(cached, { isStale: false, cached: true });
      }
      if (!inflight.has(key)) {
        inflight.set(key, execute({ actor, applicationId, audience, snapshot, fingerprint }).finally(() => inflight.delete(key)));
      }
      return toDto(await inflight.get(key), { isStale: false, cached: false });
    },

    /** GET: latest report for the audience, with staleness recalculated, or null. */
    async latest({ actor, applicationId, audience }) {
      const caseData = await loadAuthorizedCase(actor, applicationId, audience);
      const record = await repository.findLatest({ applicationId, audience });
      if (!record) return null;
      // If the current source cannot be rebuilt, staleness is unknown: report stale rather than fail the read.
      const fingerprint = await source(caseData, audience).then((s) => s.fingerprint, () => null);
      return toDto(record, { isStale: fingerprint !== record.sourceFingerprint, cached: true });
    },

    /** M5 review port: provenance check for AI-assisted deficiencies (caller is an authorized officer). */
    async getAnalysis(analysisId) {
      const record = await repository.findById(analysisId);
      if (!record) return null;
      const fingerprint = await currentFingerprint(record.applicationId, record.audience);
      return {
        analysisId: record.analysisId,
        applicationId: record.applicationId,
        audience: record.audience,
        sourceFingerprint: record.sourceFingerprint,
        current: fingerprint === record.sourceFingerprint
      };
    }
  };
}
