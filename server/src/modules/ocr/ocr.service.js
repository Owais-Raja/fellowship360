// M4 OCR service: authorized, version-bound, bounded asynchronous extraction.
// POST returns 202 immediately; a single in-process queue runs one job at a time and the UI polls.
// No durable queue: on restart, stale PROCESSING jobs become FAILED/OCR_INTERRUPTED and can be retried.
import { randomUUID } from 'node:crypto';
import { APPLICATION_STATUS, OCR_STATUS, ROLES } from '../../shared/enums.js';
import { AppError, createConflictError, createNotFoundError, createValidationError } from '../../shared/errors.js';
import { assertEntityAccess } from '../auth/access.js';
import { computeOcrFlags, OCR_DECLARED_FIELD_BY_SCHEME, OCR_SOURCE } from './contracts.js';
import { parseMarksheet } from './parseMarksheet.js';

export const OCR_SUPPORTED_MEDIA_TYPES = Object.freeze(['image/jpeg', 'image/png']);
const REVIEWERS = [ROLES.OFFICER, ROLES.ADMIN];
const APPLICANT_OCR_STATES = [APPLICATION_STATUS.DRAFT, APPLICATION_STATUS.NEEDS_CORRECTION];
const OFFICER_OCR_STATES = [APPLICATION_STATUS.UNDER_REVIEW];

const ERRORS = {
  OCR_FAILED: 'Text could not be read from this image. Retry, or continue with manual review.',
  OCR_TIMEOUT: 'Text extraction took too long. Retry, or continue with manual review.',
  OCR_INTERRUPTED: 'Text extraction was interrupted by a server restart. Retry, or continue with manual review.'
};
const ocrError = (code) => ({ code, message: ERRORS[code], retryable: true });

const readPath = (object, path) => path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), object);

/**
 * @param {object} deps
 * @param {{ getDocumentContext(id): Promise<{document, application}|null>, readDocumentContent({documentId, version}): Promise<Buffer> }} deps.ports M3
 * @param {object} deps.repository ocr.repository.{memory,mongoose}.js
 * @param {{ recognize(Buffer): Promise<{text, confidence, lines?}>, reset?(): Promise<void> }} deps.recognizer
 */
export function createOcrService({
  ports, repository, recognizer, enabled = true, clock = () => new Date(), ids = randomUUID,
  pollAfterMs = 1500, jobTimeoutMs = 60_000, maxQueued = 10, engine = { version: 'unknown', lang: 'eng' }
}) {
  let pending = 0;
  let chain = Promise.resolve();
  // Extractions with a job alive in this process. A PROCESSING record not in this set is an
  // orphan (restart, or a finishing write that failed) and must not be coalesced onto.
  const live = new Set();

  async function loadAuthorized(actor, documentId) {
    const context = await ports.getDocumentContext(documentId);
    if (!context) throw createNotFoundError('Document not found');
    assertEntityAccess({ user: actor, ownerId: context.application.ownerId, allowReviewers: true });
    if (REVIEWERS.includes(actor.role) && context.application.status === APPLICATION_STATUS.DRAFT) {
      throw createNotFoundError('Document not found');
    }
    return context;
  }

  function assertMayExtract(actor, application) {
    const allowed = REVIEWERS.includes(actor.role) ? OFFICER_OCR_STATES : APPLICANT_OCR_STATES;
    if (!allowed.includes(application.status)) {
      throw createConflictError(`Text extraction is not available while the application is ${application.status}.`);
    }
  }

  function enqueue(job) {
    pending += 1;
    chain = chain.then(job).catch(() => {}).finally(() => { pending -= 1; });
  }

  // Finishing writes must never throw out of a job; a record left PROCESSING becomes an orphan
  // (not in `live`) and is failed and replaced by the next request.
  const finish = (extractionId, patch) => repository.finishIfProcessing(extractionId, patch).catch(() => null);

  async function runJob(record) {
    const started = clock();
    const startedMs = performance.now();
    let timer;
    let timedOut = false;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => { timedOut = true; reject(Object.assign(new Error('timeout'), { ocrCode: 'OCR_TIMEOUT' })); }, jobTimeoutMs);
      });
      const work = (async () => {
        const bytes = await ports.readDocumentContent({ documentId: record.documentId, version: record.documentVersion });
        // Promise.race does not cancel this branch: never start recognition after the deadline.
        if (timedOut) throw Object.assign(new Error('timeout'), { ocrCode: 'OCR_TIMEOUT' });
        return recognizer.recognize(bytes);
      })();
      work.catch(() => {});
      const result = await Promise.race([work, timeout]);
      const done = await finish(record.extractionId, {
        status: OCR_STATUS.COMPLETED,
        completedAt: clock().toISOString(),
        durationMs: Math.max(0, Math.round(performance.now() - startedMs)),
        meanConfidence: typeof result.confidence === 'number' ? Math.round(result.confidence * 10) / 10 : null,
        rawText: typeof result.text === 'string' ? result.text : null,
        candidates: parseMarksheet(result),
        error: null
      });
      if (!done) throw new Error('completion was not recorded');
    } catch (error) {
      const code = error?.ocrCode === 'OCR_TIMEOUT' ? 'OCR_TIMEOUT' : 'OCR_FAILED';
      // A hung engine is reset so later jobs get a fresh worker (reset never waits on a stalled start).
      if (code === 'OCR_TIMEOUT') await recognizer.reset?.().catch(() => {});
      await finish(record.extractionId, {
        status: OCR_STATUS.FAILED, completedAt: clock().toISOString(), durationMs: Math.max(0, clock() - started), error: ocrError(code)
      });
    } finally {
      clearTimeout(timer);
      live.delete(record.extractionId);
    }
  }

  function toDto(record, { document, application }) {
    const fieldMap = OCR_DECLARED_FIELD_BY_SCHEME[application.schemeCode] || {};
    const declared = Object.fromEntries(Object.values(fieldMap).map((path) => [path, readPath(application.declared, path)]));
    return {
      extractionId: record.extractionId,
      documentId: record.documentId,
      documentVersion: record.documentVersion,
      extractionVersion: record.extractionVersion,
      status: record.status,
      source: record.source,
      engine: record.engine,
      requestedAt: record.requestedAt,
      completedAt: record.completedAt,
      durationMs: record.durationMs,
      meanConfidence: record.meanConfidence,
      rawText: record.rawText,
      candidates: record.candidates,
      flags: record.status === OCR_STATUS.COMPLETED ? computeOcrFlags(record.candidates, { schemeCode: application.schemeCode, declared }) : [],
      isCurrentVersion: record.documentVersion === document.version,
      error: record.error
    };
  }

  const accepted = (record) => ({
    extractionId: record.extractionId, documentId: record.documentId, documentVersion: record.documentVersion,
    extractionVersion: record.extractionVersion, status: OCR_STATUS.PROCESSING, pollAfterMs
  });

  return {
    /** POST /documents/:id/extract */
    async request({ actor, documentId, documentVersion }) {
      const context = await loadAuthorized(actor, documentId);
      const { document, application } = context;
      assertMayExtract(actor, application);
      if (documentVersion !== undefined && documentVersion !== document.version) {
        throw createConflictError(`Document version ${documentVersion} is no longer current (current: ${document.version}).`);
      }
      if (!OCR_SUPPORTED_MEDIA_TYPES.includes(document.mediaType)) {
        throw createValidationError('Text extraction supports JPG and PNG images only. This document remains available for manual review.');
      }
      if (!enabled) throw new AppError({ statusCode: 503, code: 'OCR_DISABLED', message: 'Text extraction is turned off. Manual review remains available.' });

      // Bounded retry: concurrent creators of the same version, or an orphan to clear first.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const latest = await repository.findLatest({ documentId, documentVersion: document.version });
        if (latest?.status === OCR_STATUS.PROCESSING) {
          if (live.has(latest.extractionId)) return accepted(latest);
          await repository.finishIfProcessing(latest.extractionId, { status: OCR_STATUS.FAILED, completedAt: clock().toISOString(), error: ocrError('OCR_INTERRUPTED') });
          continue;
        }
        if (pending >= maxQueued) {
          throw Object.assign(new AppError({ statusCode: 429, code: 'OCR_BUSY', message: 'Text extraction is busy. Try again shortly.' }), { retryAfterMs: pollAfterMs * 2 });
        }
        const record = {
          extractionId: ids(),
          documentId,
          applicationId: application.id,
          documentVersion: document.version,
          extractionVersion: (latest?.extractionVersion ?? 0) + 1,
          status: OCR_STATUS.PROCESSING,
          source: OCR_SOURCE.LIVE_OCR,
          engine: { name: 'tesseract.js', version: engine.version, lang: engine.lang },
          requestedAt: clock().toISOString(),
          requestedBy: actor.id,
          completedAt: null, durationMs: null, meanConfidence: null, rawText: null, candidates: [], error: null
        };
        try {
          await repository.create(record);
        } catch (error) {
          if (error?.code === 11000) continue; // another request created this version first: re-read
          throw error;
        }
        live.add(record.extractionId);
        enqueue(() => runJob(record));
        return accepted(record);
      }
      throw createConflictError('Another extraction request for this document is in progress. Try again.');
    },

    /** GET /documents/:id/extraction: latest extraction of the current document version, or null. */
    async get({ actor, documentId }) {
      const context = await loadAuthorized(actor, documentId);
      const record = await repository.findLatest({ documentId, documentVersion: context.document.version });
      return record ? toDto(record, context) : null;
    },

    /** For the AI snapshot builder (caller has already authorized the case). */
    async latestForDocuments(documents) {
      const records = await Promise.all(documents.map((d) => repository.findLatest({ documentId: d.id, documentVersion: d.version })));
      return records.filter(Boolean);
    },

    /** Call once at startup, before serving requests. */
    async recoverInterrupted() {
      return repository.failAllProcessing({ status: OCR_STATUS.FAILED, completedAt: clock().toISOString(), error: ocrError('OCR_INTERRUPTED') });
    },

    /** Resolves when queued jobs have finished (tests and graceful shutdown). */
    async idle() {
      while (pending > 0) await chain;
    }
  };
}
