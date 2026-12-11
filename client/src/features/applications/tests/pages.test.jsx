import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../../../api/client.js';
import schemeFixtures from '../../schemes/mocks/schemeFixtures.json';
import { apiErrorFrom, fakeRequest, fixtures, renderApp } from './renderWithProviders.jsx';
import { useProfile } from '../../profile/hooks.js';

// The profile has its own tests; here it is either ready to apply or not.
vi.mock('../../profile/hooks.js', () => ({ useProfile: vi.fn() }));
beforeEach(() => { useProfile.mockReturnValue({ data: { completeness: { complete: true, requiredDone: 5, requiredTotal: 5 } } }); });

afterEach(cleanup);

const details = fixtures['GET /applications/:id'];
const draft = details.draftComplete.data;
const correction = details.needsCorrection.data;
const responded = details.responded.data;
const submitted = fixtures['POST /applications/:id/submit'].response200.data;
const emptyNos = fixtures['POST /applications'].response201.data;
const myList = fixtures['GET /applications/my'].response200.data;

const docId = (application, type) => application.documents.find((doc) => doc.type === type).id;
// Steps are links with their own addresses (?step=documents), so Refresh, Back and a shared link keep the place.
const step = (name) => userEvent.click(screen.getByRole('link', { name: new RegExp(name) }));

describe('MyApplicationsPage', () => {
  it('lists the applicant\'s applications with status and links', async () => {
    renderApp('/applications', { request: fakeRequest({ 'GET /applications/my': myList }) });
    const rows = (await screen.findAllByRole('row')).slice(1); // skip the header row
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Correction needed')).toBeTruthy();
    expect(within(rows[1]).getByText('Draft')).toBeTruthy();
    expect(within(rows[0]).getByRole('link').getAttribute('href')).toBe(`/applications/${myList[0].id}`);
    expect(within(rows[0]).getByRole('link', { name: /Fix these now/ })).toBeTruthy();
    expect(within(rows[1]).getByRole('link', { name: /Continue your draft/ })).toBeTruthy();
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
  it('sends an applicant with an unfinished profile to My profile instead of creating a draft', async () => {
    useProfile.mockReturnValue({ data: { completeness: { complete: false, requiredDone: 1, requiredTotal: 5 } } });
    const request = fakeRequest({ 'GET /schemes': schemeFixtures.list, 'GET /applications/my': [] });
    renderApp('/applications/new?cycleId=NOS-2026-27', { request });
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Complete your profile first')).toBeTruthy();
    expect(within(alert).getByRole('link', { name: 'Go to My profile' }).getAttribute('href')).toBe('/account');
    expect(screen.getByRole('button', { name: 'Create my draft' }).disabled).toBe(true);
  });

  it('explains a server refusal for an incomplete profile, and does not call it a duplicate', async () => {
    const request = fakeRequest({
      'GET /schemes': schemeFixtures.list,
      'GET /applications/my': myList,
      'POST /applications': new ApiError({ status: 409, code: 'PROFILE_INCOMPLETE', message: 'Complete your profile before you apply.' })
    });
    renderApp('/applications/new?cycleId=NOS-2026-27', { request });
    await userEvent.click(await screen.findByRole('button', { name: 'Create my draft' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Complete your profile first')).toBeTruthy();
    expect(screen.queryByText(/already have an application/)).toBeNull();
  });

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
    await userEvent.click(screen.getByRole('button', { name: 'Create my draft' }));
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
    await userEvent.click(await screen.findByRole('button', { name: 'Create my draft' }));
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
    expect(within(screen.getByRole('region', { name: 'History' })).getByText('Draft')).toBeTruthy();
  });

  it('stops asking for the postgraduate percentage when the applicant chooses undergraduate, and asks again for postgraduate', async () => {
    const postgraduateNoPercent = { ...draft, declaredData: { ...draft.declaredData, academics: { qualificationLevel: 'PG' } } };
    renderApp(`/applications/${draft.id}`, { request: fakeRequest({ [`GET /applications/${draft.id}`]: postgraduateNoPercent }) });
    const level = await screen.findByLabelText(/Highest qualification/);
    expect(screen.getByLabelText(/Postgraduate percentage/).getAttribute('aria-required')).toBe('true');

    await userEvent.selectOptions(level, 'UG');
    expect(screen.queryByLabelText(/Postgraduate percentage/)).toBeNull();
    expect(screen.getByText(/only needed for a postgraduate qualification/)).toBeTruthy();

    await step('Documents');
    expect(screen.getByRole('button', { name: 'Replace Undergraduate / qualifying marksheet' })).toBeTruthy();
    expect(screen.queryByText('Postgraduate marksheet')).toBeNull();
    await step('Your details');

    await userEvent.selectOptions(await screen.findByLabelText(/Highest qualification/), 'PG');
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
    expect(screen.getByRole('status', { name: '' }) ?? true).toBeTruthy();
    expect(screen.getByText(/An officer will review it\. You do not need to do anything now/)).toBeTruthy();
    // Sent means read only: no form, no Save, no steps to prepare.
    expect(screen.queryByLabelText(/Postgraduate percentage/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save details' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Steps to prepare your application' })).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Sections of this application' })).toBeTruthy();
  });

  it('keeps Submit off and lists what is missing, each with a link to where it is fixed', async () => {
    const request = fakeRequest({ [`GET /applications/${emptyNos.id}`]: emptyNos });
    renderApp(`/applications/${emptyNos.id}`, { request });
    await screen.findByRole('heading', { name: 'NOS application' });
    await step('Review and submit');
    const missingLink = screen.getByRole('link', { name: 'Family income certificate' }).getAttribute('href');
    expect(missingLink).toContain('step=documents');
    expect(missingLink).toContain('#document-INCOME_CERTIFICATE');
    expect(screen.getByRole('button', { name: 'Submit application' }).disabled).toBe(true);
    expect(screen.getByText('Finish the items above first.')).toBeTruthy();
  });

  it('shows the server\'s blockers when it refuses a submission the screen thought was complete', async () => {
    const request = fakeRequest({
      [`GET /applications/${draft.id}`]: draft,
      [`POST /applications/${draft.id}/submit`]: apiErrorFrom(400, fixtures['POST /applications/:id/submit'].response400Missing)
    });
    renderApp(`/applications/${draft.id}`, { request });
    await screen.findByRole('heading', { name: 'NFST application' });
    await step('Review and submit');
    await userEvent.click(screen.getByRole('button', { name: 'Submit application' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, submit' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Complete the required fields and documents/);
    expect(within(alert).getByText('Annual family income (INR): Required before submission')).toBeTruthy();
  });

  it('opens on the step named in the address and says what to do next', async () => {
    renderApp(`/applications/${draft.id}?step=documents`, { request: fakeRequest({ [`GET /applications/${draft.id}`]: draft }) });
    await screen.findByRole('heading', { name: 'NFST application' });
    expect(screen.getByRole('link', { name: /Documents/ }).getAttribute('aria-current')).toBe('step');
    expect(screen.getByRole('heading', { name: 'Documents', level: 2 })).toBeTruthy();
    const next = screen.getByRole('region', { name: 'What to do now' });
    expect(within(next).getByText('Check your answers, then submit')).toBeTruthy();
    expect(within(next).getByRole('link', { name: 'Go to review' }).getAttribute('href')).toContain('step=submit');
  });

  it('shows each step\'s progress under its tab', async () => {
    renderApp(`/applications/${draft.id}`, { request: fakeRequest({ [`GET /applications/${draft.id}`]: draft }) });
    await screen.findByRole('heading', { name: 'NFST application' });
    const tabs = screen.getByRole('navigation', { name: 'Steps to prepare your application' });
    expect(within(tabs).getByText(/^All \d+ answered$/)).toBeTruthy();
    expect(within(tabs).getByText(/^\d+ of \d+ uploaded$/)).toBeTruthy();
    expect(within(tabs).getByText('Ready to submit')).toBeTruthy();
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
    await user.click(screen.getByRole('link', { name: /Documents/ }));
    expect(screen.getByTestId('document-state-PHOTO').textContent).toBe('Still needed');

    await user.upload(screen.getByLabelText('Upload Recent passport-size photograph'), new File(['MZ'], 'tool.exe', { type: 'application/x-msdownload' }));
    await user.click(screen.getByRole('button', { name: 'Upload Recent passport-size photograph' }));
    expect(screen.getByRole('alert').textContent).toBe('Choose a JPG, PNG or PDF file.');
    expect(request.calls.some((call) => call.method === 'POST')).toBe(false);

    await user.upload(screen.getByLabelText('Upload Recent passport-size photograph'), new File(['png'], 'photo.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Upload Recent passport-size photograph' }));
    expect(await screen.findByText(/Uploaded version 1/)).toBeTruthy();
    const body = request.calls.find((call) => call.method === 'POST').body;
    expect([body.get('documentType'), body.get('file').name, body.has('targetDeficiencyId')]).toEqual(['PHOTO', 'photo.png', false]);
    // A draft has not reached an officer, so it says Uploaded, not "Waiting for officer review".
    await waitFor(() => expect(screen.getByTestId('document-state-PHOTO').textContent).toBe('Uploaded'));
  });

  it('styles the file chooser like the other buttons instead of the browser default', async () => {
    renderApp(`/applications/${emptyNos.id}`, { request: fakeRequest({ [`GET /applications/${emptyNos.id}`]: emptyNos }) });
    await screen.findByRole('heading', { name: 'NOS application' });
    await userEvent.click(screen.getByRole('link', { name: /Documents/ }));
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
    await userEvent.click(screen.getByRole('button', { name: 'Open in new tab Postgraduate marksheet' }));
    await waitFor(() => expect(fetchContent).toHaveBeenCalledWith(`/documents/${docId(draft, 'MARKSHEET')}/content?version=1`, { signal: undefined }));
    expect(window.open).toHaveBeenCalledWith('', '_blank');
  });
});

describe('ApplicationPage: correction loop', () => {
  it('shows the exact correction as a checklist and allows only the requested field and document', async () => {
    renderApp(`/applications/${correction.id}`, { request: fakeRequest({ [`GET /applications/${correction.id}`]: correction }) });
    const panel = await screen.findByRole('region', { name: /Fix 1 thing, then send your corrections/ });
    expect(within(panel).getByText('Postgraduate percentage and Marksheet')).toBeTruthy();
    expect(within(panel).getByText(/The declared percentage differs from the marksheet/)).toBeTruthy();
    expect(within(panel).getByText(/Upload a clear marksheet and confirm the percentage/)).toBeTruthy();
    expect(within(panel).getByText('To do')).toBeTruthy();
    // One button sends everything, and it stays off while an item is unanswered.
    expect(within(panel).getByRole('button', { name: 'Send corrections to the officer' }).disabled).toBe(true);
    expect(within(panel).getByText(/1 item left\. Fix it, then send\./)).toBeTruthy();
    // The form opens from the checklist, with only the requested field unlocked.
    await userEvent.click(within(panel).getByRole('link', { name: /Change postgraduate percentage/i }));
    expect(screen.getByLabelText(/Postgraduate percentage/).disabled).toBe(false);
    expect(screen.getByLabelText(/^Category/).disabled).toBe(true);
    await step('Documents');
    // Replacing needs a click first, and only the requested document offers it.
    expect(screen.queryByRole('button', { name: 'Replace Recent passport-size photograph' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Replace Postgraduate marksheet' }));
    expect(screen.getByLabelText('Replace Postgraduate marksheet')).toBeTruthy();
    // There is no third step in a correction: sending is the checklist's button.
    expect(screen.queryByRole('link', { name: /Review and submit/ })).toBeNull();
  });

  it('sends the replacement with its correction ID and a note through PATCH', async () => {
    const request = fakeRequest({
      [`GET /applications/${correction.id}`]: correction,
      [`POST /applications/${correction.id}/documents`]: fixtures['POST /applications/:id/documents'].response201Correction.data,
      [`PATCH /applications/${correction.id}`]: responded
    });
    renderApp(`/applications/${correction.id}`, { request });
    const panel = await screen.findByRole('region', { name: /Fix 1 thing/ });
    await userEvent.click(within(panel).getByRole('button', { name: /Add a note for the officer/ }));
    await userEvent.type(within(panel).getByLabelText(/Note for the officer/), 'Uploaded a clearer marksheet.');
    await userEvent.click(within(panel).getByRole('button', { name: /Save note/ }));
    await waitFor(() => expect(request.calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(request.calls.find((call) => call.method === 'PATCH').body).toEqual({
      expectedRevision: correction.revision,
      deficiencyResponses: [{ deficiencyId: correction.deficiencies[0].id, responseNote: 'Uploaded a clearer marksheet.' }]
    });

    await step('Documents');
    await userEvent.click(screen.getByRole('button', { name: 'Replace Postgraduate marksheet' }));
    await userEvent.upload(screen.getByLabelText('Replace Postgraduate marksheet'), new File(['png'], 'marks.png', { type: 'image/png' }));
    await userEvent.click(screen.getByRole('button', { name: 'Upload replacement Postgraduate marksheet' }));
    await waitFor(() => expect(request.calls.some((call) => call.method === 'POST')).toBe(true));
    const body = request.calls.find((call) => call.method === 'POST').body;
    expect([body.get('documentType'), body.get('targetDeficiencyId')]).toEqual(['MARKSHEET', correction.deficiencies[0].id]);
  });

  it('sends everything back with one button once every correction has an answer', async () => {
    const resubmitted = { ...responded, status: 'RESUBMITTED', revision: responded.revision + 1, editableFields: [], timeline: [...responded.timeline, { at: '2026-12-06T10:00:20.000Z', from: 'NEEDS_CORRECTION', to: 'RESUBMITTED', actorRole: 'APPLICANT', revision: responded.revision + 1 }] };
    const request = fakeRequest({ [`GET /applications/${responded.id}`]: responded, [`POST /applications/${responded.id}/resubmit`]: resubmitted });
    renderApp(`/applications/${responded.id}`, { request });
    const panel = await screen.findByRole('region', { name: 'Send your corrections to the officer' });
    expect(within(panel).getByText('Done')).toBeTruthy();
    const send = within(panel).getByRole('button', { name: 'Send corrections to the officer' });
    expect(send.disabled).toBe(false);
    await userEvent.click(send);
    await userEvent.click(screen.getByRole('button', { name: 'Yes, send them' }));
    expect(await screen.findAllByText('Resubmitted')).not.toHaveLength(0);
    expect(screen.getByText('Your corrections were sent.')).toBeTruthy();
    expect(request.calls.find((call) => call.path.endsWith('/resubmit')).body).toEqual({ expectedRevision: responded.revision });
  });

  it('keeps the send button off while there are unsaved changes', async () => {
    renderApp(`/applications/${responded.id}`, { request: fakeRequest({ [`GET /applications/${responded.id}`]: responded }) });
    await screen.findByRole('region', { name: 'Send your corrections to the officer' });
    await userEvent.click(screen.getByRole('link', { name: /Change postgraduate percentage/i }));
    const percent = screen.getByLabelText(/Postgraduate percentage/);
    await userEvent.clear(percent);
    await userEvent.type(percent, '71');
    expect(screen.getByRole('button', { name: 'Send corrections to the officer' }).disabled).toBe(true);
    expect(screen.getByText('Save your changes first.')).toBeTruthy();
  });

  it('shows not found for another applicant\'s or a missing application', async () => {
    renderApp('/applications/someone-else', { request: fakeRequest({ 'GET /applications/someone-else': new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Forbidden' }) }) });
    expect(await screen.findByText('Application not found')).toBeTruthy();
  });
});

describe('ApplicationPage: documents, preview and replacing', () => {
  beforeEach(() => {
    vi.spyOn(window, 'open').mockReturnValue({ location: {}, close: vi.fn() });
    URL.createObjectURL = vi.fn()
      .mockReturnValueOnce('blob:stored-1')
      .mockReturnValueOnce('blob:local-1')
      .mockReturnValue('blob:more');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  const open = async (application, fetchContent) => {
    renderApp(`/applications/${application.id}?step=documents`, { request: fakeRequest({ [`GET /applications/${application.id}`]: application }), fetchContent });
    await screen.findByRole('heading', { level: 2, name: 'Documents' });
  };

  it('shows an uploaded document in place with Preview, and hides it again, releasing the file', async () => {
    const fetchContent = vi.fn(async () => new Blob(['png-bytes'], { type: 'image/png' }));
    await open(draft, fetchContent);
    await userEvent.click(screen.getByRole('button', { name: 'Preview Postgraduate marksheet' }));
    const image = await screen.findByRole('img', { name: /Postgraduate marksheet, version 1/ });
    expect(image.getAttribute('src')).toBe('blob:stored-1');
    expect(fetchContent).toHaveBeenCalledWith(`/documents/${docId(draft, 'MARKSHEET')}/content?version=1`, { signal: undefined });
    await userEvent.click(screen.getByRole('button', { name: 'Hide preview Postgraduate marksheet' }));
    expect(screen.queryByRole('img', { name: /Postgraduate marksheet, version 1/ })).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:stored-1');
  });

  it('shows a PDF in a frame', async () => {
    await open(draft, async () => new Blob(['%PDF'], { type: 'application/pdf' }));
    await userEvent.click(screen.getByRole('button', { name: 'Preview Postgraduate marksheet' }));
    const frame = await screen.findByTitle(/Postgraduate marksheet, version 1/);
    expect(frame.tagName).toBe('IFRAME');
  });

  it('says so, in that document\'s row, when a document cannot be opened', async () => {
    await open(draft, async () => { throw new Error('Document not found'); });
    await userEvent.click(screen.getByRole('button', { name: 'Preview Postgraduate marksheet' }));
    expect((await within(document.getElementById('document-MARKSHEET')).findByRole('alert')).textContent).toBe('Document not found');
  });

  it('lets the applicant preview the file they chose before uploading it', async () => {
    renderApp(`/applications/${emptyNos.id}?step=documents`, { request: fakeRequest({ [`GET /applications/${emptyNos.id}`]: emptyNos }) });
    await screen.findByRole('heading', { level: 2, name: 'Documents' });
    const user = userEvent.setup({ applyAccept: false });
    expect(screen.queryByRole('button', { name: /Preview file Recent passport-size photograph/ })).toBeNull(); // nothing chosen yet
    await user.upload(screen.getByLabelText('Upload Recent passport-size photograph'), new File(['png'], 'photo.png', { type: 'image/png' }));
    expect(screen.getByTestId('chosen-PHOTO').textContent).toMatch(/photo\.png/);
    await user.click(screen.getByRole('button', { name: /Preview file Recent passport-size photograph before uploading/ }));
    const image = await screen.findByRole('img', { name: /the file you chose/ });
    expect(image.getAttribute('src')).toBe('blob:stored-1');
    await user.click(screen.getByRole('button', { name: /Hide preview Recent passport-size photograph before uploading/ }));
    expect(screen.queryByRole('img', { name: /the file you chose/ })).toBeNull();
  });

  it('offers no preview for a file the checks already refuse', async () => {
    renderApp(`/applications/${emptyNos.id}?step=documents`, { request: fakeRequest({ [`GET /applications/${emptyNos.id}`]: emptyNos }) });
    await screen.findByRole('heading', { level: 2, name: 'Documents' });
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(screen.getByLabelText('Upload Recent passport-size photograph'), new File(['MZ'], 'tool.exe', { type: 'application/x-msdownload' }));
    expect(screen.getByRole('alert').textContent).toBe('Choose a JPG, PNG or PDF file.');
    expect(screen.queryByRole('button', { name: /Preview file/ })).toBeNull();
  });

  it('forgets the preview of an earlier choice when another file is chosen', async () => {
    renderApp(`/applications/${emptyNos.id}?step=documents`, { request: fakeRequest({ [`GET /applications/${emptyNos.id}`]: emptyNos }) });
    await screen.findByRole('heading', { level: 2, name: 'Documents' });
    const user = userEvent.setup({ applyAccept: false });
    const input = screen.getByLabelText('Upload Recent passport-size photograph');
    await user.upload(input, new File(['a'], 'first.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: /Preview file/ }));
    await screen.findByRole('img', { name: /the file you chose/ });
    await user.upload(input, new File(['b'], 'second.png', { type: 'image/png' }));
    expect(screen.queryByRole('img', { name: /the file you chose/ })).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:stored-1');
  });

  it('keeps the drop box away from uploaded files until Replace is pressed, and Cancel closes it again', async () => {
    await open(draft, async () => new Blob(['x']));
    expect(screen.queryByLabelText('Replace Postgraduate marksheet')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Replace Postgraduate marksheet' }));
    expect(screen.getByLabelText('Replace Postgraduate marksheet')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Replace Postgraduate marksheet')).toBeNull();
    // Compact: every uploaded document says Uploaded, none says "waiting for an officer".
    expect(screen.queryByText(/Waiting for officer review/)).toBeNull();
    expect(screen.getAllByText('Uploaded').length).toBe(draft.requirements.documents.filter((item) => item.documentId).length);
  });

  it('lists earlier versions only when there are some', async () => {
    const withTwo = structuredClone(draft);
    const marksheet = withTwo.documents.find((doc) => doc.type === 'MARKSHEET');
    marksheet.currentVersion = 2;
    marksheet.versions = [{ ...marksheet.versions[0], isCurrent: false }, { ...marksheet.versions[0], version: 2, isCurrent: true }];
    withTwo.requirements.documents.find((item) => item.type === 'MARKSHEET').currentVersion = 2;
    await open(withTwo, async () => new Blob(['x']));
    expect(within(document.getElementById('document-MARKSHEET')).getByText('Earlier versions (1)')).toBeTruthy();
    expect(within(document.getElementById('document-PHOTO')).queryByText(/Earlier versions/)).toBeNull();
  });
});

describe('ApplicationPage: a sent application', () => {
  const sent = (status, extra = {}) => ({ ...submitted, status, editableFields: [], ...extra });
  const show = (application) => renderApp(`/applications/${application.id}`, { request: fakeRequest({ [`GET /applications/${application.id}`]: application }) });

  it('says "Approved after review", never the officers\' word, and that it is not an award', async () => {
    show(sent('APPROVED'));
    await screen.findByRole('heading', { name: 'NFST application' });
    expect(screen.getAllByText('Approved after review').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Scrutiny/)).toBeNull();
    expect(screen.getByTestId('status-message').textContent).toMatch(/not a scholarship award/);
  });

  it('shows the officer\'s reason on a rejection', async () => {
    const rejected = sent('REJECTED', { timeline: [...submitted.timeline, { at: '2026-12-09T10:00:00.000Z', from: 'UNDER_REVIEW', to: 'REJECTED', actorRole: 'OFFICER', revision: 9, reason: 'The category certificate is not from a competent authority.' }] });
    show(rejected);
    const message = await screen.findByTestId('status-message');
    expect(message.textContent).toMatch(/Your application was not approved\./);
    expect(message.textContent).toMatch(/The officer gave this reason:/);
    expect(within(message).getByText('The category certificate is not from a competent authority.')).toBeTruthy();
  });

  it('does not make up a reason when the officer gave none', async () => {
    show(sent('REJECTED'));
    const message = await screen.findByTestId('status-message');
    expect(message.textContent).toMatch(/Contact the scheme team/);
    expect(message.textContent).not.toMatch(/gave this reason/);
  });

  it('shows Summary, Documents and History as sections with their own addresses', async () => {
    show(sent('UNDER_REVIEW'));
    await screen.findByRole('heading', { name: 'NFST application' });
    const nav = screen.getByRole('navigation', { name: 'Sections of this application' });
    expect(within(nav).getByRole('link', { name: 'Summary' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByText('What you submitted')).toBeTruthy();
    await userEvent.click(within(nav).getByRole('link', { name: 'Documents' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Documents' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull(); // nothing can be changed any more
    await userEvent.click(within(nav).getByRole('link', { name: 'History' }));
    expect(screen.getByRole('heading', { level: 2, name: 'History' })).toBeTruthy();
  });

  it('says an officer is reviewing it and that nothing needs doing', async () => {
    show(sent('UNDER_REVIEW'));
    const message = await screen.findByTestId('status-message');
    expect(message.textContent).toMatch(/An officer is reviewing it\./);
    expect(message.textContent).toMatch(/You do not need to do anything/);
  });
});

describe('ApplicationPage: after sending', () => {
  it('does not claim "Submitted" again after corrections are sent', async () => {
    const resubmitted = { ...responded, status: 'RESUBMITTED', revision: responded.revision + 1, editableFields: [] };
    const request = fakeRequest({ [`GET /applications/${responded.id}`]: responded, [`POST /applications/${responded.id}/resubmit`]: resubmitted });
    renderApp(`/applications/${responded.id}`, { request });
    const panel = await screen.findByRole('region', { name: 'Send your corrections to the officer' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Send corrections to the officer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, send them' }));
    expect(await screen.findByText('Your corrections were sent.')).toBeTruthy();
    expect(screen.queryByText(/An officer will review it\. You do not need to do anything now/)).toBeNull(); // the first-submission banner
  });
});
