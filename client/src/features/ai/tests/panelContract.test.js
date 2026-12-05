import { describe, expect, it } from 'vitest';
import { AI_PANEL_STATE as S, canUseDraft, deriveAiPanelState, describeAiError } from '../panelContract.js';
import { aiErrorFixtures, aiReportFixtures } from '../mocks/aiReportFixtures.js';

const apiError = ({ status, body }) => ({ status, code: body.error.code, message: body.error.message, requestId: body.meta.requestId });

describe('deriveAiPanelState', () => {
  it('maps report/request outcomes to panel states', () => {
    expect(deriveAiPanelState({ report: null })).toBe(S.IDLE);
    expect(deriveAiPanelState({ report: null, isRunning: true })).toBe(S.LOADING);
    expect(deriveAiPanelState({ report: aiReportFixtures.officerMismatch.data })).toBe(S.READY);
    expect(deriveAiPanelState({ report: aiReportFixtures.officerMismatchCached.data })).toBe(S.READY);
    expect(deriveAiPanelState({ report: aiReportFixtures.officerMismatchStale.data })).toBe(S.STALE);
    expect(deriveAiPanelState({ report: { ...aiReportFixtures.officerMismatch.data, status: 'FAILED' } })).toBe(S.ERROR);
  });

  it('running takes precedence over a previous error or report', () => {
    expect(deriveAiPanelState({ report: aiReportFixtures.officerMismatch.data, isRunning: true, error: apiError(aiErrorFixtures.timeout) })).toBe(S.LOADING);
  });

  it('a failed rerun is shown as the failure, not as the old report', () => {
    expect(deriveAiPanelState({ report: aiReportFixtures.officerMismatch.data, error: apiError(aiErrorFixtures.timeout) })).toBe(S.ERROR);
  });

  it.each([
    ['disabled', S.UNAVAILABLE, false],
    ['unavailable', S.UNAVAILABLE, true],
    ['rateLimited', S.UNAVAILABLE, true],
    ['timeout', S.ERROR, true],
    ['invalidOutput', S.ERROR, true],
    ['sourceChanged', S.ERROR, true],
    ['staleRevision', S.ERROR, true]
  ])('%s error → %s (retryable %s)', (key, state, retryable) => {
    const error = apiError(aiErrorFixtures[key]);
    expect(deriveAiPanelState({ error })).toBe(state);
    expect(describeAiError(error)).toMatchObject({ state, retryable, requestId: 'fixture-request' });
  });

  it('describes unknown and network errors without echoing server text', () => {
    const described = describeAiError({ status: 500, code: 'INTERNAL_ERROR', message: '<b>stack trace</b>' });
    expect(described.state).toBe(S.ERROR);
    expect(described.message).not.toContain('stack');
    expect(describeAiError(new TypeError('Failed to fetch'))).toMatchObject({ state: S.ERROR, retryable: true, code: 'REQUEST_FAILED' });
  });
});

describe('canUseDraft', () => {
  const ready = (report) => ({ report, state: deriveAiPanelState({ report }) });

  it('allows a current officer report, including a cached one', () => {
    expect(canUseDraft(ready(aiReportFixtures.officerMismatch.data))).toBe(true);
    expect(canUseDraft(ready(aiReportFixtures.officerMismatchCached.data))).toBe(true);
  });

  it('blocks stale, failed, loading and errored reports', () => {
    expect(canUseDraft(ready(aiReportFixtures.officerMismatchStale.data))).toBe(false);
    expect(canUseDraft(ready({ ...aiReportFixtures.officerMismatch.data, status: 'FAILED' }))).toBe(false);
    expect(canUseDraft({ report: aiReportFixtures.officerMismatch.data, state: S.LOADING })).toBe(false);
    expect(canUseDraft({ report: aiReportFixtures.officerMismatch.data, state: S.ERROR })).toBe(false);
  });

  it('blocks a stale report even if the caller passes READY', () => {
    expect(canUseDraft({ report: aiReportFixtures.officerMismatchStale.data, state: S.READY })).toBe(false);
  });

  it('never allows drafts for the applicant audience', () => {
    expect(canUseDraft(ready(aiReportFixtures.applicantClean.data))).toBe(false);
    expect(canUseDraft(ready(aiReportFixtures.applicantMissingDocument.data))).toBe(false);
  });
});
