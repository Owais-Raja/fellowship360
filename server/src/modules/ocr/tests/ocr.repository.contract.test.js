// Same behavioural contract for the in-memory and the Mongoose OCR repositories.
// Mongoose runs against a throwaway mongodb-memory-server, never MONGODB_URI.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createMemoryOcrRepository } from '../ocr.repository.memory.js';
import { createMongooseOcrRepository, defineOcrModels } from '../ocr.repository.mongoose.js';

const record = (overrides = {}) => ({
  extractionId: 'ext-1', documentId: 'doc-m', applicationId: 'app-b', documentVersion: 1, extractionVersion: 1,
  status: 'PROCESSING', source: 'LIVE_OCR', engine: { name: 'tesseract.js', version: '5.1.1', lang: 'eng' },
  requestedAt: '2026-12-06T10:00:00.000Z', requestedBy: 'user-b', completedAt: null, durationMs: null,
  meanConfidence: null, rawText: null, candidates: [], error: null, ...overrides
});

let server;
let connection;
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  connection = await mongoose.createConnection(server.getUri('ocr_repo_test')).asPromise();
}, 120_000);
afterAll(async () => {
  await connection?.close();
  await server?.stop();
});

describe.each([
  ['memory', async () => createMemoryOcrRepository()],
  ['mongoose', async () => {
    const models = defineOcrModels(connection);
    await models.OcrExtraction.deleteMany({});
    await models.OcrExtraction.init();
    return createMongooseOcrRepository(models);
  }]
])('OCR repository contract (%s)', (_, make) => {
  let repo;
  beforeEach(async () => { repo = await make(); });

  it('creates and returns a plain record without storage internals', async () => {
    expect(await repo.create(record())).toEqual(record());
    expect(await repo.findLatest({ documentId: 'doc-m', documentVersion: 1 })).toEqual(record());
  });

  it('findLatest picks the highest extraction version for that exact document version', async () => {
    await repo.create(record());
    await repo.create(record({ extractionId: 'ext-2', extractionVersion: 2 }));
    await repo.create(record({ extractionId: 'ext-3', documentVersion: 2, extractionVersion: 1 }));
    expect((await repo.findLatest({ documentId: 'doc-m', documentVersion: 1 })).extractionId).toBe('ext-2');
    expect(await repo.findLatest({ documentId: 'doc-m', documentVersion: 9 })).toBeNull();
  });

  it('rejects a duplicate extraction version with code 11000', async () => {
    await repo.create(record());
    await expect(repo.create(record({ extractionId: 'ext-dup' }))).rejects.toMatchObject({ code: 11000 });
  });

  it('finishIfProcessing only updates a PROCESSING record', async () => {
    await repo.create(record());
    const done = await repo.finishIfProcessing('ext-1', { status: 'COMPLETED', candidates: [{ field: 'percentage', status: 'FOUND', value: 72, confidence: 96.4, sourceText: 'x' }] });
    expect(done).toMatchObject({ status: 'COMPLETED', candidates: [{ value: 72 }] });
    expect(await repo.finishIfProcessing('ext-1', { status: 'FAILED' })).toBeNull();
    expect((await repo.findLatest({ documentId: 'doc-m', documentVersion: 1 })).status).toBe('COMPLETED');
  });

  it('failAllProcessing marks only PROCESSING records and returns the count', async () => {
    await repo.create(record());
    await repo.create(record({ extractionId: 'ext-2', extractionVersion: 2, status: 'COMPLETED' }));
    expect(await repo.failAllProcessing({ status: 'FAILED', error: { code: 'OCR_INTERRUPTED', message: 'm', retryable: true } })).toBe(1);
    expect((await repo.findLatest({ documentId: 'doc-m', documentVersion: 1 })).status).toBe('COMPLETED');
  });
});
