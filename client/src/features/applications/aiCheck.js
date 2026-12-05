// Display logic for the applicant's "Check my application" (M3, A5).
// The states and their precedence follow M6's AiAnalysisPanel contract
// (feature/m6-panel-contract-fixtures, panelContract.js), so this panel can be
// swapped for M6's component once it is merged, without changing the page.
// Everything here is plain data: model text is rendered as React text only and
// links are built from validated targets, never from model-supplied URLs.
import { correctionForDocument, documentLabel, fieldLabel } from './fields.js';

export const AI_CHECK_STATE = Object.freeze({
  IDLE: 'IDLE',
  LOADING: 'LOADING',
  READY: 'READY',
  STALE: 'STALE',
  UNAVAILABLE: 'UNAVAILABLE',
  ERROR: 'ERROR'
});

/** Reports from mock fixtures use this provider and are labelled as such (same convention as M6). */
export const FIXTURE_PROVIDER = 'fixture';

export const AI_CHECK_STATUSES = Object.freeze(['DRAFT', 'NEEDS_CORRECTION']);
export const canRunAiCheck = (application) => AI_CHECK_STATUSES.includes(application?.status);

const MANUAL = 'You can still finish and submit your application without this check.';

const ERRORS = Object.freeze({
  AI_DISABLED: { state: AI_CHECK_STATE.UNAVAILABLE, title: 'The application check is turned off', retryable: false },
  AI_UNAVAILABLE: { state: AI_CHECK_STATE.UNAVAILABLE, title: 'The application check is unavailable right now', retryable: true },
  AI_RATE_LIMITED: { state: AI_CHECK_STATE.UNAVAILABLE, title: 'Too many checks right now. Try again in a few minutes', retryable: true },
  AI_TIMEOUT: { state: AI_CHECK_STATE.ERROR, title: 'The check took too long and was stopped', retryable: true },
  AI_INVALID_OUTPUT: { state: AI_CHECK_STATE.ERROR, title: 'The check could not produce a reliable result, so nothing is shown', retryable: true },
  AI_SOURCE_CHANGED: { state: AI_CHECK_STATE.ERROR, title: 'Your application changed while it was being checked', retryable: true, reload: true },
  CONFLICT: { state: AI_CHECK_STATE.ERROR, title: 'Your application changed since this page was loaded', retryable: true, reload: true }
});

/** Fixed plain-text copy per error code; the server's message is never shown verbatim. */
export function describeAiCheckError(error) {
  const known = ERRORS[error?.code];
  const base = known ?? {
    state: AI_CHECK_STATE.ERROR,
    title: 'The check could not be run',
    retryable: error?.status === undefined || error.status >= 500
  };
  return {
    reload: false,
    ...base,
    message: base.reload ? `Reload the application, then run the check again. ${MANUAL}` : MANUAL,
    code: error?.code ?? 'REQUEST_FAILED',
    requestId: error?.requestId ?? null
  };
}

/** Precedence: running > error > no report > stale > failed report > ready. */
export function deriveAiCheckState({ report, isRunning = false, error = null } = {}) {
  if (isRunning) return AI_CHECK_STATE.LOADING;
  if (error) return describeAiCheckError(error).state;
  if (!report) return AI_CHECK_STATE.IDLE;
  if (report.isStale) return AI_CHECK_STATE.STALE;
  if (report.status !== 'COMPLETED') return AI_CHECK_STATE.ERROR;
  return AI_CHECK_STATE.READY;
}

/**
 * Where a finding points, built only from the validated target and the
 * application's own data. `inScope` is false when the applicant cannot change
 * that item now (for example outside the officer's correction request).
 */
export function findingLink(target, application) {
  if (!target) return null;
  const parts = [];
  let href = null;
  let inScope = true;
  if (target.field) {
    parts.push(fieldLabel(target.field));
    href = `#field-${target.field}`;
    if (!application.editableFields.includes(target.field)) inScope = false;
  }
  if (target.documentId) {
    const doc = application.documents.find((item) => item.id === target.documentId);
    parts.push(doc ? documentLabel(doc.type) : 'Document');
    if (doc && !href) href = `#document-${doc.type}`;
    const uploadable = application.status === 'DRAFT' || Boolean(correctionForDocument(application, target.documentId));
    if (!doc || !uploadable) inScope = false;
  }
  return { label: parts.join(' and ') || 'Application', href, inScope };
}

const show = (value) => (value === null || value === undefined || value === '' ? 'unknown' : String(value));

/** One plain-language line per evidence item; unknown values are shown as unknown, never as 0. */
export function describeEvidence(item, application) {
  const doc = item.documentId ? application.documents.find((candidate) => candidate.id === item.documentId) : null;
  const docName = doc ? documentLabel(doc.type) : 'Document';
  const version = item.documentVersion ? ` version ${item.documentVersion}` : '';
  switch (item.kind) {
    case 'APPLICATION_FIELD':
      return `Your saved ${fieldLabel(item.field)}: ${show(item.value)}`;
    case 'OCR_FIELD':
      return `Read from your ${docName}${version} (needs confirmation): ${show(item.value)}`;
    case 'OCR_STATUS':
      return `Your ${docName}${version} could not be read automatically (${show(item.status)})`;
    case 'CHECKLIST':
      return `${documentLabel(item.field ?? item.documentType)}: ${show(item.status).toLowerCase()}`;
    default:
      return 'Information from your application';
  }
}
