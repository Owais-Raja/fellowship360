// Production review ports adapter connecting M5 review service to M3 (applications),
// M2 (schemes), M4 (OCR & AI), M5 review repository, and M1 audit logging.
import { computeOcrFlags, OCR_DECLARED_FIELD_BY_SCHEME } from '../ocr/contracts.js';
import { ReviewError } from './review.mjs';
import { emptyReviewRecord } from './review.repository.js';

const opts = (session) => (session && !session.memory ? { session } : {});

function flattenDeclared(declaredData) {
  const flat = {};
  for (const [section, fields] of Object.entries(declaredData || {})) {
    if (!fields || typeof fields !== 'object') continue;
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined && value !== null) flat[`${section}.${key}`] = value;
    }
  }
  return flat;
}

export function confirmedInputsToNested(confirmedInputs) {
  const nested = { profile: {}, academics: {}, admission: {} };
  for (const input of confirmedInputs || []) {
    const [section, key] = String(input.field || '').split('.');
    if (!section || !key) continue;
    nested[section] ??= {};
    nested[section][key] = input.value;
  }
  return nested;
}

function mapAppError(error) {
  if (error instanceof ReviewError) return error;
  const status = error?.statusCode;
  if (status === 400) return new ReviewError('INVALID_INPUT', error.message || 'Validation failed');
  if (status === 403) return new ReviewError('FORBIDDEN', error.message || 'Forbidden');
  if (status === 404) return new ReviewError('NOT_FOUND', error.message || 'Not found');
  if (status === 409) return new ReviewError('CONFLICT', error.message || 'Conflict');
  return error;
}

function toOcrDto(record, { schemeCode, declaredData }) {
  const declared = flattenDeclared(declaredData);
  const candidates = record.candidates || [];
  const schemeFields = OCR_DECLARED_FIELD_BY_SCHEME[schemeCode] || {};
  const knownFields = Object.keys(schemeFields).length > 0;
  return {
    extractionId: record.extractionId,
    documentId: record.documentId,
    documentVersion: record.documentVersion,
    extractionVersion: record.extractionVersion,
    status: record.status,
    source: record.source,
    engine: record.engine,
    requestedAt: record.requestedAt,
    completedAt: record.completedAt ?? null,
    durationMs: record.durationMs ?? null,
    meanConfidence: record.meanConfidence ?? null,
    rawText: record.rawText ?? null,
    candidates,
    flags: knownFields ? computeOcrFlags(candidates, { schemeCode, declared }) : computeOcrFlags(candidates),
    isCurrentVersion: true,
    error: record.error ?? null
  };
}

/**
 * @param {object} deps
 * @param {object} deps.applications M3 applications module (`reviewPorts` + optional `repository`)
 * @param {object} deps.schemes M2 schemes service (`getCycleConfiguration`, `evaluateForCycle`)
 * @param {object} [deps.ai] M4 AI module or `{ getAnalysis }`
 * @param {object} [deps.ocr] M4 OCR service (`latestForDocuments`)
 * @param {object} deps.reviewRepository M5 review repository
 * @param {Function} [deps.appendAudit] M1 audit writer
 * @param {Function} [deps.inTransaction] `(work) => Promise<T>`, defaults to `applications.repository.withTransaction`
 */
export function createReviewPorts({
  applications,
  schemes,
  ai = null,
  ocr = null,
  reviewRepository,
  appendAudit = async () => {},
  inTransaction = applications?.repository?.withTransaction,
  applicantNames = null // optional: async (ownerIds) => Map(ownerId -> display name)
}) {
  if (!applications?.reviewPorts) throw new TypeError('createReviewPorts requires applications.reviewPorts');
  if (!schemes?.getCycleConfiguration || !schemes?.evaluateForCycle) {
    throw new TypeError('createReviewPorts requires schemes.getCycleConfiguration and schemes.evaluateForCycle');
  }
  if (!reviewRepository) throw new TypeError('createReviewPorts requires reviewRepository');

  const m3 = applications.reviewPorts;
  const runTx = typeof inTransaction === 'function' ? inTransaction : (work) => work(undefined);

  async function namesFor(ownerIds) {
    const ids = [...new Set(ownerIds.filter(Boolean))];
    if (!applicantNames || !ids.length) return new Map();
    try {
      return await applicantNames(ids);
    } catch {
      return new Map(); // a name is a convenience: never fail the queue or the case over it
    }
  }

  async function hydrateCase(m3Case, existingReview) {
    if (!m3Case) return null;
    const review = existingReview ?? (await reviewRepository.findByApplicationId(m3Case.application.id))
      ?? emptyReviewRecord(m3Case.application.id);

    const currentDocs = m3Case.documents.filter((doc) => doc.isCurrent);
    const extractions = ocr?.latestForDocuments && currentDocs.length
      ? await ocr.latestForDocuments(currentDocs)
      : [];
    const extractionByKey = new Map(extractions.map((item) => [`${item.documentId}:${item.documentVersion}`, item]));

    const verificationByKey = new Map();
    for (const entry of review.verifications || []) {
      verificationByKey.set(`${entry.documentId}:${entry.documentVersion}`, entry);
    }
    const resolutionByDeficiency = new Map(
      (review.resolutions || []).map((entry) => [entry.deficiencyId, entry])
    );

    const documents = m3Case.documents.map((doc) => {
      const rawExtraction = doc.isCurrent ? extractionByKey.get(`${doc.id}:${doc.version}`) : null;
      const verification = verificationByKey.get(`${doc.id}:${doc.version}`);
      return {
        ...doc,
        ...(rawExtraction ? { extraction: toOcrDto(rawExtraction, m3Case.application) } : {}),
        ...(verification ? { verification } : {})
      };
    });

    const deficiencies = m3Case.deficiencies.map((deficiency) => {
      const resolution = resolutionByDeficiency.get(deficiency.id);
      return resolution
        ? { ...deficiency, resolutionNote: resolution.resolutionNote, resolution }
        : deficiency;
    });

    return {
      ...m3Case,
      documents,
      deficiencies,
      review: {
        confirmedInputs: review.confirmedInputs || [],
        eligibility: review.eligibility ?? null,
        verifications: review.verifications || [],
        resolutions: review.resolutions || [],
        decisions: review.decisions || [],
        reviewNotes: review.reviewNotes || []
      }
    };
  }

  async function getAnalysis(analysisId) {
    if (!ai?.getAnalysis) return null;
    return ai.getAnalysis(analysisId);
  }

  return {
    async listCases({ schemeCode, status } = {}) {
      const items = await m3.listCases({ schemeCode, status });
      const names = await namesFor(items.map((item) => item.ownerId));
      // The owner id is an internal reference: officers get the name, never the id.
      return items.map(({ ownerId, ...item }) => ({ ...item, applicantName: names.get(ownerId) ?? null }));
    },

    async getCase(applicationId) {
      const record = await hydrateCase(await m3.getCase(applicationId));
      if (!record) return null;
      const names = await namesFor([record.application.ownerId]);
      return { ...record, application: { ...record.application, applicantName: names.get(record.application.ownerId) ?? null } };
    },

    async getCaseByDocument(documentId) {
      return hydrateCase(await m3.getCaseByDocument(documentId));
    },

    async getCaseByDeficiency(deficiencyId) {
      return hydrateCase(await m3.getCaseByDeficiency(deficiencyId));
    },

    async getCycleCases(cycleId) {
      let config;
      try {
        config = await schemes.getCycleConfiguration(cycleId);
      } catch (error) {
        // SchemeError carries `status`; other modules use `statusCode`. Accept both.
        if (error?.status === 404 || error?.statusCode === 404) return null;
        throw error;
      }
      const summaries = (await m3.listCases({})).filter((item) => item.cycleId === cycleId);
      const rawCases = (await Promise.all(summaries.map((item) => m3.getCase(item.id)))).filter(Boolean);
      const reviews = reviewRepository.findByApplicationIds
        ? await reviewRepository.findByApplicationIds(rawCases.map((item) => item.application.id))
        : await Promise.all(rawCases.map((item) => reviewRepository.findByApplicationId(item.application.id)));
      const reviewById = new Map(reviews.filter(Boolean).map((item) => [item.applicationId, item]));
      const cases = await Promise.all(
        rawCases.map((item) => hydrateCase(item, reviewById.get(item.application.id) ?? emptyReviewRecord(item.application.id)))
      );
      return {
        schemeVersion: config.schemeVersion,
        meritStrategy: config.meritStrategy,
        cases
      };
    },

    getAnalysis,

    async evaluateConfirmed(caseRecord, confirmedInputs) {
      const inputs = confirmedInputsToNested(confirmedInputs);
      const result = await schemes.evaluateForCycle({
        cycleId: caseRecord.application.cycleId,
        schemeVersion: caseRecord.application.schemeVersion,
        inputs,
        inputSource: 'OFFICER_CONFIRMED'
      });
      return result.outcome;
    },

    async apply(command) {
      const { type, applicationId, expectedRevision, payload, actorId, actorRole = 'OFFICER', at } = command;
      const actor = { id: actorId, role: actorRole };

      try {
        return await runTx(async (session) => {
          const loadReview = async () => (await reviewRepository.findByApplicationId(applicationId, { session }))
            ?? emptyReviewRecord(applicationId);

          let savedCase;
          let reviewRecord;

          switch (type) {
            case 'START_REVIEW': {
              savedCase = await m3.transitionApplication({
                applicationId, expectedRevision, to: 'UNDER_REVIEW', actor, session
              });
              await appendAudit({
                actorId, actorRole, entityType: 'APPLICATION', entityId: applicationId,
                action: 'REVIEW_STARTED', reasonCode: 'OFFICER_REVIEW',
                changedFields: ['status'], revision: savedCase.application.revision
              }, opts(session));
              break;
            }

            case 'REQUEST_CORRECTIONS': {
              for (const item of payload) {
                if (!item.aiProvenance) continue;
                const analysis = await getAnalysis(item.aiProvenance.analysisId);
                if (!analysis || !analysis.current || analysis.applicationId !== applicationId
                  || analysis.audience !== 'OFFICER'
                  || analysis.sourceFingerprint !== item.aiProvenance.sourceFingerprint) {
                  throw new ReviewError('STALE_ANALYSIS', 'AI analysis is unavailable or stale; refresh and re-analyse');
                }
              }
              const deficiencies = payload.map((item) => ({
                target: item.target,
                reason: item.reason,
                ...(item.expectedAction ? { expectedAction: item.expectedAction } : {})
              }));
              savedCase = await m3.transitionApplication({
                applicationId, expectedRevision, to: 'NEEDS_CORRECTION', actor, deficiencies, session
              });
              await appendAudit({
                actorId, actorRole, entityType: 'APPLICATION', entityId: applicationId,
                action: 'CORRECTION_REQUESTED', reasonCode: 'OFFICER_REVIEW',
                changedFields: ['status', 'deficiencies'], revision: savedCase.application.revision
              }, opts(session));
              break;
            }

            case 'VERIFY_DOCUMENT': {
              savedCase = await m3.recordDocumentVerification({
                documentId: payload.documentId,
                documentVersion: payload.documentVersion,
                status: payload.status,
                expectedRevision,
                actor,
                session
              });
              const current = await loadReview();
              reviewRecord = await reviewRepository.save({
                ...current,
                verifications: [...(current.verifications || []), payload],
                updatedAt: new Date(at)
              }, { session });
              await appendAudit({
                actorId, actorRole, entityType: 'DOCUMENT', entityId: payload.documentId,
                action: 'DOCUMENT_VERIFIED', reasonCode: 'OFFICER_REVIEW',
                changedFields: ['verification'],
                revision: savedCase.application.revision,
                documentVersion: payload.documentVersion
              }, opts(session));
              break;
            }

            case 'RESOLVE_DEFICIENCY': {
              savedCase = await m3.resolveDeficiency({
                deficiencyId: payload.deficiencyId,
                expectedRevision,
                actor,
                session
              });
              const current = await loadReview();
              reviewRecord = await reviewRepository.save({
                ...current,
                resolutions: [...(current.resolutions || []), payload],
                updatedAt: new Date(at)
              }, { session });
              await appendAudit({
                actorId, actorRole, entityType: 'DEFICIENCY', entityId: payload.deficiencyId,
                action: 'CORRECTION_RESOLVED', reasonCode: 'OFFICER_REVIEW',
                changedFields: ['deficiencies'],
                revision: savedCase.application.revision
              }, opts(session));
              break;
            }

            case 'CONFIRM_INPUTS': {
              const currentCase = await m3.getCase(applicationId);
              if (!currentCase) throw new ReviewError('NOT_FOUND', 'Review case not found');
              if (currentCase.application.status !== 'UNDER_REVIEW') {
                throw new ReviewError('INVALID_STATE', 'Application must be under review');
              }
              if (currentCase.application.revision !== expectedRevision) {
                throw new ReviewError('STALE_REVISION', 'Application revision changed; refresh the review');
              }
              for (const input of payload.confirmedInputs) {
                const doc = currentCase.documents.find((item) => item.id === input.sourceDocumentId && item.isCurrent);
                if (!doc || doc.version !== input.sourceDocumentVersion) {
                  throw new ReviewError('STALE_DOCUMENT', 'Document version changed; refresh the review');
                }
                if (doc.verificationStatus !== 'VERIFIED_BY_OFFICER') {
                  throw new ReviewError('REVIEW_REQUIRED', 'Confirm inputs only from verified current documents');
                }
              }
              savedCase = await m3.recordReviewConfirmation({ applicationId, expectedRevision, actor, session });
              const current = await loadReview();
              reviewRecord = await reviewRepository.save({
                ...current,
                confirmedInputs: payload.confirmedInputs,
                eligibility: payload.eligibility,
                updatedAt: new Date(at)
              }, { session });
              await appendAudit({
                actorId, actorRole, entityType: 'REVIEW', entityId: applicationId,
                action: 'INPUTS_CONFIRMED', reasonCode: 'OFFICER_REVIEW',
                changedFields: ['confirmedInputs'],
                revision: savedCase.application.revision
              }, opts(session));
              break;
            }

            case 'DECIDE': {
              savedCase = await m3.transitionApplication({
                applicationId, expectedRevision, to: payload.decision, actor, reason: payload.reason, session
              });
              const current = await loadReview();
              reviewRecord = await reviewRepository.save({
                ...current,
                decisions: [...(current.decisions || []), payload],
                updatedAt: new Date(at)
              }, { session });
              await appendAudit({
                actorId, actorRole, entityType: 'APPLICATION', entityId: applicationId,
                action: payload.decision === 'APPROVED' ? 'SCRUTINY_APPROVED' : 'SCRUTINY_REJECTED',
                reasonCode: 'OFFICER_REVIEW',
                changedFields: ['status'],
                revision: savedCase.application.revision
              }, opts(session));
              break;
            }

            default:
              throw new ReviewError('INVALID_INPUT', 'Unknown review command');
          }

          return hydrateCase(savedCase, reviewRecord);
        });
      } catch (error) {
        throw mapAppError(error);
      }
    }
  };
}
