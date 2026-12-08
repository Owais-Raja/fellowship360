import { describe, expect, it } from 'vitest';
import { createAnalysisService } from '../analysis.service.js';
import { createMemoryAnalysisRepository } from '../../models/analysis.repository.memory.js';
import { createSchemesService, createFixtureRepository } from '../../../schemes/index.js';
import { aiError } from '../../providers/index.js';

const applicant = { id: 'user-b', role: 'APPLICANT' };
const other = { id: 'user-x', role: 'APPLICANT' };
const officer = { id: 'off-1', role: 'OFFICER' };
const admin = { id: 'adm-1', role: 'ADMIN' };

const OCR = { documentId: 'doc-marksheet', documentVersion: 1, extractionVersion: 1, status: 'COMPLETED', source: 'LIVE_OCR', candidates: [{ field: 'percentage', status: 'FOUND', value: 72, confidence: 96.4, sourceText: 'Percentage: 72.00%' }], error: null };

/** Scripted provider: answers with a valid report built from the ids the engine sent it. */
function scriptedProvider({ drafts = true, behaviour } = {}) {
  const provider = {
    id: 'groq', model: 'test-model', calls: 0,
    async generate(request) {
      provider.calls += 1;
      if (behaviour) return behaviour(request, provider.calls);
      const sent = JSON.parse(request.messages[1].content);
      const ocrId = sent.evidence.find((e) => e.kind === 'OCR_FIELD')?.id;
      const target = { field: 'academics.pgPercent', documentId: 'doc-marksheet' };
      const evidenceIds = ['field:academics.pgPercent', ocrId].filter(Boolean);
      return {
        type: 'final',
        content: {
          summary: 'Declared percentage differs from the OCR candidate.',
          findings: [{ code: 'VALUE_MISMATCH', priority: 'REVIEW', message: 'Declared 78 vs OCR 72.', target, evidenceIds }],
          correctionDrafts: drafts ? [{ target, message: 'Please check your percentage against the marksheet.', evidenceIds }] : [],
          limitations: ['OCR requires officer confirmation.']
        },
        usage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 }
      };
    }
  };
  return provider;
}

function setup({ status = 'UNDER_REVIEW', provider = scriptedProvider(), timeoutMs } = {}) {
  let now = new Date('2026-12-06T10:00:00.000Z');
  const state = {
    application: { id: 'app-b', ownerId: 'user-b', status, revision: 4, cycleId: 'NFST-2026-27', schemeCode: 'NFST', schemeVersion: 'demo-v1', declared: { profile: { category: 'ST', dateOfBirth: '1998-01-20' }, academics: { qualificationLevel: 'PG', pgPercent: 78 }, admission: { programLevel: 'PHD', mode: 'FULL_TIME' } } },
    documents: [['doc-photo', 'PHOTO'], ['doc-dob', 'DOB_PROOF'], ['doc-cat', 'CATEGORY_CERTIFICATE'], ['doc-marksheet', 'MARKSHEET'], ['doc-admission', 'ADMISSION_LETTER']]
      .map(([id, type]) => ({ id, type, version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW' })),
    deficiencies: [],
    reviewNotes: [{ id: 'n1', text: 'Synthetic internal note' }]
  };
  const ocrRecords = [OCR];
  let ids = 0;
  const service = createAnalysisService({
    ports: { loadCase: async (id) => (id === 'app-b' ? structuredClone(state) : null) },
    schemes: createSchemesService({ repository: createFixtureRepository() }),
    ocr: { latestForDocuments: async (docs) => ocrRecords.filter((r) => docs.some((d) => d.id === r.documentId && d.version === r.documentVersion)) },
    repository: createMemoryAnalysisRepository(),
    provider,
    clock: () => now,
    ids: () => `analysis-${++ids}`,
    limits: { timeoutMs: timeoutMs ?? 5000, maxModelCalls: 3 }
  });
  return { service, state, provider, ocrRecords, advance: (ms) => { now = new Date(now.getTime() + ms); } };
}
const officerRun = (service, extra = {}) => service.run({ actor: officer, applicationId: 'app-b', audience: 'OFFICER', expectedRevision: 4, ...extra });
const applicantRun = (service, extra = {}) => service.run({ actor: applicant, applicationId: 'app-b', audience: 'APPLICANT', expectedRevision: 4, ...extra });

describe('analysis service: officer Analyse application', () => {
  it('keeps draft cases private on officer and admin report reads', async () => {
    const { service } = setup({ status: 'DRAFT' });
    for (const actor of [officer, admin]) {
      await expect(service.latest({ actor, applicationId: 'app-b', audience: 'OFFICER' })).rejects.toMatchObject({ statusCode: 404 });
      await expect(service.run({ actor, applicationId: 'app-b', audience: 'OFFICER', expectedRevision: 4 })).rejects.toMatchObject({ statusCode: 404 });
    }
  });
  it('returns a validated report wrapped with backend metadata, checklist, rule outcomes and evidence', async () => {
    const { service } = setup();
    const report = await officerRun(service);
    expect(report).toMatchObject({
      analysisId: 'analysis-1', applicationId: 'app-b', audience: 'OFFICER', status: 'COMPLETED',
      sourceFingerprint: expect.stringMatching(/^sha256:/), applicationRevision: 4, schemeVersion: 'demo-v1',
      generatedAt: '2026-12-06T10:00:00.000Z', provider: 'groq', model: 'test-model', promptVersion: 'review-v2',
      isStale: false, cached: false, summary: expect.any(String)
    });
    expect(report.checklist).toContainEqual({ documentType: 'MARKSHEET', status: 'PRESENT' });
    expect(report.ruleChecks).toContainEqual({ checkId: 'NFST.CATEGORY_ST', outcome: 'PASS' });
    expect(report.correctionDrafts).toHaveLength(1);
    expect(report.evidence.map((e) => e.id)).toEqual(expect.arrayContaining(['field:academics.pgPercent', 'note:n1']));
    expect(Object.keys(report).sort()).toEqual(['analysisId', 'applicationId', 'applicationRevision', 'audience', 'cached', 'checklist', 'correctionDrafts', 'evidence', 'findings', 'generatedAt', 'isStale', 'limitations', 'model', 'promptVersion', 'provider', 'ruleChecks', 'schemeVersion', 'sourceFingerprint', 'status', 'summary']);
  });

  it('admins can run it too', async () => {
    await expect(setup().service.run({ actor: admin, applicationId: 'app-b', audience: 'OFFICER', expectedRevision: 4 })).resolves.toMatchObject({ audience: 'OFFICER' });
  });

  it('serves an identical source from cache without calling the model again', async () => {
    const { service, provider } = setup();
    const first = await officerRun(service);
    const second = await officerRun(service);
    expect(second).toMatchObject({ analysisId: first.analysisId, cached: true, isStale: false });
    expect(provider.calls).toBe(1);
  });

  it('coalesces concurrent duplicate requests into one model run', async () => {
    const { service, provider } = setup();
    const [a, b] = await Promise.all([officerRun(service), officerRun(service)]);
    expect(a.analysisId).toBe(b.analysisId);
    expect(provider.calls).toBe(1);
  });
});

describe('analysis service: applicant Check my application', () => {
  it('returns an applicant report with no drafts and no officer-only evidence', async () => {
    const { service } = setup({ status: 'DRAFT', provider: scriptedProvider({ drafts: false }) });
    const report = await applicantRun(service);
    expect(report).toMatchObject({ audience: 'APPLICANT', promptVersion: 'check-v2', correctionDrafts: [] });
    expect(JSON.stringify(report)).not.toMatch(/internal note|note:n1/);
  });

  it('keeps applicant and officer cache entries separate', async () => {
    const { service, state, provider } = setup({ status: 'NEEDS_CORRECTION', provider: scriptedProvider({ drafts: false }) });
    state.deficiencies = [{ id: 'def-1', status: 'OPEN', target: { field: 'academics.pgPercent', documentId: 'doc-marksheet' }, reason: 'Check percentage.' }];
    const mine = await applicantRun(service);
    expect(await service.latest({ actor: officer, applicationId: 'app-b', audience: 'OFFICER' })).toBeNull();
    expect(mine.audience).toBe('APPLICANT');
    expect(provider.calls).toBe(1);
  });
});

describe('analysis service: access, state and revision', () => {
  it('404 unknown case, 403 other applicant, 403 applicant asking for the officer audience', async () => {
    const { service } = setup({ status: 'DRAFT' });
    await expect(service.run({ actor: applicant, applicationId: 'nope', audience: 'APPLICANT', expectedRevision: 4 })).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.run({ actor: other, applicationId: 'app-b', audience: 'APPLICANT', expectedRevision: 4 })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.run({ actor: applicant, applicationId: 'app-b', audience: 'OFFICER', expectedRevision: 4 })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.latest({ actor: other, applicationId: 'app-b', audience: 'APPLICANT' })).rejects.toMatchObject({ statusCode: 403 });
  });

  it('an officer cannot use the applicant audience', async () => {
    await expect(setup({ status: 'DRAFT' }).service.run({ actor: officer, applicationId: 'app-b', audience: 'APPLICANT', expectedRevision: 4 })).rejects.toMatchObject({ statusCode: 403 });
  });

  it.each([['APPLICANT', 'SUBMITTED'], ['APPLICANT', 'UNDER_REVIEW'], ['OFFICER', 'APPROVED']])('%s analysis in %s is a 409 conflict', async (audience, status) => {
    const { service } = setup({ status });
    const actor = audience === 'OFFICER' ? officer : applicant;
    await expect(service.run({ actor, applicationId: 'app-b', audience, expectedRevision: 4 })).rejects.toMatchObject({ statusCode: 409, code: 'CONFLICT' });
  });

  it('rejects a stale expectedRevision with 409', async () => {
    await expect(officerRun(setup().service, { expectedRevision: 3 })).rejects.toMatchObject({ statusCode: 409, code: 'CONFLICT' });
  });

  it('503 AI_DISABLED without a provider, checked after authorization', async () => {
    const { service } = setup({ status: 'DRAFT', provider: null });
    await expect(service.run({ actor: other, applicationId: 'app-b', audience: 'APPLICANT', expectedRevision: 4 })).rejects.toMatchObject({ statusCode: 403 });
    await expect(applicantRun(service)).rejects.toMatchObject({ statusCode: 503, code: 'AI_DISABLED' });
  });
});

describe('analysis service: staleness and source changes', () => {
  it('GET returns null, then the report, then flags it stale after a source change', async () => {
    const { service, state } = setup();
    expect(await service.latest({ actor: officer, applicationId: 'app-b', audience: 'OFFICER' })).toBeNull();
    await officerRun(service);
    expect(await service.latest({ actor: officer, applicationId: 'app-b', audience: 'OFFICER' })).toMatchObject({ isStale: false });
    state.documents[3].version = 2; // replacement marksheet
    expect(await service.latest({ actor: officer, applicationId: 'app-b', audience: 'OFFICER' })).toMatchObject({ isStale: true });
  });

  it('a new officer note makes the officer report stale but not the applicant report', async () => {
    const officerSide = setup();
    await officerRun(officerSide.service);
    officerSide.state.reviewNotes.push({ id: 'n2', text: 'Another note' });
    expect(await officerSide.service.latest({ actor: officer, applicationId: 'app-b', audience: 'OFFICER' })).toMatchObject({ isStale: true });

    const applicantSide = setup({ status: 'DRAFT', provider: scriptedProvider({ drafts: false }) });
    await applicantRun(applicantSide.service);
    applicantSide.state.reviewNotes.push({ id: 'n2', text: 'Another note' });
    expect(await applicantSide.service.latest({ actor: applicant, applicationId: 'app-b', audience: 'APPLICANT' })).toMatchObject({ isStale: false });
  });

  it('409 AI_SOURCE_CHANGED and nothing saved when inputs change during generation', async () => {
    const ctx = setup({ provider: scriptedProvider() });
    const inner = ctx.provider.generate.bind(ctx.provider);
    ctx.provider.generate = async (request) => { ctx.state.application.declared.academics.pgPercent = 72; return inner(request); };
    await expect(officerRun(ctx.service)).rejects.toMatchObject({ statusCode: 409, code: 'AI_SOURCE_CHANGED' });
    expect(await ctx.service.latest({ actor: officer, applicationId: 'app-b', audience: 'OFFICER' })).toBeNull();
  });

  it('GET still returns a stored report, marked stale, when the current source cannot be rebuilt', async () => {
    const ctx = setup();
    await officerRun(ctx.service);
    ctx.state.application.cycleId = 'MISSING-CYCLE';
    expect(await ctx.service.latest({ actor: officer, applicationId: 'app-b', audience: 'OFFICER' })).toMatchObject({ isStale: true });
  });

  it('getAnalysis (M5 port) reports current provenance, and not current after a change', async () => {
    const { service, state } = setup();
    const report = await officerRun(service);
    expect(await service.getAnalysis(report.analysisId)).toEqual({ analysisId: report.analysisId, applicationId: 'app-b', audience: 'OFFICER', sourceFingerprint: report.sourceFingerprint, current: true });
    state.application.declared.academics.pgPercent = 72;
    expect(await service.getAnalysis(report.analysisId)).toMatchObject({ current: false });
    expect(await service.getAnalysis('missing')).toBeNull();
  });
});

describe('analysis service: provider failures keep the manual flow', () => {
  it('rate limit: 429 with retryAfterMs, then a cooldown that does not call the provider', async () => {
    const provider = scriptedProvider({ behaviour: () => { throw aiError('AI_RATE_LIMITED', { retryAfterMs: 5000 }); } });
    const { service, advance } = setup({ provider });
    await expect(officerRun(service)).rejects.toMatchObject({ statusCode: 429, code: 'AI_RATE_LIMITED', retryAfterMs: 5000 });
    await expect(officerRun(service)).rejects.toMatchObject({ statusCode: 429, retryAfterMs: 5000 });
    expect(provider.calls).toBe(1);
    advance(5001);
    await expect(officerRun(service)).rejects.toMatchObject({ statusCode: 429 });
    expect(provider.calls).toBe(2);
  });

  it('timeout: a provider that never answers gives 504 AI_TIMEOUT within the deadline', async () => {
    const provider = scriptedProvider({ behaviour: () => new Promise(() => {}) });
    await expect(officerRun(setup({ provider, timeoutMs: 50 }).service)).rejects.toMatchObject({ statusCode: 504, code: 'AI_TIMEOUT' });
  });

  it('the deadline signal reaches the provider and is aborted', async () => {
    let seen;
    const provider = scriptedProvider({ behaviour: (request) => { seen = request.signal; return new Promise(() => {}); } });
    await officerRun(setup({ provider, timeoutMs: 30 }).service).catch(() => {});
    expect(seen.aborted).toBe(true);
  });

  it('malformed output gives 503 AI_INVALID_OUTPUT and nothing is saved', async () => {
    const provider = scriptedProvider({ behaviour: () => ({ type: 'final', content: '{"summary":"x"' }) });
    const { service } = setup({ provider });
    await expect(officerRun(service)).rejects.toMatchObject({ statusCode: 503, code: 'AI_INVALID_OUTPUT' });
    expect(await service.latest({ actor: officer, applicationId: 'app-b', audience: 'OFFICER' })).toBeNull();
  });

  it('an unexpected provider crash is reported as AI_UNAVAILABLE without internals', async () => {
    const provider = scriptedProvider({ behaviour: () => { throw new Error('socket /internal/host'); } });
    const error = await officerRun(setup({ provider }).service).catch((e) => e);
    expect(error).toMatchObject({ statusCode: 503, code: 'AI_UNAVAILABLE' });
    expect(error.message).not.toContain('/internal/host');
  });
});
