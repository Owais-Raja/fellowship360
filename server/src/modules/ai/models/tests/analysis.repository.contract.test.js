// Same behavioural contract for the in-memory and the Mongoose aiAnalyses repositories.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createMemoryAnalysisRepository } from '../analysis.repository.memory.js';
import { createMongooseAnalysisRepository, defineAnalysisModels } from '../analysis.repository.mongoose.js';

const record = (overrides = {}) => ({
  analysisId: 'analysis-1', sequence: 1, applicationId: 'app-b', audience: 'OFFICER', status: 'COMPLETED',
  sourceFingerprint: 'sha256:aaa', applicationRevision: 4, schemeVersion: 'demo-v1', generatedAt: '2026-12-06T10:00:00.000Z',
  provider: 'groq', model: 'm', promptVersion: 'review-v1', requestedBy: 'off-1', summary: 's',
  findings: [{ code: 'VALUE_MISMATCH', priority: 'REVIEW', message: 'm', target: { field: 'academics.pgPercent' }, evidenceIds: ['field:academics.pgPercent'] }],
  correctionDrafts: [], limitations: ['l'], checklist: [{ documentType: 'MARKSHEET', status: 'PRESENT' }],
  ruleChecks: [{ checkId: 'NFST.ROOT', outcome: 'PASS' }],
  evidence: [{ id: 'field:academics.pgPercent', kind: 'APPLICATION_FIELD', field: 'academics.pgPercent', value: 78 }, { id: 'ocr:x', kind: 'OCR_FIELD', value: null }],
  usage: { promptTokens: 1, completionTokens: 2, totalTokens: 3 }, toolTrace: [], ...overrides
});

let server;
let connection;
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  connection = await mongoose.createConnection(server.getUri('ai_repo_test')).asPromise();
}, 120_000);
afterAll(async () => {
  await connection?.close();
  await server?.stop();
});

describe.each([
  ['memory', async () => createMemoryAnalysisRepository()],
  ['mongoose', async () => {
    const models = defineAnalysisModels(connection);
    await models.AiAnalysis.deleteMany({});
    await models.AiAnalysis.init();
    return createMongooseAnalysisRepository(models);
  }]
])('aiAnalyses repository contract (%s)', (_, make) => {
  let repo;
  beforeEach(async () => { repo = await make(); });

  it('round-trips a record exactly, including empty arrays and null values', async () => {
    await repo.create(record());
    expect(await repo.findById('analysis-1')).toEqual(record());
    expect(await repo.findById('missing')).toBeNull();
  });

  it('findCached matches on every cache-key part only', async () => {
    await repo.create(record());
    const key = { applicationId: 'app-b', audience: 'OFFICER', sourceFingerprint: 'sha256:aaa', provider: 'groq', model: 'm', promptVersion: 'review-v1' };
    expect((await repo.findCached(key)).analysisId).toBe('analysis-1');
    for (const change of [{ audience: 'APPLICANT' }, { sourceFingerprint: 'sha256:bbb' }, { model: 'other' }, { promptVersion: 'review-v2' }, { provider: 'x' }]) {
      expect(await repo.findCached({ ...key, ...change })).toBeNull();
    }
  });

  it('findCached returns the newest of several reports for the same key', async () => {
    await repo.create(record());
    await repo.create(record({ analysisId: 'analysis-2', sequence: 2, generatedAt: '2026-12-06T11:00:00.000Z' }));
    const key = { applicationId: 'app-b', audience: 'OFFICER', sourceFingerprint: 'sha256:aaa', provider: 'groq', model: 'm', promptVersion: 'review-v1' };
    expect((await repo.findCached(key)).analysisId).toBe('analysis-2');
  });

  it('findLatest returns the newest report for that case and audience only', async () => {
    await repo.create(record());
    await repo.create(record({ analysisId: 'analysis-2', sequence: 2, generatedAt: '2026-12-06T11:00:00.000Z' }));
    await repo.create(record({ analysisId: 'analysis-3', sequence: 3, audience: 'APPLICANT', generatedAt: '2026-12-06T12:00:00.000Z' }));
    expect((await repo.findLatest({ applicationId: 'app-b', audience: 'OFFICER' })).analysisId).toBe('analysis-2');
    expect(await repo.findLatest({ applicationId: 'other', audience: 'OFFICER' })).toBeNull();
  });
});
