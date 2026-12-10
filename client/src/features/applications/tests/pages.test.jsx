import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../../../api/client.js';
import schemeFixtures from '../../schemes/mocks/schemeFixtures.json';
import { apiErrorFrom, fakeRequest, fixtures, renderApp } from './renderWithProviders.jsx';

afterEach(cleanup);

const details = fixtures['GET /applications/:id'];
const draft = details.draftComplete.data;
const correction = details.needsCorrection.data;
const responded = details.responded.data;
const submitted = fixtures['POST /applications/:id/submit'].response200.data;
const emptyNos = fixtures['POST /applications'].response201.data;
const myList = fixtures['GET /applications/my'].response200.data;

const docId = (application, type) => application.documents.find((doc) => doc.type === type).id;
const step = (name) => userEvent.click(screen.getByRole('button', { name: new RegExp(name) }));

describe('MyApplicationsPage', () => {
  it('lists the applicant\'s applications with status and links', async () => {
    renderApp('/applications', { request: fakeRequest({ 'GET /applications/my': myList }) });
    const rows = (await screen.findAllByRole('row')).slice(1); // skip the header row
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Correction needed')).toBeTruthy();
    expect(within(rows[1]).getByText('Draft')).toBeTruthy();
    expect(within(rows[0]).getByRole('link').getAttribute('href')).toBe(`/applications/${myList[0].id}`);
    expect(within(rows[1]).getByRole('link', { name: /Continue application/ })).toBeTruthy();
  });

  it('shows the empty and error states', async () => {
    renderApp('/applications', { request: fakeRequest({ 'GET /applications/my': [] }) });
    expect((await screen.findByRole('link', { name: 'Choose a scheme to apply for' })).getAttribute('href')).toBe('/schemes');
    cleanup();
    let calls = 0;
    renderApp('/applications', { request: fakeRequest({ 'GET /applications/my': () => (calls++ < 3 ? new ApiError({ status: 503, code: 'X', message: 'Service unavailable', requestId: 'req-9' }) : myList) }) });
    const alert = await screen.findByRole('alert');
    expect(calls).toBe(3); // first attempt + 2 automatic retries for a server error
    expect(alert.textContent).toMatch(/Reference: req-9/);
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect((await screen.findAllByRole('row')).slice(1)).toHaveLength(2);
  });
});

describe('NewApplicationPage', () => {
  it('creates a draft only on click and opens it', async () => {
    const request = fakeRequest({
      'GET /schemes': schemeFixtures.list,
      'GET /applications/my': [],
      'POST /applications': emptyNos,
      [`GET /applications/${emptyNos.id}`]: emptyNos
    });
    renderApp('/applications/new?cycleId=NOS-2026-27', { request });
    await screen.findByRole('heading', { name: /National Overseas Scholarship/ });
    expect(screen.queryByText(/Demo configuration — official notification prevails/i)).toBeNull();
    expect(request.calls.some((call) => call.method === 'POST')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByRole('heading', { level: 1, name: /National Overseas Scholarship/ })).toBeTruthy();
    expect(request.calls.find((call) => call.method === 'POST').body).toEqual({ schemeCode: 'NOS', cycleId: 'NOS-2026-27' });
  });

  it('links to the existing application on a duplicate and explains a closed cycle', async () => {
    const request = fakeRequest({
      'GET /schemes': schemeFixtures.list,
      'GET /applications/my': myList,
      'POST /applications': apiErrorFrom(409, fixtures['POST /applications'].response409)
    });
    renderApp('/applications/new?cycleId=NOS-2026-27', { request });
    await userEvent.click(await screen.findByRole('button', { name: 'Create draft' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/already have an application/);
    expect((await within(alert).findByRole('link', { name: 'Open your existing application' })).getAttribute('href')).toBe(`/applications/${emptyNos.id}`);
    cleanup();
    renderApp('/applications/new?cycleId=NOS-1999', { request: fakeRequest({ 'GET /schemes': schemeFixtures.list, 'GET /applications/my': [] }) });
    expect(await screen.findByText('This application cycle is not open.')).toBeTruthy();
  });
});

describe('ApplicationPage: draft', () => {
  it('shows the requirements, saved values and timeline', async () => {
    renderApp(`/applications/${draft.id}`, { request: fakeRequest({ [`GET /applications/${draft.id}`]: draft }) });
    expect(await screen.findByRole('heading', { name: 'NFST application' })).toBeTruthy();
    expect(screen.queryByText(/Demo configuration — official notification prevails/i)).toBeNull();
    expect(screen.getByLabelText(/Postgraduate percentage/).value).toBe('78');
    expect(screen.getByLabelText(/Study mode/).value).toBe('FULL_TIME');
    expect(screen.queryByLabelText(/Annual family income/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save details' }).disabled).toBe(true);
    expect(within(screen.getByRole('region', { name: 'Status timeline' })).getByText('Draft')).toBeTruthy();
  });

  it('stops asking for the postgraduate percentage when the applicant chooses undergraduate, and asks again for postgraduate', async () => {
    const postgraduateNoPercent = { ...draft, declaredData: { ...draft.declaredData, academics: { qualificationLevel: 'PG' } } };
    renderApp(`/applications/${draft.id}`, { request: fakeRequest({ [`GET /applications/${draft.id}`]: postgraduateNoPercent }) });
    const level = await screen.findByLabelText(/Highest qualification/);
    expect(screen.getByLabelText(/Postgraduate percentage/).getAttribute('aria-required')).toBe('true');

    await userEvent.selectOptions(level, 'UG');
    expect(screen.queryByLabelText(/Postgraduate percentage/)).toBeNull();
    expect(screen.getByText(/only needed for a postgraduate qualification/)).toBeTruthy();

    await userEvent.selectOptions(level, 'PG');
    expect(screen.getByLabelText(/Postgraduate percentage/).getAttribute('aria-required')).toBe('true');
    expect(screen.queryByText(/only needed for a postgraduate qualification/)).toBeNull();
  });

  it('warns about unsaved edits and saves them explicitly with the right revision and types', async () => {
    const saved = { ...draft, revision: draft.revision + 1, declaredData: { ...draft.declaredData, academics: { ...draft.declaredData.academics, pgPercent: 80 } } };
    const request = fakeRequest({ [`GET /applications/${draft.id}`]: draft, [`PATCH /applications/${draft.id}`]: saved });
    const addListener = vi.spyOn(window, 'addEventListener');
    renderApp(`/applications/${draft.id}`, { request });
    const input = await screen.findByLabelText(/Postgraduate percentage/);
    await userEvent.clear(input);
    await userEvent.type(input, '80');
    expect(screen.getByText(/You have unsaved changes/)).toBeTruthy();
    expect(addListener).toHaveBeenCalledWith('beforeunload', expect.any(Function));
    await step('Review and submit');
    expect(screen.getByRole('button', { name: 'Submit application' }).disabled).toBe(true);
    expect(screen.getByText('Save your changes before submitting.')).toBeTruthy();
    await step('Your details');
    expect(screen.getByLabelText(/Postgraduate percentage/).value).toBe('80');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText(/^Saved at/)).toBeTruthy();
    expect(screen.queryByText(/You have unsaved changes/)).toBeNull();
    expect(request.calls.find((call) => call.method === 'PATCH').body).toEqual({ expectedRevision: draft.revision, declaredData: { academics: { pgPercent: 80 } } });
    addListener.mockRestore();
  });

  it('shows client and server field errors without losing edits', async () => {
    const serverError = new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'Check the highlighted fields', fields: { 'declaredData.profile.dateOfBirth': 'Not a real date' } });
    const request = fakeRequest({ [`GET /applications/${draft.id}`]: draft, [`PATCH /applications/${draft.id}`]: serverError });
    renderApp(`/applications/${draft.id}`, { request });
    const percent = await screen.findByLabelText(/Postgraduate percentage/);
    await userEvent.clear(percent);
    await userEvent.type(percent, '120');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('Must be at most 100')).toBeTruthy();
    expect(request.calls.some((call) => call.method === 'PATCH')).toBe(false);
    await userEvent.clear(percent);
    await userEvent.type(percent, '79');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText('Not a real date')).toBeTruthy();
    expect(screen.getByText('Not saved. Check the highlighted fields.')).toBeTruthy();
    expect(screen.getByLabelText(/Postgraduate percentage/).value).toBe('79');
  });

  it('explains a stale revision and reloads while keeping the edits', async () => {
    let gets = 0;
    const newer = { ...draft, revision: draft.revision + 1 };
    const request = fakeRequest({
      [`GET /applications/${draft.id}`]: () => (gets++ === 0 ? draft : newer),
      [`PATCH /applications/${draft.id}`]: apiErrorFrom(409, fixtures['PATCH /applications/:id'].response409Stale)
    });
    renderApp(`/applications/${draft.id}`, { request });
    const percent = await screen.findByLabelText(/Postgraduate percentage/);
    await userEvent.clear(percent);
    await userEvent.type(percent, '81');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/changed since you opened it/);
    await userEvent.click(within(alert).getByRole('button', { name: 'Reload latest version' }));
    await waitFor(() => expect(gets).toBe(2));
    expect(screen.getByLabelText(/Postgraduate percentage/).value).toBe('81');
  });

  it('submits after confirmation and then shows the read-only summary', async () => {
    const request = fakeRequest({ [`GET /applications/${draft.id}`]: draft, [`POST /applications/${draft.id}/submit`]: submitted });
    renderApp(`/applications/${draft.id}`, { request });
    await screen.findByRole('heading', { name: 'NFST application' });
    await step('Review and submit');
    expect(screen.getByText('All required details and documents are present.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Submit application' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    expect(await screen.findByTestId('evaluation-note')).toBeTruthy();
    expect(screen.getByTestId('evaluation-note').textContent).toMatch(/configured rules were met.*not a decision/);
    expect(request.calls.find((call) => call.path.endsWith('/submit')).body).toEqual({ expectedRevision: draft.revision });
    expect(screen.getAllByText('Submitted').length).toBeGreaterThan(0);
    await step('Your details');
    expect(screen.getByLabelText(/Postgraduate percentage/).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save details' })).toBeNull();
  });

  it('lists missing items and the server\'s blockers when submission is refused', async () => {
    const request = fakeRequest({
      [`GET /applications/${emptyNos.id}`]: emptyNos,
      [`POST /applications/${emptyNos.id}/submit`]: apiErrorFrom(400, fixtures['POST /applications/:id/submit'].response400Missing)
    });
    renderApp(`/applications/${emptyNos.id}`, { request });
    await screen.findByRole('heading', { name: 'NOS application' });
    await step('Review and submit');
    expect(screen.getByRole('link', { name: 'Family income certificate' }).getAttribute('href')).toBe('#document-INCOME_CERTIFICATE');
    await userEvent.click(screen.getByRole('button', { name: 'Submit application' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Complete the required fields and documents/);
    expect(within(alert).getByText('Annual family income (INR): Required before submission')).toBeTruthy();
  });
});

describe('ApplicationPage: documents', () => {
  beforeEach(() => {
    vi.spyOn(window, 'open').mockReturnValue({ location: {}, close: vi.fn() });
    URL.createObjectURL = vi.fn(() => 'blob:synthetic');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  it('uploads a checked file as multipart data and refreshes the checklist', async () => {
    let uploaded = false;
    const after = { ...emptyNos, revision: 2, documents: [{ id: 'doc-new', type: 'PHOTO', currentVersion: 1, versions: [{ version: 1, isCurrent: true, mediaType: 'image/png', sizeBytes: 10, uploadedAt: '2026-12-06T10:00:05.000Z', verificationStatus: 'PENDING_REVIEW' }] }],
      requirements: { ...emptyNos.requirements, documents: emptyNos.requirements.documents.map((item) => (item.type === 'PHOTO' ? { ...item, documentId: 'doc-new', currentVersion: 1, verificationStatus: 'PENDING_REVIEW' } : item)) } };
    const request = fakeRequest({
      [`GET /applications/${emptyNos.id}`]: () => (uploaded ? after : emptyNos),
      [`POST /applications/${emptyNos.id}/documents`]: () => { uploaded = true; return { document: after.documents[0], application: { id: emptyNos.id, status: 'DRAFT', revision: 2 } }; }
    });
    const user = userEvent.setup({ applyAccept: false });
    renderApp(`/applications/${emptyNos.id}`, { request });
    await screen.findByRole('heading', { name: 'NOS application' });
    await user.click(screen.getByRole('button', { name: /Documents/ }));
    expect(screen.getByTestId('document-state-PHOTO').textContent).toBe('Not uploaded');

    await user.upload(screen.getByLabelText('Upload Recent passport-size photograph'), new File(['MZ'], 'tool.exe', { type: 'application/x-msdownload' }));
    await user.click(screen.getByRole('button', { name: 'Upload Recent passport-size photograph' }));
    expect(screen.getByRole('alert').textContent).toBe('Choose a JPG, PNG or PDF file.');
    expect(request.calls.some((call) => call.method === 'POST')).toBe(false);

    await user.upload(screen.getByLabelText('Upload Recent passport-size photograph'), new File(['png'], 'photo.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Upload Recent passport-size photograph' }));
    expect(await screen.findByText(/Uploaded version 1/)).toBeTruthy();
    const body = request.calls.find((call) => call.method === 'POST').body;
    expect([body.get('documentType'), body.get('file').name, body.has('targetDeficiencyId')]).toEqual(['PHOTO', 'photo.png', false]);
    await waitFor(() => expect(screen.getByTestId('document-state-PHOTO').textContent).toBe('Version 1 · Waiting for officer review'));
  });

  it('styles the file chooser like the other buttons instead of the browser default', async () => {
    renderApp(`/applications/${emptyNos.id}`, { request: fakeRequest({ [`GET /applications/${emptyNos.id}`]: emptyNos }) });
    await screen.findByRole('heading', { name: 'NOS application' });
    await userEvent.click(screen.getByRole('button', { name: /Documents/ }));
    const input = screen.getByLabelText('Upload Recent passport-size photograph');
    expect(input.type).toBe('file');
    expect(input.className).toMatch(/file:rounded-lg/);
    expect(input.className).toMatch(/file:border/);
    expect(input.className).toMatch(/file:bg-/);
    expect(input.className).toMatch(/hover:file:bg-/);
  });

  it('opens an exact version through the authorized content endpoint', async () => {
    const fetchContent = vi.fn(async () => new Blob(['synthetic']));
    renderApp(`/applications/${draft.id}`, { request: fakeRequest({ [`GET /applications/${draft.id}`]: draft }), fetchContent });
    await screen.findByRole('heading', { name: 'NFST application' });
    await step('Documents');
    await userEvent.click(within(document.getElementById('document-MARKSHEET')).getByText(/Versions/));
    await userEvent.click(screen.getByRole('button', { name: 'View Postgraduate marksheet version 1' }));
    await waitFor(() => expect(fetchContent).toHaveBeenCalledWith(`/documents/${docId(draft, 'MARKSHEET')}/content?version=1`, { signal: undefined }));
    expect(window.open).toHaveBeenCalledWith('', '_blank');
  });
});

describe('ApplicationPage: correction loop', () => {
  it('shows the exact correction and allows only the requested field and document', async () => {
    renderApp(`/applications/${correction.id}`, { request: fakeRequest({ [`GET /applications/${correction.id}`]: correction }) });
    const panel = await screen.findByRole('region', { name: 'Corrections requested by the officer' });
    expect(within(panel).getByText('Postgraduate percentage and Marksheet')).toBeTruthy();
    expect(within(panel).getByText(/The declared percentage differs from the marksheet/)).toBeTruthy();
    expect(within(panel).getByText(/Upload a clear marksheet and confirm the percentage/)).toBeTruthy();
    expect(within(panel).getByText('Waiting for your response')).toBeTruthy();
    expect(screen.getByLabelText(/Postgraduate percentage/).disabled).toBe(false);
    expect(screen.getByLabelText(/^Category/).disabled).toBe(true);
    await step('Documents');
    expect(screen.getByLabelText('Replace Postgraduate marksheet')).toBeTruthy();
    expect(screen.queryByLabelText('Replace Recent passport-size photograph')).toBeNull();
    await step('Review and submit');
    expect(screen.getByText(/1 still open/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resubmit application' }).disabled).toBe(true);
  });

  it('sends the replacement with its correction ID and a note through PATCH', async () => {
    const request = fakeRequest({
      [`GET /applications/${correction.id}`]: correction,
      [`POST /applications/${correction.id}/documents`]: fixtures['POST /applications/:id/documents'].response201Correction.data,
      [`PATCH /applications/${correction.id}`]: responded
    });
    renderApp(`/applications/${correction.id}`, { request });
    const panel = await screen.findByRole('region', { name: 'Corrections requested by the officer' });
    await userEvent.type(within(panel).getByLabelText(/Add a note/), 'Uploaded a clearer marksheet.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Send note' }));
    await waitFor(() => expect(request.calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(request.calls.find((call) => call.method === 'PATCH').body).toEqual({
      expectedRevision: correction.revision,
      deficiencyResponses: [{ deficiencyId: correction.deficiencies[0].id, responseNote: 'Uploaded a clearer marksheet.' }]
    });

    await step('Documents');
    await userEvent.upload(screen.getByLabelText('Replace Postgraduate marksheet'), new File(['png'], 'marks.png', { type: 'image/png' }));
    await userEvent.click(screen.getByRole('button', { name: 'Upload replacement Postgraduate marksheet' }));
    await waitFor(() => expect(request.calls.some((call) => call.method === 'POST')).toBe(true));
    const body = request.calls.find((call) => call.method === 'POST').body;
    expect([body.get('documentType'), body.get('targetDeficiencyId')]).toEqual(['MARKSHEET', correction.deficiencies[0].id]);
  });

  it('resubmits once every correction has a response', async () => {
    const resubmitted = { ...responded, status: 'RESUBMITTED', revision: responded.revision + 1, editableFields: [], timeline: [...responded.timeline, { at: '2026-12-06T10:00:20.000Z', from: 'NEEDS_CORRECTION', to: 'RESUBMITTED', actorRole: 'APPLICANT', revision: responded.revision + 1 }] };
    const request = fakeRequest({ [`GET /applications/${responded.id}`]: responded, [`POST /applications/${responded.id}/resubmit`]: resubmitted });
    renderApp(`/applications/${responded.id}`, { request });
    await screen.findByRole('heading', { name: 'NFST application' });
    expect(screen.getByText('Response sent')).toBeTruthy();
    await step('Review and submit');
    await userEvent.click(screen.getByRole('button', { name: 'Resubmit application' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, resubmit' }));
    expect(await screen.findAllByText('Resubmitted')).not.toHaveLength(0);
    expect(request.calls.find((call) => call.path.endsWith('/resubmit')).body).toEqual({ expectedRevision: responded.revision });
  });

  it('shows not found for another applicant\'s or a missing application', async () => {
    renderApp('/applications/someone-else', { request: fakeRequest({ 'GET /applications/someone-else': new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Forbidden' }) }) });
    expect(await screen.findByText('Application not found')).toBeTruthy();
  });
});
