// Pure review operations. Persistence, authorization and application transitions
// are supplied by the owning modules when the shared scaffold lands.
import { OCR_DECLARED_FIELD_BY_SCHEME } from '../ocr/contracts.js';

export class ReviewError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ReviewError';
    this.code = code;
    this.status = code === 'INVALID_INPUT' ? 400 : code === 'FORBIDDEN' ? 403 : code === 'NOT_FOUND' ? 404 : 409;
  }
}

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ReviewError('INVALID_INPUT', `${name} is required`);
  }
  return value.trim();
};

const requireField = (value) => {
  const field = requireText(value, 'field');
  const parts = field.split('.');
  if (parts.length < 2 || parts.some((part) => !/^[A-Za-z][A-Za-z0-9]*$/.test(part)
    || ['constructor', 'prototype', '__proto__'].includes(part))) {
    throw new ReviewError('INVALID_INPUT', 'Invalid field target');
  }
  return field;
};

const requireVersion = (value, name) => {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new ReviewError('INVALID_INPUT', `${name} must be a positive integer`);
  }
  return value;
};

const requireRevision = (application, expectedRevision) => {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
    throw new ReviewError('INVALID_INPUT', 'expectedRevision must be a positive integer');
  }
  if (application.revision !== expectedRevision) {
    throw new ReviewError('STALE_REVISION', 'Application revision changed; refresh the review');
  }
};

const requireOfficer = (actor) => {
  if (!actor || !['OFFICER', 'ADMIN'].includes(actor.role) || !actor.id) {
    throw new ReviewError('FORBIDDEN', 'Officer or admin access required');
  }
};

const requireUnderReview = (application) => {
  if (application.status !== 'UNDER_REVIEW') {
    throw new ReviewError('INVALID_STATE', 'Application must be under review');
  }
};

const currentDocument = (documents, id, version) => {
  const document = documents.find((item) => item.id === id && item.isCurrent);
  if (!document || document.version !== version) {
    throw new ReviewError('STALE_DOCUMENT', 'Document version changed; refresh the review');
  }
  return document;
};

const actionMeta = (actor, now) => {
  requireOfficer(actor);
  const at = new Date(now);
  if (Number.isNaN(at.getTime())) throw new ReviewError('INVALID_INPUT', 'Invalid action time');
  return { actorId: actor.id, at: at.toISOString() };
};

export function prepareStartReview({ application, expectedRevision, actor, now }) {
  requireOfficer(actor);
  requireRevision(application, expectedRevision);
  if (!['SUBMITTED', 'RESUBMITTED'].includes(application.status)) {
    throw new ReviewError('INVALID_STATE', 'Only submitted applications can enter review');
  }
  return { applicationId: application.id, expectedRevision, transition: 'UNDER_REVIEW', ...actionMeta(actor, now) };
}

export function prepareDeficiencies({ application, documents, items, expectedRevision, actor, now, validateAnalysis }) {
  requireOfficer(actor);
  requireRevision(application, expectedRevision);
  requireUnderReview(application);
  if (!Array.isArray(items) || !items.length) {
    throw new ReviewError('INVALID_INPUT', 'At least one deficiency is required');
  }
  const meta = actionMeta(actor, now);
  return items.map((item) => {
    const target = item?.target;
    if (!target || (!target.field && !target.documentId)) {
      throw new ReviewError('INVALID_INPUT', 'A field or document target is required');
    }
    const normalizedTarget = {
      ...(target.field ? { field: requireField(target.field) } : {}),
      ...(target.documentId ? {
        documentId: requireText(target.documentId, 'target.documentId'),
        documentVersion: requireVersion(target.documentVersion, 'target.documentVersion')
      } : {})
    };
    if (!target.documentId && target.documentVersion !== undefined) {
      throw new ReviewError('INVALID_INPUT', 'documentVersion requires documentId');
    }
    if (normalizedTarget.documentId) {
      currentDocument(documents, normalizedTarget.documentId, normalizedTarget.documentVersion);
    }
    if (item.aiProvenance) {
      const analysisId = requireText(item.aiProvenance.analysisId, 'analysisId');
      const sourceFingerprint = requireText(item.aiProvenance.sourceFingerprint, 'sourceFingerprint');
      if (typeof validateAnalysis !== 'function' || !validateAnalysis({
        analysisId, sourceFingerprint, applicationId: application.id, audience: 'OFFICER'
      })) {
        throw new ReviewError('STALE_ANALYSIS', 'AI analysis is unavailable or stale; refresh and re-analyse');
      }
    }
    const expectedAction = item.expectedAction == null || (typeof item.expectedAction === 'string' && !item.expectedAction.trim())
      ? undefined
      : requireText(item.expectedAction, 'expectedAction');
    return {
      applicationId: application.id,
      target: normalizedTarget,
      reason: requireText(item.reason, 'reason'),
      ...(expectedAction ? { expectedAction } : {}),
      status: 'OPEN',
      opened: meta,
      ...(item.aiProvenance ? { aiProvenance: {
        analysisId: requireText(item.aiProvenance.analysisId, 'analysisId'),
        sourceFingerprint: requireText(item.aiProvenance.sourceFingerprint, 'sourceFingerprint')
      } } : {})
    };
  });
}

export function prepareResolution({ application, deficiency, documents, expectedRevision, resolutionNote, actor, now }) {
  requireOfficer(actor);
  requireRevision(application, expectedRevision);
  requireUnderReview(application);
  if (deficiency.applicationId !== application.id || deficiency.status !== 'RESPONDED') {
    throw new ReviewError('INVALID_STATE', 'Only a responded deficiency in this application can be resolved');
  }
  if (deficiency.target.documentId) {
    const replacement = documents.find((item) => item.isCurrent
      && (item.id === deficiency.target.documentId || item.replacesDocumentId === deficiency.target.documentId));
    if (!replacement || replacement.version <= deficiency.target.documentVersion || replacement.verificationStatus !== 'VERIFIED_BY_OFFICER') {
      throw new ReviewError('REVIEW_REQUIRED', 'Verify the current replacement before resolving');
    }
  }
  return { deficiencyId: deficiency.id, status: 'RESOLVED', resolutionNote: requireText(resolutionNote, 'resolutionNote'), resolved: actionMeta(actor, now) };
}

const DEFAULT_VERIFICATION_METHOD = 'MANUAL_DOCUMENT_INSPECTION';

export function prepareVerification({ application, document, documentVersion, status, method, reason, evidenceRef, actor, now }) {
  requireUnderReview(application);
  requireOfficer(actor);
  if (!document.isCurrent || document.version !== documentVersion) {
    throw new ReviewError('STALE_DOCUMENT', 'Document version changed; refresh the review');
  }
  if (!['VERIFIED_BY_OFFICER', 'NEEDS_CORRECTION'].includes(status)) {
    throw new ReviewError('INVALID_INPUT', 'Invalid verification status');
  }
  // Verifying needs no note and the usual method is the default; flagging a document must say what is wrong.
  const flagged = status === 'NEEDS_CORRECTION';
  return {
    documentId: document.id,
    documentVersion: requireVersion(documentVersion, 'documentVersion'),
    status,
    method: method == null || method === '' ? DEFAULT_VERIFICATION_METHOD : requireText(method, 'method'),
    reason: flagged || (reason != null && reason !== '') ? requireText(reason, 'reason') : '',
    evidenceRef: evidenceRef == null ? null : requireText(evidenceRef, 'evidenceRef'),
    ...actionMeta(actor, now)
  };
}

function readOcrCandidate(document, field, schemeCode) {
  const candidates = document?.extraction?.candidates;
  if (Array.isArray(candidates)) {
    const schemeMap = OCR_DECLARED_FIELD_BY_SCHEME[schemeCode] || {};
    const match = candidates.find((candidate) => candidate?.status === 'FOUND'
      && (candidate.field === field || schemeMap[candidate.field] === field));
    return match ? match.value : undefined;
  }
  return candidates?.[field];
}

/** The applicant-declared value at a dotted path such as "academics.pgPercent", or null when absent. */
export function declaredValueAt(application, field) {
  let value = application?.declaredData ?? application?.declared ?? null;
  for (const key of String(field).split('.')) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, key)) return null;
    value = value[key];
  }
  return value ?? null;
}

export function prepareConfirmedInputs({ application, documents, confirmedInputs, expectedRevision, actor, now }) {
  requireOfficer(actor);
  requireRevision(application, expectedRevision);
  requireUnderReview(application);
  if (!Array.isArray(confirmedInputs) || !confirmedInputs.length) {
    throw new ReviewError('INVALID_INPUT', 'At least one confirmed input is required');
  }
  const fields = new Set();
  const meta = actionMeta(actor, now);
  return confirmedInputs.map((input) => {
    const field = requireField(input.field);
    if (fields.has(field)) throw new ReviewError('INVALID_INPUT', 'Confirmed input fields must be unique');
    fields.add(field);
    if (input.value === null || input.value === undefined || input.value === '') {
      throw new ReviewError('INVALID_INPUT', 'Confirmed input value is required');
    }
    const sourceDocumentId = requireText(input.sourceDocumentId, 'sourceDocumentId');
    const sourceDocumentVersion = requireVersion(input.sourceDocumentVersion, 'sourceDocumentVersion');
    const document = currentDocument(documents, sourceDocumentId, sourceDocumentVersion);
    if (document.verificationStatus !== 'VERIFIED_BY_OFFICER') {
      throw new ReviewError('REVIEW_REQUIRED', 'Confirm inputs only from verified current documents');
    }
    const ocrCandidate = readOcrCandidate(document, field, application.schemeCode);
    const differsFromOcr = ocrCandidate !== undefined && ocrCandidate !== null && ocrCandidate !== input.value;
    const ocrOverrideReason = input.ocrOverrideReason == null ? null : requireText(input.ocrOverrideReason, 'ocrOverrideReason');
    if (differsFromOcr && !ocrOverrideReason) {
      throw new ReviewError('INVALID_INPUT', 'Reason is required when correcting an OCR candidate');
    }
    // Remember what the applicant had declared when the officer confirmed, so a later change to the
    // declared value invalidates this confirmation (spec §7) without blocking legitimate OCR overrides.
    return { field, value: input.value, sourceDocumentId, sourceDocumentVersion, ocrOverrideReason,
      declaredAtConfirmation: declaredValueAt(application, field), confirmed: meta };
  });
}

export function officerReviewSnapshot({ application, documents, deficiencies, review, documentRequirements = [], allowedFieldTargets = [], allowedConfirmedInputFields = [] }) {
  return {
    applicationId: application.id,
    revision: application.revision,
    status: application.status,
    cycleId: application.cycleId,
    schemeCode: application.schemeCode,
    schemeVersion: application.schemeVersion,
    applicantName: application.applicantName ?? null,
    // The applicant's profile as submitted, and (approved cases only) their bank details. Both are read-only for officers.
    applicantProfile: structuredClone(application.applicantProfile ?? null),
    bank: structuredClone(application.bank ?? null),
    submittedAt: application.submittedAt ?? null,
    deletionRequestedAt: application.deletionRequestedAt ?? null,
    timeline: (application.timeline || []).map(({ at, from, to, actorRole }) => ({ at, from, to, actorRole })),
    declared: structuredClone(application.declaredData ?? application.declared ?? null),
    evaluation: structuredClone(application.evaluation || null),
    documentRequirements: documentRequirements.map(({ type, required }) => ({ type, required: Boolean(required) })),
    allowedFieldTargets: [...allowedFieldTargets],
    allowedConfirmedInputFields: [...allowedConfirmedInputFields],
    documents: documents.map(({ id, type, version, isCurrent, verificationStatus, mediaType, sizeBytes, uploadedAt, extraction, verification }) => ({
      id, type, version, isCurrent, verificationStatus,
      ...(mediaType ? { mediaType } : {}),
      ...(sizeBytes != null ? { sizeBytes } : {}),
      ...(uploadedAt ? { uploadedAt } : {}),
      ...(extraction ? { extraction: structuredClone(extraction) } : {}),
      ...(verification ? { verification: structuredClone(verification) } : {})
    })),
    deficiencies: structuredClone(deficiencies),
    review: structuredClone(review)
  };
}

export function applicantDeficiencies(deficiencies) {
  return deficiencies.map(({ id, target, status, reason, expectedAction, response, resolution }) => ({
    id, target: structuredClone(target), status, reason, expectedAction,
    ...(response ? { response: structuredClone(response) } : {}),
    ...(resolution?.applicantVisibleReason ? { resolutionReason: resolution.applicantVisibleReason } : {})
  }));
}
