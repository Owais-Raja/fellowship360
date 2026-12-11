import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../../../api/client.js';
import { AI_CHECK_STATE, describeAiCheckError, describeEvidence, deriveAiCheckState, findingLink } from '../aiCheck.js';
import { aiCheckEnvelope, aiCheckErrors, aiCheckReports } from '../mocks/aiCheckFixtures.js';
import { applicationsHandlers } from '../mocks/handlers.js';
import { fakeRequest, fixtures, renderApp } from './renderWithProviders.jsx';

afterEach(cleanup);

const details = fixtures['GET /applications/:id'];
const draft = details.draftComplete.data;
const responded = details.responded.data;
const correctionApp = details.needsCorrection.data;
const submitted = details.submitted.data;
const emptyNos = fixtures['POST /applications'].response201.data;
const { draftMismatch, draftClean, draftStale, correction } = aiCheckReports;

const aiError = (code) => new ApiError({ ...aiCheckErrors[code], message: 'server text that must not be shown', requestId: 'req-ai-1' });
const step = (name) => userEvent.click(screen.getByRole('link', { name: new RegExp(name) }));
const checkPanel = () => screen.getByRole('region', { name: 'Check my application (optional)' });
const aiPath = (application) => `/applications/${application.id}/ai-check`;

async function openSubmitStep(application, table) {
  const request = fakeRequest({ [`GET /applications/${application.id}`]: application, ...table });
  renderApp(`/applications/${application.id}`, { request });
  await screen.findByRole('heading', { name: `${application.schemeCode} application` });
  await step('Review and submit');
  return request;
}

describe('AI check display logic', () => {
  it('follows M6\'s state precedence: running > error > none > stale > failed > ready', () => {
    const ready = draftMismatch.data;
    expect(deriveAiCheckState({ report: ready, isRunning: true, error: aiError('AI_TIMEOUT') })).toBe(AI_CHECK_STATE.LOADING);
    expect(deriveAiCheckState({ report: ready, error: aiError('AI_RATE_LIMITED') })).toBe(AI_CHECK_STATE.UNAVAILABLE);
    expect(deriveAiCheckState({ report: ready, error: aiError('AI_TIMEOUT') })).toBe(AI_CHECK_STATE.ERROR);
    expect(deriveAiCheckState({ report: null })).toBe(AI_CHECK_STATE.IDLE);
    expect(deriveAiCheckState({ report: draftStale.data })).toBe(AI_CHECK_STATE.STALE);
    expect(deriveAiCheckState({ report: { ...ready, status: 'FAILED' } })).toBe(AI_CHECK_STATE.ERROR);
    expect(deriveAiCheckState({ report: ready })).toBe(AI_CHECK_STATE.READY);
  });

  it('maps every AI error code to fixed copy that keeps the manual path open', () => {
    for (const code of Object.keys(aiCheckErrors)) {
      const described = describeAiCheckError(aiError(code));
      expect(described.message).toMatch(/submit your application without this check/);
      expect(described.title).not.toMatch(/server text/);
      expect(described.reload).toBe(['CONFLICT', 'AI_SOURCE_CHANGED'].includes(code));
    }
    expect(describeAiCheckError(aiError('AI_DISABLED')).retryable).toBe(false);
    expect(describeAiCheckError(new ApiError({ status: 403, code: 'FORBIDDEN', message: 'x' })).retryable).toBe(false);
  });

  it('builds links only from the target and marks items outside the correction scope', () => {
    const marksheet = responded.documents.find((doc) => doc.type === 'MARKSHEET').id;
    expect(findingLink({ field: 'academics.pgPercent', documentId: marksheet }, draft))
      .toEqual({ label: 'Postgraduate percentage and Marksheet', href: '#field-academics.pgPercent', inScope: true });
    expect(findingLink({ field: 'profile.category' }, draft).inScope).toBe(true);
    expect(findingLink({ field: 'profile.category' }, responded).inScope).toBe(false);
    expect(findingLink({ field: 'academics.pgPercent', documentId: marksheet }, responded).inScope).toBe(true);
    const photo = responded.documents.find((doc) => doc.type === 'PHOTO').id;
    expect(findingLink({ documentId: photo }, responded)).toMatchObject({ href: '#document-PHOTO', inScope: false });
    expect(findingLink({ documentId: 'unknown-doc' }, draft)).toMatchObject({ href: null, inScope: false });
  });

  it('describes evidence in plain words and shows a missing value as unknown, never 0', () => {
    const [declared, ocr] = draftMismatch.data.evidence;
    expect(describeEvidence(declared, draft)).toBe('Your saved Postgraduate percentage: 78');
    expect(describeEvidence(ocr, draft)).toBe('Read from your Marksheet version 1 (needs confirmation): 72');
    expect(describeEvidence({ ...ocr, value: null }, draft)).toMatch(/: unknown$/);
    expect(describeEvidence({ id: 'x', kind: 'OCR_STATUS', documentId: ocr.documentId, documentVersion: 1, status: 'FAILED' }, draft))
      .toBe('Your Marksheet version 1 could not be read automatically (FAILED)');
  });
});

describe('ApplicationPage: Check my application', () => {
  it('runs on the saved revision, shows sourced findings and links to the field', async () => {
    const request = await openSubmitStep(draft, {
      [`GET ${aiPath(draft)}`]: null,
      [`POST ${aiPath(draft)}`]: draftMismatch.data
    });
    const panel = checkPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Check my application' }));
    const finding = await within(panel).findByTestId('ai-finding');
    expect(request.calls.find((call) => call.method === 'POST').body).toEqual({ expectedRevision: draft.revision });
    expect(within(finding).getByText('Please check')).toBeTruthy();
    expect(within(finding).getByText('Postgraduate percentage and Marksheet')).toBeTruthy();
    expect(within(finding).getByText('Your saved Postgraduate percentage: 78')).toBeTruthy();
    expect(within(finding).getByText('Read from your Marksheet version 1 (needs confirmation): 72')).toBeTruthy();
    expect(within(panel).getByText('Fixture — not live AI output.')).toBeTruthy();
    expect(within(panel).getByText('Values read from documents need human confirmation.')).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Check again' })).toBeTruthy();
    // Advisory only: submission is still available.
    expect(screen.getByRole('button', { name: 'Submit application' }).disabled).toBe(false);

    await userEvent.click(within(finding).getByRole('link', { name: /Go to Postgraduate percentage/ }));
    const input = await screen.findByLabelText(/Postgraduate percentage/);
    expect(document.activeElement).toBe(input);
  });

  it('shows the saved report and says when nothing was found', async () => {
    await openSubmitStep(draft, { [`GET ${aiPath(draft)}`]: draftClean.data });
    expect(await within(checkPanel()).findByText('The check found nothing to point out.')).toBeTruthy();
  });

  it('cannot run while edits are unsaved', async () => {
    const request = fakeRequest({ [`GET /applications/${draft.id}`]: draft, [`GET ${aiPath(draft)}`]: null });
    renderApp(`/applications/${draft.id}`, { request });
    const input = await screen.findByLabelText(/Postgraduate percentage/);
    await userEvent.clear(input);
    await userEvent.type(input, '80');
    await step('Review and submit');
    expect(within(checkPanel()).getByRole('button', { name: 'Check my application' }).disabled).toBe(true);
    expect(within(checkPanel()).getByText(/Save your changes first/)).toBeTruthy();
  });

  it('marks the report stale after a save and keeps it until the check runs again', async () => {
    const saved = { ...draft, revision: draft.revision + 1, declaredData: { ...draft.declaredData, academics: { ...draft.declaredData.academics, pgPercent: 72 } } };
    const request = fakeRequest({
      [`GET /applications/${draft.id}`]: draft,
      [`PATCH /applications/${draft.id}`]: saved,
      [`GET ${aiPath(draft)}`]: ({ calls }) => (calls.some((call) => call.method === 'PATCH') ? draftStale.data : draftMismatch.data)
    });
    renderApp(`/applications/${draft.id}`, { request });
    await screen.findByRole('heading', { name: 'NFST application' });
    await step('Review and submit');
    await within(checkPanel()).findByTestId('ai-finding');
    expect(screen.queryByTestId('ai-stale')).toBeNull();

    await step('Your details');
    const input = screen.getByLabelText(/Postgraduate percentage/);
    await userEvent.clear(input);
    await userEvent.type(input, '72');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await screen.findByText(/^Saved at/);
    await step('Review and submit');
    expect((await screen.findByTestId('ai-stale')).textContent).toMatch(/changed since this check ran/);
    expect(within(checkPanel()).getByText(/cached result/)).toBeTruthy();
  });

  it('explains an unavailable check without blocking submission and never shows the server text', async () => {
    await openSubmitStep(draft, { [`GET ${aiPath(draft)}`]: null, [`POST ${aiPath(draft)}`]: aiError('AI_UNAVAILABLE') });
    await userEvent.click(within(checkPanel()).getByRole('button', { name: 'Check my application' }));
    const alert = await within(checkPanel()).findByRole('alert');
    expect(alert.textContent).toMatch(/unavailable right now.*submit your application without this check.*Reference: req-ai-1/);
    expect(screen.queryByText(/server text/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Submit application' }).disabled).toBe(false);
  });

  it('offers a reload when the application changed during the check', async () => {
    const request = await openSubmitStep(draft, { [`GET ${aiPath(draft)}`]: null, [`POST ${aiPath(draft)}`]: aiError('AI_SOURCE_CHANGED') });
    await userEvent.click(within(checkPanel()).getByRole('button', { name: 'Check my application' }));
    await userEvent.click(await within(checkPanel()).findByRole('button', { name: 'Reload application' }));
    await waitFor(() => expect(request.calls.filter((call) => call.path === `/applications/${draft.id}`).length).toBe(2));
    expect(within(checkPanel()).queryByRole('alert')).toBeNull();
  });

  it('renders model text as plain text', async () => {
    const hostile = { ...draftMismatch.data, summary: '<img src=x onerror="alert(1)"> Summary', findings: [{ ...draftMismatch.data.findings[0], message: '<a href="https://evil.test">click</a>' }] };
    await openSubmitStep(draft, { [`GET ${aiPath(draft)}`]: hostile });
    const panel = checkPanel();
    expect(await within(panel).findByText('<img src=x onerror="alert(1)"> Summary')).toBeTruthy();
    expect(panel.querySelector('img')).toBeNull();
    expect([...panel.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual(['#field-academics.pgPercent']);
  });

  it('is not offered once the application is submitted', async () => {
    renderApp(`/applications/${submitted.id}`, { request: fakeRequest({ [`GET /applications/${submitted.id}`]: submitted }) });
    await screen.findByRole('heading', { name: `${submitted.schemeCode} application` });
    expect(screen.queryByRole('region', { name: 'Check my application (optional)' })).toBeNull();
  });

  it('comes before the Submit button, so it is read first', async () => {
    await openSubmitStep(draft, { [`GET ${aiPath(draft)}`]: null });
    const panel = checkPanel();
    const submit = screen.getByRole('button', { name: 'Submit application' });
    expect(panel.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('ApplicationPage: correction mode', () => {
  const openCorrection = async (application, table) => {
    const request = fakeRequest({ [`GET /applications/${application.id}`]: application, ...table });
    renderApp(`/applications/${application.id}`, { request });
    await screen.findByRole('heading', { name: `${application.schemeCode} application` });
    return request;
  };

  it('explains the scope and points only in-scope findings to editable items', async () => {
    await openCorrection(responded, { [`GET ${aiPath(responded)}`]: correction.data });
    expect(screen.getByText(/change only what the officer asked about/)).toBeTruthy();
    const findings = await within(checkPanel()).findAllByTestId('ai-finding');
    expect(within(findings[0]).getByRole('link', { name: /Go to Postgraduate percentage/ })).toBeTruthy();
    expect(within(findings[1]).queryByRole('link')).toBeNull();
    expect(findings[1].textContent).toMatch(/cannot change this item at the moment/);
  });

  it('opens the right step from the checklist and from a finding', async () => {
    await openCorrection(correctionApp, { [`GET ${aiPath(correctionApp)}`]: null });
    const checklist = screen.getByRole('region', { name: /Fix 1 thing/ });
    await userEvent.click(within(checklist).getByRole('link', { name: /Upload a new marksheet/ }));
    expect(await screen.findByTestId('document-state-MARKSHEET')).toBeTruthy();
    await userEvent.click(within(checklist).getByRole('link', { name: /Change postgraduate percentage/i }));
    expect(document.activeElement).toBe(await screen.findByLabelText(/Postgraduate percentage/));
    cleanup();

    const request = fakeRequest({ [`GET /applications/${emptyNos.id}`]: emptyNos, [`GET ${aiPath(emptyNos)}`]: null });
    renderApp(`/applications/${emptyNos.id}`, { request });
    await screen.findByRole('heading', { name: `${emptyNos.schemeCode} application` });
    await step('Review and submit');
    await userEvent.click(screen.getByRole('link', { name: 'Family income certificate' }));
    expect(await screen.findByTestId('document-state-INCOME_CERTIFICATE')).toBeTruthy();
  });
});

describe('mock handlers', () => {
  const callMock = async (method, revision) => {
    const handler = applicationsHandlers.find((item) => item.info.method === method && item.info.path.endsWith('/applications/:id/ai-check'));
    const url = `http://localhost/api/v1/applications/${draft.id}/ai-check`;
    const init = method === 'POST' ? { method, body: JSON.stringify({ expectedRevision: revision }), headers: { 'content-type': 'application/json' } } : { method };
    const result = await handler.run({ request: new Request(url, init) });
    return { status: result.response.status, body: await result.response.json() };
  };

  it('serve no saved report, and a fixture report only for a recorded revision', async () => {
    expect(await callMock('GET')).toEqual({ status: 200, body: aiCheckEnvelope(null) });
    const ok = await callMock('POST', draft.revision);
    expect([ok.status, ok.body.data.provider, ok.body.data.applicationRevision]).toEqual([200, 'fixture', draft.revision]);
    expect((await callMock('POST', 999)).status).toBe(409);
  });
});
