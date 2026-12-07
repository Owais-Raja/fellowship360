// M6 D1 — AI panel contract (presentation only).
// Parent screens own fetching, mutations and authorization. These helpers only
// turn a server report / request outcome into what the panel should display.

/** Display state passed to AiAnalysisPanel as `state`. */
export const AI_PANEL_STATE = Object.freeze({
  IDLE: 'IDLE', // no report yet; offer "Run"
  LOADING: 'LOADING', // POST in flight; disable repeat clicks
  READY: 'READY', // current validated report
  STALE: 'STALE', // report.isStale === true; show banner, Use draft disabled
  UNAVAILABLE: 'UNAVAILABLE', // AI disabled / provider unavailable / quota; manual review continues
  ERROR: 'ERROR' // request failed (timeout, invalid output, conflict, network)
});

/**
 * `provider` value used by every mock report in mocks/aiReportFixtures.js.
 * The panel labels these "Fixture — not live AI output". A real report never
 * uses this value; fixtures are never seeded as live successes.
 */
export const FIXTURE_PROVIDER = 'fixture';

export function isFixtureReport(report) {
  return report?.provider === FIXTURE_PROVIDER;
}

/**
 * Evidence kinds an APPLICANT report may contain. Taken from what the real server sends
 * (buildSnapshot.js): the applicant's own fields, documents, corrections and OCR results.
 * REVIEW_NOTE (internal officer notes) is officer-only and is never shown to an applicant.
 */
export const APPLICANT_VISIBLE_EVIDENCE_KINDS = Object.freeze([
  'APPLICATION_FIELD',
  'DOCUMENT',
  'DEFICIENCY',
  'OCR_FIELD',
  'OCR_STATUS',
  'CHECKLIST'
]);

const ERROR_DESCRIPTIONS = Object.freeze({
  AI_DISABLED: {
    state: AI_PANEL_STATE.UNAVAILABLE,
    title: 'AI analysis is turned off',
    message: 'Continue with the manual review. Nothing has been changed.',
    retryable: false
  },
  AI_UNAVAILABLE: {
    state: AI_PANEL_STATE.UNAVAILABLE,
    title: 'AI analysis is unavailable',
    message: 'The AI service could not be reached. Manual review remains available.',
    retryable: true
  },
  AI_RATE_LIMITED: {
    state: AI_PANEL_STATE.UNAVAILABLE,
    title: 'AI usage limit reached',
    message: 'The AI provider quota was reached. Try again later or continue manually.',
    retryable: true
  },
  AI_TIMEOUT: {
    state: AI_PANEL_STATE.ERROR,
    title: 'AI analysis timed out',
    message: 'The analysis took longer than 30 seconds and was stopped. Manual review remains available.',
    retryable: true
  },
  AI_INVALID_OUTPUT: {
    state: AI_PANEL_STATE.ERROR,
    title: 'AI output was rejected',
    message: 'The response did not pass validation, so it is not shown. Manual review remains available.',
    retryable: true
  },
  AI_SOURCE_CHANGED: {
    state: AI_PANEL_STATE.ERROR,
    title: 'The application changed during analysis',
    message: 'Refresh the application, then run the analysis again.',
    retryable: true
  },
  CONFLICT: {
    state: AI_PANEL_STATE.ERROR,
    title: 'The application has changed',
    message: 'Refresh the application, then run the analysis again.',
    retryable: true
  }
});

/**
 * Maps an ApiError-like `{ status, code, requestId }` to fixed, plain-text UI copy.
 * Server messages are not displayed verbatim, so no unexpected markup or detail leaks in.
 */
export function describeAiError(error) {
  const known = ERROR_DESCRIPTIONS[error?.code];
  const base = known ?? {
    state: AI_PANEL_STATE.ERROR,
    title: 'AI analysis failed',
    message: 'Something went wrong. Manual review remains available.',
    retryable: error?.status === undefined || error.status >= 500
  };
  return { ...base, code: error?.code ?? 'REQUEST_FAILED', requestId: error?.requestId ?? null };
}

/** Precedence: running > error > no report > stale > failed report > ready. */
export function deriveAiPanelState({ report, isRunning = false, error = null } = {}) {
  if (isRunning) return AI_PANEL_STATE.LOADING;
  if (error) return describeAiError(error).state;
  if (!report) return AI_PANEL_STATE.IDLE;
  if (report.isStale) return AI_PANEL_STATE.STALE;
  if (report.status !== 'COMPLETED') return AI_PANEL_STATE.ERROR;
  return AI_PANEL_STATE.READY;
}

/**
 * Use draft is allowed only for a current, completed OFFICER report in READY state.
 * It only calls the parent's onUseDraft callback; it never sends a deficiency.
 */
export function canUseDraft({ report, state }) {
  return (
    state === AI_PANEL_STATE.READY &&
    report?.audience === 'OFFICER' &&
    report.status === 'COMPLETED' &&
    report.isStale === false
  );
}
