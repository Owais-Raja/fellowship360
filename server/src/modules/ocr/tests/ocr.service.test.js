import { describe, expect, it } from 'vitest';
import { createOcrService } from '../ocr.service.js';
import { createMemoryOcrRepository } from '../ocr.repository.memory.js';
import { ocrExtractionSchema, ocrExtractAcceptedSchema } from '../contracts.js';

const applicant = { id: 'user-b', role: 'APPLICANT' };
const other = { id: 'user-x', role: 'APPLICANT' };
const officer = { id: 'officer-1', role: 'OFFICER' };

function setup({ status = 'DRAFT', mediaType = 'image/png', recognize, enabled = true, maxQueued, jobTimeoutMs, repository, readDelayMs = 0 } = {}) {
  const state = {
    application: { id: 'app-b', ownerId: 'user-b', status, schemeCode: 'NFST', declared: { academics: { pgPercent: 78 } } },
    document: { id: 'doc-m', applicationId: 'app-b', type: 'MARKSHEET', version: 1, mediaType }
  };
  const reads = [];
  const ports = {
    getDocumentContext: async (id) => (id === state.document.id ? structuredClone({ document: state.document, application: state.application }) : null),
    readDocumentContent: async ({ documentId, version }) => { reads.push({ documentId, version }); if (readDelayMs) await new Promise((r) => setTimeout(r, readDelayMs)); return Buffer.from(`image ${documentId} v${version}`); }
  };
  const recognizer = { recognize: recognize || (async () => ({ text: 'Percentage: 72.00%', confidence: 86, lines: [{ text: 'Percentage: 72.00%', confidence: 95, words: [{ text: '72.00%', confidence: 96.4 }] }] })) };
  let n = 0;
  const service = createOcrService({
    ports, repository: repository || createMemoryOcrRepository(), recognizer, enabled,
    ids: () => `ext-${++n}`, clock: () => new Date('2026-12-06T10:00:00.000Z'), pollAfterMs: 1500,
    engine: { version: '5.1.1', lang: 'eng' }, ...(maxQueued && { maxQueued }), ...(jobTimeoutMs && { jobTimeoutMs })
  });
  return { service, state, reads, recognizer };
}
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

describe('OCR service: request and poll', () => {
  it('keeps draft extraction results private from officers and admins', async () => {
    const { service } = setup();
    await service.request({ actor: applicant, documentId: 'doc-m' });
    await service.idle();
    for (const role of ['OFFICER', 'ADMIN']) {
      await expect(service.get({ actor: { id: 'reviewer', role }, documentId: 'doc-m' })).rejects.toMatchObject({ statusCode: 404 });
    }
    await expect(service.get({ actor: applicant, documentId: 'doc-m' })).resolves.toMatchObject({ status: 'COMPLETED' });
  });
  it('accepts a request with 202 data, then completes with candidates and read-time flags', async () => {
    const { service, reads } = setup();
    const accepted = await service.request({ actor: applicant, documentId: 'doc-m' });
    expect(ocrExtractAcceptedSchema.parse(accepted)).toEqual({ extractionId: 'ext-1', documentId: 'doc-m', documentVersion: 1, extractionVersion: 1, status: 'PROCESSING', pollAfterMs: 1500 });
    await service.idle();
    const extraction = await service.get({ actor: applicant, documentId: 'doc-m' });
    expect(ocrExtractionSchema.parse(extraction)).toMatchObject({ status: 'COMPLETED', source: 'LIVE_OCR', isCurrentVersion: true, candidates: [{ value: 72, confidence: 96.4 }] });
    expect(extraction.flags).toEqual([expect.objectContaining({ code: 'VALUE_MISMATCH', declaredValue: 78, extractedValue: 72 })]);
    expect(reads).toEqual([{ documentId: 'doc-m', version: 1 }]);
  });

  it('recomputes flags from the current declared value on every read', async () => {
    const { service, state } = setup();
    await service.request({ actor: applicant, documentId: 'doc-m' });
    await service.idle();
    state.application.declared.academics.pgPercent = 72;
    expect((await service.get({ actor: applicant, documentId: 'doc-m' })).flags).toEqual([]);
  });

  it('returns null before any extraction exists', async () => {
    expect(await setup().service.get({ actor: applicant, documentId: 'doc-m' })).toBeNull();
  });

  it('coalesces a duplicate request while one is processing', async () => {
    const gate = deferred();
    const { service } = setup({ recognize: async () => { await gate.promise; return { text: '', confidence: 0, lines: [] }; } });
    const first = await service.request({ actor: applicant, documentId: 'doc-m' });
    const second = await service.request({ actor: applicant, documentId: 'doc-m' });
    expect(second.extractionId).toBe(first.extractionId);
    gate.resolve();
    await service.idle();
  });

  it('a completed run can be re-run as a new extraction version', async () => {
    const { service } = setup();
    await service.request({ actor: applicant, documentId: 'doc-m' });
    await service.idle();
    expect((await service.request({ actor: applicant, documentId: 'doc-m' })).extractionVersion).toBe(2);
  });
});

describe('OCR service: unknown stays unknown, failures are retryable', () => {
  it('unreadable image completes with NOT_FOUND and no number', async () => {
    const { service } = setup({ recognize: async () => ({ text: 'Percentage 200%', confidence: 36, lines: [] }) });
    await service.request({ actor: applicant, documentId: 'doc-m' });
    await service.idle();
    const extraction = await service.get({ actor: applicant, documentId: 'doc-m' });
    expect(extraction.candidates[0]).toMatchObject({ status: 'NOT_FOUND', value: null });
    expect(extraction.flags).toEqual([]);
  });

  it('engine error marks FAILED/OCR_FAILED retryable without leaking details', async () => {
    const { service } = setup({ recognize: async () => { throw new Error('/secret/path/worker crashed'); } });
    await service.request({ actor: applicant, documentId: 'doc-m' });
    await service.idle();
    const extraction = await service.get({ actor: applicant, documentId: 'doc-m' });
    expect(extraction).toMatchObject({ status: 'FAILED', rawText: null, candidates: [], error: { code: 'OCR_FAILED', retryable: true } });
    expect(JSON.stringify(extraction)).not.toContain('/secret/path');
    expect((await service.request({ actor: applicant, documentId: 'doc-m' })).extractionVersion).toBe(2);
  });

  it('a job over the time limit becomes FAILED/OCR_TIMEOUT', async () => {
    const { service } = setup({ jobTimeoutMs: 20, recognize: () => new Promise(() => {}) });
    await service.request({ actor: applicant, documentId: 'doc-m' });
    await service.idle();
    expect((await service.get({ actor: applicant, documentId: 'doc-m' })).error).toMatchObject({ code: 'OCR_TIMEOUT', retryable: true });
  });

  it('restart recovery turns stale PROCESSING into FAILED/OCR_INTERRUPTED, and a late result cannot overwrite it', async () => {
    const gate = deferred();
    const { service } = setup({ recognize: async () => { await gate.promise; return { text: 'Percentage: 72%', confidence: 90, lines: [] }; } });
    await service.request({ actor: applicant, documentId: 'doc-m' });
    expect(await service.recoverInterrupted()).toBe(1);
    gate.resolve();
    await service.idle();
    expect(await service.get({ actor: applicant, documentId: 'doc-m' })).toMatchObject({ status: 'FAILED', error: { code: 'OCR_INTERRUPTED', retryable: true } });
  });
});

describe('OCR service: version binding', () => {
  it('rejects a stale documentVersion with 409', async () => {
    await expect(setup().service.request({ actor: applicant, documentId: 'doc-m', documentVersion: 2 })).rejects.toMatchObject({ statusCode: 409, code: 'CONFLICT' });
  });

  it('a late result for v1 never attaches to replacement v2', async () => {
    const gate = deferred();
    const { service, state } = setup({ recognize: async () => { await gate.promise; return { text: 'Percentage: 72%', confidence: 90, lines: [] }; } });
    await service.request({ actor: applicant, documentId: 'doc-m' });
    state.document.version = 2; // applicant uploaded a replacement
    gate.resolve();
    await service.idle();
    expect(await service.get({ actor: applicant, documentId: 'doc-m' })).toBeNull();
    const [v1] = await service.latestForDocuments([{ id: 'doc-m', version: 1 }]);
    expect(v1).toMatchObject({ documentVersion: 1, status: 'COMPLETED' });
  });
});

describe('OCR service: access and state rules', () => {
  it('404 for an unknown document', async () => {
    await expect(setup().service.request({ actor: applicant, documentId: 'nope' })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('403 for another applicant on request and read', async () => {
    const { service } = setup();
    await expect(service.request({ actor: other, documentId: 'doc-m' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.get({ actor: other, documentId: 'doc-m' })).rejects.toMatchObject({ statusCode: 403 });
  });

  it.each([['DRAFT', true], ['NEEDS_CORRECTION', true], ['SUBMITTED', false], ['UNDER_REVIEW', false], ['APPROVED', false]])('applicant may extract in %s: %s', async (status, allowed) => {
    const result = setup({ status }).service.request({ actor: applicant, documentId: 'doc-m' });
    if (allowed) await expect(result).resolves.toMatchObject({ status: 'PROCESSING' });
    else await expect(result).rejects.toMatchObject({ statusCode: 409, code: 'CONFLICT' });
  });

  it.each([['UNDER_REVIEW', true], ['DRAFT', false], ['RESUBMITTED', false]])('officer may extract in %s: %s', async (status, allowed) => {
    const result = setup({ status }).service.request({ actor: officer, documentId: 'doc-m' });
    if (allowed) await expect(result).resolves.toMatchObject({ status: 'PROCESSING' });
    else await expect(result).rejects.toMatchObject({ statusCode: status === 'DRAFT' ? 404 : 409 });
  });

  it('officers can read extractions after scrutiny approval', async () => {
    const { service } = setup({ status: 'APPROVED' });
    await expect(service.get({ actor: officer, documentId: 'doc-m' })).resolves.toBeNull();
  });

  it('rejects PDFs and other types clearly; PDFs stay available for manual review', async () => {
    await expect(setup({ mediaType: 'application/pdf' }).service.request({ actor: applicant, documentId: 'doc-m' }))
      .rejects.toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR', message: expect.stringMatching(/manual review/) });
  });

  it('503 OCR_DISABLED when OCR is turned off', async () => {
    await expect(setup({ enabled: false }).service.request({ actor: applicant, documentId: 'doc-m' })).rejects.toMatchObject({ statusCode: 503, code: 'OCR_DISABLED' });
  });

  it('429 OCR_BUSY when the bounded queue is full', async () => {
    const gate = deferred();
    const { service, state } = setup({ maxQueued: 1, recognize: async () => { await gate.promise; return { text: '', confidence: 0, lines: [] }; } });
    await service.request({ actor: applicant, documentId: 'doc-m' });
    state.document.id = 'doc-n';
    state.document.version = 1;
    await expect(service.request({ actor: applicant, documentId: 'doc-n' })).rejects.toMatchObject({ statusCode: 429, code: 'OCR_BUSY' });
    gate.resolve();
    await service.idle();
  });
});

describe('OCR service: failure-path robustness (review findings 2 and 3)', () => {
  it('a failed finishing write does not leave a dead PROCESSING record that retries coalesce onto', async () => {
    const repository = createMemoryOcrRepository();
    const finish = repository.finishIfProcessing;
    let failures = 2;
    repository.finishIfProcessing = async (...args) => { if (failures > 0) { failures -= 1; throw new Error('db down'); } return finish(...args); };
    const { service } = setup({ repository });
    const first = await service.request({ actor: applicant, documentId: 'doc-m' });
    await service.idle();
    const retry = await service.request({ actor: applicant, documentId: 'doc-m' });
    expect(retry.extractionId).not.toBe(first.extractionId);
    await service.idle();
    expect(await service.get({ actor: applicant, documentId: 'doc-m' })).toMatchObject({ extractionVersion: 2, status: 'COMPLETED' });
  });

  it('a job that timed out while reading the file never calls recognize afterwards', async () => {
    let recognizeCalls = 0;
    const { service } = setup({ jobTimeoutMs: 20, readDelayMs: 60, recognize: async () => { recognizeCalls += 1; return { text: '', confidence: 0, lines: [] }; } });
    await service.request({ actor: applicant, documentId: 'doc-m' });
    await service.idle();
    await new Promise((r) => setTimeout(r, 80));
    expect(recognizeCalls).toBe(0);
    expect((await service.get({ actor: applicant, documentId: 'doc-m' })).error.code).toBe('OCR_TIMEOUT');
  });

  it('when a concurrent request already finished the version, the loser gets the real next run, not a stale PROCESSING', async () => {
    const repository = createMemoryOcrRepository();
    const create = repository.create;
    let raced = false;
    repository.create = async (record) => {
      if (!raced) { raced = true; await create({ ...record, extractionId: 'winner', status: 'COMPLETED' }); }
      return create(record);
    };
    const { service } = setup({ repository });
    const accepted = await service.request({ actor: applicant, documentId: 'doc-m' });
    expect(accepted).toMatchObject({ extractionVersion: 2, status: 'PROCESSING' });
    await service.idle();
  });
});
