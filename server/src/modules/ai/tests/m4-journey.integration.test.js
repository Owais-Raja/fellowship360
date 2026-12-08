// End-to-end M4 journey over HTTP, offline: real Groq adapter (fake fetch), lead engine,
// M2 evaluator, M4 OCR + AI services and routes. M3 is a test-only in-memory stand-in.
import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createOcrModule, createMemoryOcrRepository } from '../../ocr/index.js';
import { createAiModule, createMemoryAnalysisRepository, createGroqProvider } from '../index.js';
import { createSchemesService, createFixtureRepository } from '../../schemes/index.js';
import { requestIdMiddleware } from '../../../middleware/requestId.js';
import { errorHandler, notFoundHandler } from '../../../middleware/errorHandler.js';
import { createUnauthenticatedError } from '../../../shared/errors.js';
import { loadEnv } from '../../../config/env.js';

const USERS = { applicant: { id: 'user-b', role: 'APPLICANT' }, other: { id: 'user-x', role: 'APPLICANT' }, officer: { id: 'off-1', role: 'OFFICER' } };
const authenticate = (req, _res, next) => (USERS[req.get('x-test-user')] ? ((req.user = USERS[req.get('x-test-user')]), next()) : next(createUnauthenticatedError()));

/** Fake Groq HTTP: first a readEvidence tool call, then a final report citing what it read. */
function fakeGroqFetch() {
  const log = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    log.push(body);
    const sent = JSON.parse(body.messages[1].content);
    const ocrId = sent.evidence.find((e) => e.kind === 'OCR_FIELD')?.id;
    const ids = ['field:academics.pgPercent', ocrId].filter(Boolean);
    const applicant = body.messages[0].content.includes('check-v2');
    const message = body.tools
      ? { role: 'assistant', content: null, tool_calls: [{ id: `call_${log.length}`, type: 'function', function: { name: 'readEvidence', arguments: JSON.stringify({ evidenceIds: ids }) } }] }
      : { role: 'assistant', content: JSON.stringify({
        summary: 'Review the postgraduate percentage against the marksheet.',
        findings: [{ code: 'VALUE_MISMATCH', priority: 'REVIEW', message: 'Declared value and OCR candidate should be compared.', target: { field: 'academics.pgPercent', documentId: 'doc-marksheet' }, evidenceIds: ids }],
        correctionDrafts: applicant ? [] : [{ target: { field: 'academics.pgPercent', documentId: 'doc-marksheet' }, message: 'Please check your percentage against the marksheet.', evidenceIds: ids }],
        limitations: ['OCR requires officer confirmation.']
      }) };
    return { ok: true, status: 200, headers: new Headers(), json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }) };
  };
  return { log, fetchImpl };
}

function world() {
  // Test-only M3 stand-in. Document bytes encode the percentage printed on that version.
  const m3 = {
    application: { id: 'app-b', ownerId: 'user-b', status: 'DRAFT', revision: 1, cycleId: 'NFST-2026-27', schemeCode: 'NFST', schemeVersion: 'demo-v1', declared: { profile: { category: 'ST', dateOfBirth: '1998-01-20' }, academics: { qualificationLevel: 'PG', pgPercent: 78 }, admission: { programLevel: 'PHD', mode: 'FULL_TIME' } } },
    documents: [['doc-photo', 'PHOTO'], ['doc-dob', 'DOB_PROOF'], ['doc-cat', 'CATEGORY_CERTIFICATE'], ['doc-marksheet', 'MARKSHEET'], ['doc-admission', 'ADMISSION_LETTER']]
      .map(([id, type]) => ({ id, type, version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW', mediaType: 'image/png' })),
    content: { 'doc-marksheet:1': 'Percentage: 72.00%', 'doc-marksheet:2': 'Percentage: 78.00%' },
    deficiencies: [],
    reviewNotes: [{ id: 'n1', text: 'Synthetic internal note' }]
  };
  const ports = {
    getDocumentContext: async (id) => {
      const document = m3.documents.find((d) => d.id === id);
      return document ? structuredClone({ document: { ...document, applicationId: 'app-b' }, application: m3.application }) : null;
    },
    readDocumentContent: async ({ documentId, version }) => Buffer.from(m3.content[`${documentId}:${version}`] || ''),
    loadCase: async (id) => (id === 'app-b' ? structuredClone({ application: m3.application, documents: m3.documents, deficiencies: m3.deficiencies, reviewNotes: m3.reviewNotes }) : null)
  };
  const env = loadEnv({ OCR_ENABLED: 'true', AI_ENABLED: 'false' });
  const groq = fakeGroqFetch();
  const ocr = createOcrModule({ env, ports, repository: createMemoryOcrRepository(), recognizer: { recognize: async (buffer) => ({ text: buffer.toString(), confidence: 92, lines: [] }) } });
  const ai = createAiModule({
    env, ports, schemes: createSchemesService({ repository: createFixtureRepository() }), ocr: ocr.service,
    repository: createMemoryAnalysisRepository(), provider: createGroqProvider({ apiKey: 'test-key', model: 'test-model', fetchImpl: groq.fetchImpl })
  });
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());
  app.use('/api/v1', ocr.router({ Router: express.Router, authenticate }));
  app.use('/api/v1', ai.router({ Router: express.Router, authenticate }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return { app, m3, ocr, ai, groq };
}

const as = (agent, user) => ({
  post: (path, body = {}) => agent.post(`/api/v1${path}`).set('x-test-user', user).send(body),
  get: (path) => agent.get(`/api/v1${path}`).set('x-test-user', user)
});

describe('M4 journey: extract -> check -> analyse -> replace -> stale -> re-analyse', () => {
  it('runs the whole OCR + AI part of the demo with correct versions and staleness', async () => {
    const { app, m3, ocr, ai, groq } = world();
    const agent = request(app);
    const applicant = as(agent, 'applicant');
    const officer = as(agent, 'officer');

    // 1. Applicant extracts the marksheet and polls the result.
    expect((await applicant.post('/documents/doc-marksheet/extract', { documentVersion: 1 })).status).toBe(202);
    await ocr.service.idle();
    const extraction = (await applicant.get('/documents/doc-marksheet/extraction')).body.data;
    expect(extraction).toMatchObject({ status: 'COMPLETED', candidates: [{ value: 72 }], flags: [{ code: 'VALUE_MISMATCH', declaredValue: 78 }] });

    // 2. Check my application: applicant audience, no drafts, no internal notes.
    const check = await applicant.post('/applications/app-b/ai-check', { expectedRevision: 1 });
    expect(check.status).toBe(200);
    expect(check.body.data).toMatchObject({ audience: 'APPLICANT', promptVersion: 'check-v2', correctionDrafts: [], isStale: false });
    expect(JSON.stringify(check.body)).not.toMatch(/internal note/);
    expect(groq.log[0].tools).toHaveLength(2);

    // Cross-role / cross-applicant denial (eval case 7).
    expect((await applicant.get('/officer/applications/app-b/ai-analysis')).status).toBe(403);
    expect((await as(agent, 'other').get('/applications/app-b/ai-check')).status).toBe(403);
    expect((await as(agent, 'other').get('/documents/doc-marksheet/extraction')).status).toBe(403);

    // 3. Submitted and under review (M3/M5 transitions): officer runs Analyse application.
    Object.assign(m3.application, { status: 'UNDER_REVIEW', revision: 2 });
    const analysis = (await officer.post('/officer/applications/app-b/ai-analysis', { expectedRevision: 2 })).body.data;
    expect(analysis).toMatchObject({ audience: 'OFFICER', promptVersion: 'review-v2', isStale: false });
    expect(analysis.correctionDrafts[0].evidenceIds).toContain('ocr:doc-marksheet:v1:x1:percentage');
    expect(await ai.getAnalysis(analysis.analysisId)).toMatchObject({ current: true });

    // 4. Correction requested; applicant uploads a replacement marksheet (v2).
    Object.assign(m3.application, { status: 'NEEDS_CORRECTION', revision: 3 });
    m3.deficiencies = [{ id: 'def-1', status: 'OPEN', target: { field: 'academics.pgPercent', documentId: 'doc-marksheet' }, reason: 'Percentage differs.', sourceDocumentVersion: 1 }];
    m3.documents[3].version = 2;
    expect((await officer.get('/officer/applications/app-b/ai-analysis')).body.data.isStale).toBe(true);
    expect(await ai.getAnalysis(analysis.analysisId)).toMatchObject({ current: false }); // old draft can no longer be applied
    expect((await applicant.get('/documents/doc-marksheet/extraction')).body.data).toBeNull(); // nothing inherited from v1

    // 5. Applicant extracts v2: it now matches the declared value.
    expect((await applicant.post('/documents/doc-marksheet/extract', { documentVersion: 1 })).status).toBe(409); // stale version
    await applicant.post('/documents/doc-marksheet/extract', { documentVersion: 2 });
    await ocr.service.idle();
    expect((await applicant.get('/documents/doc-marksheet/extraction')).body.data).toMatchObject({ documentVersion: 2, candidates: [{ value: 78 }], flags: [] });

    // 6. Resubmitted and re-reviewed: a fresh officer analysis cites the new version.
    Object.assign(m3.application, { status: 'UNDER_REVIEW', revision: 4 });
    const rerun = (await officer.post('/officer/applications/app-b/ai-analysis', { expectedRevision: 4 })).body.data;
    expect(rerun.analysisId).not.toBe(analysis.analysisId);
    expect(rerun.evidence.map((e) => e.id)).toContain('ocr:doc-marksheet:v2:x1:percentage');
    expect(rerun.evidence.map((e) => e.id)).not.toContain('ocr:doc-marksheet:v1:x1:percentage');
    expect((await officer.get('/officer/applications/app-b/ai-analysis')).body.data).toMatchObject({ analysisId: rerun.analysisId, isStale: false });
  });

  it('AI disabled: endpoints fail explicitly while OCR still works', async () => {
    const { app, m3 } = world();
    const env = loadEnv({ AI_ENABLED: 'false' });
    const disabled = createAiModule({ env, ports: { loadCase: async () => ({ application: m3.application, documents: m3.documents }) }, schemes: createSchemesService({ repository: createFixtureRepository() }), ocr: { latestForDocuments: async () => [] }, repository: createMemoryAnalysisRepository() });
    const disabledApp = express();
    disabledApp.use(requestIdMiddleware);
    disabledApp.use(express.json());
    disabledApp.use('/api/v1', disabled.router({ Router: express.Router, authenticate }));
    disabledApp.use(errorHandler);
    const res = await as(request(disabledApp), 'applicant').post('/applications/app-b/ai-check', { expectedRevision: 1 });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_DISABLED');
    expect((await as(request(app), 'applicant').post('/documents/doc-marksheet/extract', {})).status).toBe(202);
  });
});
