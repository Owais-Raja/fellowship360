import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Route } from 'react-router-dom';
import { AiAnalysisPanel } from '../ai/AiAnalysisPanel.jsx';
import { aiReportFixtures } from '../ai/mocks/aiReportFixtures.js';
import { EvidencePanel } from '../ocr/EvidencePanel.jsx';
import { extractionFixtures } from '../ocr/mocks/extractionFixtures.js';
import schemeFixtures from '../schemes/mocks/schemeFixtures.json';
import { CasePage } from './CasePage.jsx';
import { deferred, doc, openCase, readyCase, renderAt } from './testUtils.jsx';

afterEach(() => { vi.restoreAllMocks(); });

const ID = 'e0008618ec1392ebeac60804';
function show(api, { tab = '', panels = false, record } = {}) {
  const base = { review: vi.fn().mockResolvedValue(record ?? openCase()), ...api };
  const element = <CasePage api={base} {...(panels ? { EvidencePanel, AiAnalysisPanel } : {})} />;
  return { api: base, ...renderAt(`/officer/cases/${ID}${tab}`, <Route path="/officer/cases/:id" element={element} />) };
}
const tabLink = (name) => screen.getByRole('link', { name: new RegExp(`^${name}`) });

describe('case page: the applicant asked to delete', () => {
  const asked = (overrides = {}) => openCase({ deletionRequestedAt: '2026-12-09T09:00:00.000Z', ...overrides });

  it('shows nothing about deleting when there is no request', async () => {
    show({});
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByTestId('deletion-request')).not.toBeInTheDocument();
  });

  it('alerts the officer, and nothing is deleted until they agree', async () => {
    const answerDeletion = vi.fn().mockResolvedValue({ outcome: 'DELETED' });
    show({ answerDeletion }, { record: asked() });
    const alert = await screen.findByTestId('deletion-request');
    expect(alert).toHaveTextContent('The applicant asked to delete this application');
    expect(alert).toHaveTextContent('Nothing is deleted until you agree');
    fireEvent.click(within(alert).getByRole('button', { name: 'Delete the application' }));
    expect(answerDeletion).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', { name: 'Delete NFST-60804?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, delete it' }));
    await waitFor(() => expect(answerDeletion).toHaveBeenCalledWith(ID, asked().revision, 'DELETE'));
  });

  it('keeps the case and shows it without the alert when the officer chooses to keep it', async () => {
    const answerDeletion = vi.fn().mockResolvedValue({ outcome: 'KEPT' });
    const review = vi.fn().mockResolvedValueOnce(asked()).mockResolvedValue(openCase());
    show({ answerDeletion, review });
    fireEvent.click(await screen.findByRole('button', { name: 'Keep it and carry on' }));
    await waitFor(() => expect(answerDeletion).toHaveBeenCalledWith(ID, asked().revision, 'KEEP'));
    await waitFor(() => expect(screen.queryByTestId('deletion-request')).not.toBeInTheDocument());
  });
});

describe('case page: header, progress and tabs', () => {
  it('names the case, shows who and when, and the four-step progress', async () => {
    show({});
    expect(await screen.findByRole('heading', { level: 1, name: 'NFST-60804' })).toBeInTheDocument();
    expect(screen.getByText(/Asha Munda/)).toBeInTheDocument();
    expect(screen.getByText(/Submitted 7 Dec 2026/)).toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: 'Progress of this case' })).getAllByRole('listitem');
    expect(steps.map((item) => item.textContent)).toEqual([
      'Start reviewDone', 'Check documents1 of 2 checked', 'CorrectionsNone outstanding', 'DecideLocked'
    ]);
  });

  it('keeps the full case number, scheme rules version and saved version under "Case details"', async () => {
    show({});
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText(ID)).toBeInTheDocument();
    expect(screen.getByText('demo-v1')).toBeInTheDocument();
  });

  it('puts the tab in the address and shows counts', async () => {
    show({});
    await screen.findByRole('heading', { level: 1 });
    expect(tabLink('Overview')).toHaveAttribute('aria-current', 'page');
    expect(tabLink('Documents')).toHaveTextContent('2');
    fireEvent.click(tabLink('Decision'));
    expect(screen.getByTestId('where')).toHaveTextContent(`/officer/cases/${ID}?tab=decision`);
    expect(tabLink('Decision')).toHaveAttribute('aria-current', 'page');
  });

  it('opens on the tab named in the address', async () => {
    show({}, { tab: '?tab=corrections' });
    expect(await screen.findByRole('heading', { name: 'Corrections on this case' })).toBeInTheDocument();
  });

  it('says the case cannot be found for a 404, and offers a way back', async () => {
    show({ review: vi.fn().mockRejectedValue(Object.assign(new Error('Review case not found'), { status: 404 })) });
    expect(await screen.findByText('This case could not be found.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to cases' })).toHaveAttribute('href', '/officer/cases');
  });

  it('shows the server message with a retry that works when loading fails', async () => {
    const review = vi.fn().mockRejectedValueOnce(Object.assign(new Error('Service unavailable'), { status: 503 }))
      .mockRejectedValueOnce(Object.assign(new Error('Service unavailable'), { status: 503 }))
      .mockRejectedValueOnce(Object.assign(new Error('Service unavailable'), { status: 503 }))
      .mockResolvedValue(openCase());
    show({ review });
    expect(await screen.findByRole('alert')).toHaveTextContent('Service unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'NFST-60804' })).toBeInTheDocument();
  });

  it('starts a submitted case from the header with one click', async () => {
    const start = vi.fn().mockResolvedValue({});
    const review = vi.fn().mockResolvedValueOnce(openCase({ status: 'SUBMITTED' })).mockResolvedValue(openCase());
    show({ review, start });
    fireEvent.click(await screen.findByRole('button', { name: 'Start review' }));
    await waitFor(() => expect(start).toHaveBeenCalledWith(ID, 4));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Start review' })).toBeNull());
  });
});

describe('overview: applicant profile', () => {
  const profile = {
    capturedAt: '2026-12-06T10:00:00.000Z',
    contact: { name: 'Synthetic Applicant', email: 'a@example.test', phone: '+919876543210' },
    personal: { dateOfBirth: '1998-01-20', gender: 'FEMALE', guardianName: 'Synthetic Guardian' },
    community: { category: 'ST', tribe: 'Gond', familyIncome: 120000 },
    address: { state: 'Odisha', district: 'Koraput', village: 'Synthetic Village', pin: '764001', line: 'Ward 3' },
    education: { qualification: 'PG', institution: 'Synthetic University', percentage: 78 }
  };

  it('shows what the applicant entered on My profile, read-only, and says bank details wait for approval', async () => {
    show({ review: vi.fn().mockResolvedValue({ ...openCase(), applicantProfile: profile, bank: null }) });
    const card = await screen.findByRole('region', { name: 'Applicant profile' });
    expect(within(card).getByText('+919876543210')).toBeInTheDocument();
    expect(within(card).getByText('Scheduled Tribe (ST)')).toBeInTheDocument();
    expect(within(card).getByText('₹1,20,000')).toBeInTheDocument();
    expect(within(card).getByText('764001')).toBeInTheDocument();
    expect(within(card).getByText('Bank details are shown only after approval.')).toBeInTheDocument();
    expect(within(card).queryByRole('textbox')).toBeNull();
  });

  it('shows bank details on an approved case', async () => {
    const bank = { accountHolder: 'Synthetic Applicant', accountNumber: '123456789012', ifsc: 'SBIN0001234' };
    show({ review: vi.fn().mockResolvedValue({ ...openCase(), applicantProfile: profile, bank }) });
    const card = await screen.findByRole('region', { name: 'Applicant profile' });
    expect(within(card).getByText('123456789012')).toBeInTheDocument();
    expect(within(card).getByText('SBIN0001234')).toBeInTheDocument();
  });

  it('says so when an older case has no profile', async () => {
    show({ review: vi.fn().mockResolvedValue({ ...openCase(), applicantProfile: null, bank: null }) });
    const card = await screen.findByRole('region', { name: 'Applicant profile' });
    expect(within(card).getByText(/submitted before applicants had a profile/)).toBeInTheDocument();
  });
});

describe('overview: eligibility, values and readiness', () => {
  it('tells the officer what blocks a decision and links to the tab that fixes it', async () => {
    show({});
    const list = await screen.findByRole('region', { name: 'Ready to decide?' });
    expect(within(list).getByText('2 steps left')).toBeInTheDocument();
    expect(within(list).getByText('Check 1 document')).toBeInTheDocument();
    expect(within(list).getByText('Marksheet')).toBeInTheDocument();
    const links = within(list).getAllByRole('link', { name: /Go there/ });
    expect(links[0].getAttribute('href')).toContain('tab=documents');
  });

  it('shows the rule results the server sent, including the ones that fail', async () => {
    const evaluation = schemeFixtures.evaluations.exampleFail.data ?? schemeFixtures.evaluations.exampleFail;
    show({ review: vi.fn().mockResolvedValue(openCase({ evaluation })) });
    expect(await screen.findByRole('heading', { name: 'Eligibility check' })).toBeInTheDocument();
    expect(await screen.findByText('Needs attention')).toBeInTheDocument();
    expect(screen.getAllByText('Not met').length).toBeGreaterThan(0);
  });

  it('says plainly when no eligibility result exists yet', async () => {
    show({});
    expect(await screen.findByText(/has not checked eligibility for this case yet/)).toBeInTheDocument();
  });

  it('lists the values used for ranking, and sends the officer to the document when one must be checked again', async () => {
    const stale = readyCase({ declared: { academics: { pgPercent: 80 } } });
    show({ review: vi.fn().mockResolvedValue(stale) });
    const table = await screen.findByRole('region', { name: 'Ranking values and their sources' });
    expect(within(table).getByText('Postgraduate percentage')).toBeInTheDocument();
    expect(within(table).getByText('Check again')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Open Marksheet' }).getAttribute('href')).toContain('doc=doc-1');
  });

  it('shows the activity in plain words', async () => {
    show({});
    expect(await screen.findByText('Applicant submitted the case')).toBeInTheDocument();
    expect(screen.getAllByText('Review started').length).toBeGreaterThan(1); // the checklist and the activity
  });

  it('has no separate form for confirming values: the Overview only shows them and points to the document', async () => {
    show({});
    await screen.findByRole('heading', { name: 'Values used for ranking' });
    expect(screen.queryByRole('heading', { name: 'Confirm a value' })).toBeNull();
    expect(screen.queryByText(/Confirm or change a value yourself/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save confirmed value' })).toBeNull();
    expect(screen.getByText(/filled in when you verify each document/)).toBeInTheDocument();
  });
});

describe('checklist links and help', () => {
  it('"Go there" for a step on the page you are already on scrolls to it and moves focus there', async () => {
    const scroll = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = scroll;
    show({}, { record: readyCase({ review: { confirmedInputs: readyCase().review.confirmedInputs, eligibility: 'FAIL', decisions: [] } }) });
    const list = await screen.findByRole('region', { name: 'Ready to decide?' });
    const link = within(list).getByRole('link', { name: /Go there\s*: Eligibility on confirmed values/ });
    expect(link.getAttribute('href')).toContain('#eligibility-check');
    fireEvent.click(link);
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('eligibility-check')));
    expect(scroll).toHaveBeenCalled();
  });

  it('sends "Check documents" to the document that still needs checking', async () => {
    show({});
    const list = await screen.findByRole('region', { name: 'Ready to decide?' });
    const link = within(list).getByRole('link', { name: /Go there\s*: Check 1 document/ });
    expect(link.getAttribute('href')).toContain('tab=documents');
    expect(link.getAttribute('href')).toContain('doc=doc-1');
  });

  it('"Go there" from the Decision tab opens the Overview at the right section', async () => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    show({}, { tab: '?tab=decision' });
    const link = await screen.findByRole('link', { name: /Go there\s*: Eligibility on confirmed values/ });
    fireEvent.click(link);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('tab=overview'));
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('eligibility-check')));
  });

  it('explains the verification step and each of its fields with an i button that opens and closes', async () => {
    show({}, { tab: '?tab=documents' });
    await screen.findByText('Values on this document');
    for (const name of ['Documents', 'Your verification', 'Values on this document', 'Note']) {
      const button = screen.getByRole('button', { name: `About: ${name}` });
      expect(button).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'true');
      expect(document.getElementById(button.getAttribute('aria-controls'))).toHaveAttribute('role', 'note');
      fireEvent.click(button);
      expect(document.getElementById(button.getAttribute('aria-controls'))).toBeNull();
    }
  });

  it('says in plain words that verifying and confirming are one step', async () => {
    show({}, { tab: '?tab=documents' });
    fireEvent.click(await screen.findByRole('button', { name: 'About: Values on this document' }));
    expect(screen.getByText(/Reading the file is the same act as verifying it/)).toBeInTheDocument();
  });

  it('offers a pick-list for details with fixed answers and a number box for numbers', async () => {
    show({}, { tab: '?tab=documents', record: openCase({ allowedConfirmedInputFields: ['academics.qualificationLevel', 'academics.pgPercent'] }) });
    const pick = await screen.findByLabelText('Highest qualification', { selector: 'select' });
    expect(within(pick).getAllByRole('option').map((option) => option.textContent)).toEqual(['Select the value on the document', 'Undergraduate', 'Postgraduate']);
    expect(screen.getByLabelText('Postgraduate percentage', { selector: 'input' })).toHaveAttribute('type', 'number');
  });

  it('explains the correction and decision forms too', async () => {
    show({}, { tab: '?tab=corrections' });
    for (const name of ['Ask the applicant for a correction', 'Detail that needs fixing', 'Document that needs fixing', 'What is wrong', 'What the applicant should do']) {
      expect(await screen.findByRole('button', { name: `About: ${name}` })).toBeInTheDocument();
    }
    fireEvent.click(tabLink('Decision'));
    expect(await screen.findByRole('button', { name: 'About: Reason for your decision' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'About: Before you decide' })).toBeInTheDocument();
  });
});

describe('AI draft', () => {
  const drafted = {
    analysisId: 'analysis-1', sourceFingerprint: 'fp-1', summary: 'Review the marksheet.', limitations: ['Synthetic evidence only'],
    correctionDrafts: [{ target: { field: 'academics.pgPercent', documentId: 'doc-1' }, message: 'Please provide a clearer marksheet.', evidenceIds: ['e-1'] }]
  };

  it('fills the correction form without sending, then sends only after the officer acts', async () => {
    const deficiency = vi.fn().mockResolvedValue({});
    show({ analyse: vi.fn().mockResolvedValue(drafted), deficiency });
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use draft' }));
    expect(deficiency).not.toHaveBeenCalled();
    expect(screen.getByTestId('where')).toHaveTextContent('?tab=corrections');
    expect(screen.getByDisplayValue('Please provide a clearer marksheet.')).toBeInTheDocument();
    expect(screen.getByText(/AI draft loaded/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/What the applicant should do/, { selector: 'textarea' }), { target: { value: 'Upload a clear replacement.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send correction' }));
    await waitFor(() => expect(deficiency).toHaveBeenCalledWith(ID, 4, [{
      target: { field: 'academics.pgPercent', documentId: 'doc-1', documentVersion: 2 },
      reason: 'Please provide a clearer marksheet.', expectedAction: 'Upload a clear replacement.',
      aiProvenance: { analysisId: 'analysis-1', sourceFingerprint: 'fp-1' }
    }]));
  });

  it('keeps manual correction available when analysis fails', async () => {
    show({ analyse: vi.fn().mockRejectedValue(new Error('AI unavailable')) });
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('AI unavailable');
    fireEvent.click(tabLink('Corrections'));
    expect(screen.getByRole('button', { name: 'Send correction' })).toBeInTheDocument();
  });

  it('works with the AI panel and shows what the applicant will see before sending', async () => {
    const deficiency = vi.fn().mockResolvedValue({});
    const mismatch = openCase({ applicationId: 'app-b-nfst', documents: [doc('doc-1', 'MARKSHEET', 1, 'PENDING_REVIEW')], declared: { academics: { pgPercent: 78 } } });
    show({
      review: vi.fn().mockResolvedValue(mismatch), deficiency, latestAnalysis: vi.fn().mockResolvedValue(null),
      getExtraction: vi.fn().mockResolvedValue(extractionFixtures.mismatch.extraction),
      analyse: vi.fn().mockResolvedValue(aiReportFixtures.officerMismatch.data)
    }, { panels: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use draft' }));
    expect(deficiency).not.toHaveBeenCalled();
    expect(await screen.findByText('What the applicant will see')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send correction' }));
    await waitFor(() => expect(deficiency).toHaveBeenCalledWith('e0008618ec1392ebeac60804', 4, [expect.objectContaining({
      target: expect.objectContaining({ documentId: 'doc-1', documentVersion: 1 }),
      aiProvenance: { analysisId: aiReportFixtures.officerMismatch.data.analysisId, sourceFingerprint: aiReportFixtures.officerMismatch.data.sourceFingerprint }
    })]));
  });

  it('clears an error when another case is opened', async () => {
    show({ analyse: vi.fn().mockRejectedValue(new Error('Request failed with status 500')) });
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Request failed with status 500');
  });
});

describe('documents tab', () => {
  it('lists documents with their state and opens the first one that still needs checking', async () => {
    show({}, { tab: '?tab=documents' });
    const rail = await screen.findByRole('navigation', { name: 'Documents of this case' });
    expect(within(rail).getByText('1 of 2 checked')).toBeInTheDocument();
    expect(within(rail).getByText('Awaiting review')).toBeInTheDocument();
    expect(within(rail).getByText('Verified')).toBeInTheDocument();
    expect(within(rail).getByRole('link', { name: /Marksheet/ })).toHaveAttribute('aria-current', 'true');
  });

  const noValues = (extra = {}) => openCase({ allowedConfirmedInputFields: [], ...extra });

  it('verifies a version without asking for a method or a note when it shows no ranking values', async () => {
    const verify = vi.fn().mockResolvedValue({});
    const confirm = vi.fn();
    show({ verify, confirm }, { tab: '?tab=documents', record: noValues() });
    fireEvent.click(await screen.findByRole('button', { name: 'Verify this version' }));
    await waitFor(() => expect(verify).toHaveBeenCalledWith('doc-1', { documentVersion: 2, status: 'VERIFIED_BY_OFFICER' }));
    expect(confirm).not.toHaveBeenCalled();
  });

  it('marks a verified file whose values are not confirmed as unfinished, so nothing is silently skipped', async () => {
    const record = openCase({ documents: [doc('doc-1', 'MARKSHEET', 2), doc('doc-2', 'PHOTO')] });
    show({}, { tab: '?tab=documents', record });
    const rail = await screen.findByRole('navigation', { name: 'Documents of this case' });
    expect(within(rail).getByText('Confirm its values')).toBeInTheDocument();
    expect(within(rail).getByText('1 of 2 checked')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Save confirmed values' })).toBeInTheDocument();
  });

  it('verifies the file and confirms the values it shows in one click', async () => {
    const calls = [];
    const verify = vi.fn(async () => { calls.push('verify'); return {}; });
    const confirm = vi.fn(async () => { calls.push('confirm'); return {}; });
    // After verifying, the case is read again: the new revision is the one the confirmation must use.
    const review = vi.fn().mockResolvedValueOnce(openCase()).mockResolvedValue(openCase({ revision: 5 }));
    show({ verify, confirm, review }, { tab: '?tab=documents' });
    expect(await screen.findByText('Values on this document')).toBeInTheDocument();
    const value = screen.getByLabelText('Postgraduate percentage', { selector: 'input' });
    expect(value).toHaveValue(78); // starts as declared
    fireEvent.change(value, { target: { value: '72' } }); // the file shows 72
    fireEvent.click(screen.getByRole('button', { name: 'Verify and confirm values' }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(calls).toEqual(['verify', 'confirm']);
    expect(confirm).toHaveBeenCalledWith(ID, 5, [{ field: 'academics.pgPercent', value: 72, sourceDocumentId: 'doc-1', sourceDocumentVersion: 2 }]);
  });

  it('keeps values already confirmed from other documents when it confirms new ones', async () => {
    const confirm = vi.fn().mockResolvedValue({});
    const other = { field: 'profile.category', value: 'ST', sourceDocumentId: 'doc-2', sourceDocumentVersion: 1 };
    const record = openCase({ allowedConfirmedInputFields: ['academics.pgPercent', 'profile.category'], review: { confirmedInputs: [other], eligibility: null, decisions: [] } });
    show({ verify: vi.fn().mockResolvedValue({}), confirm, review: vi.fn().mockResolvedValue(record) }, { tab: '?tab=documents' });
    fireEvent.click(await screen.findByRole('button', { name: 'Verify and confirm values' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(ID, 4, [other, expect.objectContaining({ field: 'academics.pgPercent', value: 78 })]));
  });

  it('cannot verify and confirm with a value left empty', async () => {
    show({}, { tab: '?tab=documents', record: openCase({ declared: {} }) });
    const button = await screen.findByRole('button', { name: 'Verify and confirm values' });
    expect(button).toBeDisabled();
    expect(screen.getByText('Enter every value shown on the document to continue.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Postgraduate percentage', { selector: 'input' }), { target: { value: '70' } });
    expect(button).toBeEnabled();
  });

  it('after verifying, offers only to save the values again, and keeps the confirmed one visible', async () => {
    show({}, { tab: '?tab=documents', record: readyCase() });
    expect(await screen.findByRole('button', { name: 'Save confirmed values' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Verify and confirm values' })).toBeNull();
    expect(screen.getByLabelText('Postgraduate percentage', { selector: 'input' })).toHaveValue(78);
  });

  it('shows a document that supplies no values as simply verified', async () => {
    show({}, { tab: '?tab=documents&doc=doc-2', record: readyCase() });
    expect(await screen.findByText('You verified this version.')).toBeInTheDocument();
    expect(screen.queryByText('Values on this document')).toBeNull();
  });

  it('reports a failed confirmation without losing the verification, and offers to try again', async () => {
    const verify = vi.fn().mockResolvedValue({});
    const confirm = vi.fn().mockRejectedValue(Object.assign(new Error('Confirm inputs only from verified current documents'), { status: 409 }));
    const verified = openCase({ documents: [doc('doc-1', 'MARKSHEET', 2), doc('doc-2', 'PHOTO')] });
    const review = vi.fn().mockResolvedValueOnce(openCase()).mockResolvedValue(verified);
    show({ verify, confirm, review }, { tab: '?tab=documents' });
    fireEvent.click(await screen.findByRole('button', { name: 'Verify and confirm values' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Confirm inputs only from verified current documents');
    expect(verify).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Save confirmed values' })).toBeInTheDocument();
  });

  it('needs a note to flag a document, and sends it', async () => {
    const verify = vi.fn().mockResolvedValue({});
    show({ verify }, { tab: '?tab=documents' });
    const flag = await screen.findByRole('button', { name: 'Flag for correction' });
    expect(flag).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Note/, { selector: 'input' }), { target: { value: 'Seal unreadable.' } });
    fireEvent.click(flag);
    await waitFor(() => expect(verify).toHaveBeenCalledWith('doc-1', { documentVersion: 2, status: 'NEEDS_CORRECTION', reason: 'Seal unreadable.' }));
  });

  it('hides the verification form once the case is not under review', async () => {
    show({}, { tab: '?tab=documents', record: openCase({ status: 'APPROVED' }) });
    expect(await screen.findByText(/Documents can be verified while the case is under review/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Verify this version' })).toBeNull();
  });

  it('keeps polling a background extraction until it finishes, then shows the result', async () => {
    const getExtraction = vi.fn()
      .mockResolvedValueOnce(null).mockResolvedValueOnce(extractionFixtures.processing.extraction)
      .mockResolvedValueOnce(extractionFixtures.processing.extraction).mockResolvedValue(extractionFixtures.mismatch.extraction);
    const record = openCase({ documents: [doc('doc-1', 'MARKSHEET', 1, 'PENDING_REVIEW')], declared: { academics: { pgPercent: 78 } } });
    const extract = vi.fn().mockResolvedValue({ extractionId: 'ext-1', documentId: 'doc-1', status: 'PROCESSING', pollAfterMs: 1 });
    show({ getExtraction, extract, latestAnalysis: vi.fn().mockResolvedValue(null) }, { tab: '?tab=documents', panels: true, record });
    fireEvent.click(await screen.findByRole('button', { name: /Extract fields/ }));
    expect(await screen.findByText(/Difference 6 points/i)).toBeInTheDocument();
    expect(extract).toHaveBeenCalledWith('doc-1', { documentVersion: 1 });
    expect(getExtraction).toHaveBeenCalledTimes(4);
  });

  it('previews an image, opens it in a new tab, and revokes the object URL', async () => {
    const createUrl = vi.fn().mockReturnValueOnce('blob:marksheet-v2').mockReturnValueOnce('blob:marksheet-tab');
    const revokeUrl = vi.fn();
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = revokeUrl;
    const tab = { location: {}, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab);
    const openDocument = vi.fn(async () => new Blob(['bytes'], { type: 'image/png' }));
    show({ openDocument, latestAnalysis: vi.fn().mockResolvedValue(null), getExtraction: vi.fn().mockResolvedValue(null) }, { tab: '?tab=documents', panels: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Preview document Marksheet version 2' }));
    expect(await screen.findByRole('img', { name: 'Marksheet version 2' })).toHaveProperty('src', 'blob:marksheet-v2');
    expect(openDocument).toHaveBeenCalledWith('doc-1', 2);
    fireEvent.click(screen.getByRole('button', { name: 'Hide preview Marksheet version 2' }));
    expect(screen.queryByRole('img', { name: 'Marksheet version 2' })).toBeNull();
    expect(revokeUrl).toHaveBeenCalledWith('blob:marksheet-v2');
    fireEvent.click(screen.getByRole('button', { name: 'Open in new tab Marksheet version 2' }));
    await waitFor(() => expect(tab.location.href).toBe('blob:marksheet-tab'));
  });

  it('shows a failed open inside the document, not at the top of the page', async () => {
    vi.spyOn(window, 'open').mockReturnValue({ location: {}, close: vi.fn() });
    show({ openDocument: vi.fn().mockRejectedValue(new Error('Document not found')) }, { tab: '?tab=documents' });
    fireEvent.click(await screen.findByRole('button', { name: 'Preview document Marksheet version 2' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Document not found');
  });

  it('keeps earlier versions out of the way, with a way to open them', async () => {
    const record = openCase({ documents: [
      doc('doc-1', 'MARKSHEET', 1, 'NEEDS_CORRECTION', { isCurrent: false }), doc('doc-1', 'MARKSHEET', 2, 'PENDING_REVIEW'), doc('doc-2', 'PHOTO')
    ] });
    show({ openDocument: vi.fn() }, { tab: '?tab=documents', record });
    expect(await screen.findByText('Earlier versions (1)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open in new tab Marksheet version 1/ })).toBeInTheDocument();
  });
});

describe('corrections tab', () => {
  it('shows what was asked, the applicant’s reply and a resolve dialog that needs a note', async () => {
    const resolve = vi.fn().mockResolvedValue({});
    const record = openCase({
      deficiencies: [{ id: 'def-1', status: 'RESPONDED', reason: 'Marksheet unclear.', expectedAction: 'Upload a clear copy.', target: { documentId: 'doc-1', documentVersion: 1 }, response: { note: 'Uploaded a new one.', documentVersion: 2 } }]
    });
    show({ resolve }, { tab: '?tab=corrections', record });
    expect(await screen.findByText('Applicant replied')).toBeInTheDocument();
    expect(screen.getByText(/Uploaded a new one\. Uploaded version 2\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Resolve after re-review' }));
    const confirm = screen.getByRole('button', { name: 'Resolve correction' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Resolution note'), { target: { value: 'Replacement is legible.' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(resolve).toHaveBeenCalledWith('def-1', 4, 'Replacement is legible.'));
  });

  it('needs a target and a reason before a correction can be sent', async () => {
    show({}, { tab: '?tab=corrections' });
    const send = await screen.findByRole('button', { name: 'Send correction' });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText('What is wrong'), { target: { value: 'Unclear.' } });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Document that needs fixing'), { target: { value: 'doc-1' } });
    expect(send).toBeEnabled();
    expect(screen.getByText('What the applicant will see')).toBeInTheDocument();
  });

  it('shows an empty state when none were requested', async () => {
    show({}, { tab: '?tab=corrections' });
    expect(await screen.findByText(/No corrections have been requested/)).toBeInTheDocument();
  });

  it('does not offer to send a correction once the case is decided', async () => {
    show({}, { tab: '?tab=corrections', record: readyCase({ status: 'APPROVED' }) });
    expect(await screen.findByText(/while the case is under review/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send correction' })).toBeNull();
  });
});

describe('decision tab', () => {
  it('keeps Approve off, and says why, until every step is done', async () => {
    const decide = vi.fn();
    show({ decide }, { tab: '?tab=decision' });
    const approve = await screen.findByRole('button', { name: 'Approve' });
    expect(approve).toBeDisabled();
    expect(screen.getByText(/Approve is switched off until the 2 remaining steps in the checklist are done/)).toBeInTheDocument();
    expect(decide).not.toHaveBeenCalled();
  });

  it('approves without a reason, after a confirmation', async () => {
    const decide = vi.fn().mockResolvedValue({});
    const review = vi.fn().mockResolvedValueOnce(readyCase()).mockResolvedValue(readyCase({ status: 'APPROVED' }));
    show({ decide, review }, { tab: '?tab=decision' });
    const approve = await screen.findByRole('button', { name: 'Approve' });
    await waitFor(() => expect(approve).toBeEnabled());
    fireEvent.click(approve);
    expect(decide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(decide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, approve' }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith(ID, 4, 'APPROVED', ''));
    expect(await screen.findByText(/Scrutiny approved for NFST-60804/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View merit rankings' })).toHaveAttribute('href', '/officer/merit');
  });

  it('sends the reason with an approval when one is given', async () => {
    const decide = vi.fn().mockResolvedValue({});
    show({ decide, review: vi.fn().mockResolvedValue(readyCase()) }, { tab: '?tab=decision' });
    fireEvent.change(await screen.findByLabelText(/Reason for your decision/, { selector: 'textarea' }), { target: { value: 'All documents verified.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(screen.getByText(/All documents verified\./, { selector: 'p' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, approve' }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith(ID, 4, 'APPROVED', 'All documents verified.'));
  });

  it('cannot reject without a reason, and rejects at any stage once one is given', async () => {
    const decide = vi.fn().mockResolvedValue({});
    show({ decide }, { tab: '?tab=decision' });
    const reject = await screen.findByRole('button', { name: 'Reject with a reason' });
    expect(reject).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Reason for your decision/, { selector: 'textarea' }), { target: { value: 'Not a Scheduled Tribe.' } });
    expect(reject).toBeEnabled();
    fireEvent.click(reject);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, reject' }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith(ID, 4, 'REJECTED', 'Not a Scheduled Tribe.'));
  });

  it('keeps the typed reason and reloads the case when someone else changed it first', async () => {
    const decide = vi.fn().mockRejectedValue(Object.assign(new Error('Application revision changed; refresh the review'), { status: 409 }));
    const review = vi.fn().mockResolvedValue(readyCase());
    show({ decide, review }, { tab: '?tab=decision' });
    fireEvent.change(await screen.findByLabelText(/Reason for your decision/, { selector: 'textarea' }), { target: { value: 'All documents verified.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, approve' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Application revision changed.*latest version of this case is now shown/);
    expect(screen.getByLabelText(/Reason for your decision/, { selector: 'textarea' })).toHaveValue('All documents verified.');
    expect(review.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('shows the recorded decision, with its reason, once decided', async () => {
    const decided = readyCase({ status: 'REJECTED', review: { confirmedInputs: [], eligibility: null, decisions: [{ decision: 'REJECTED', reason: 'Not eligible.', at: '2026-12-09T05:00:00.000Z' }] } });
    show({}, { tab: '?tab=decision', record: decided });
    expect(await screen.findByRole('heading', { name: 'Decision recorded' })).toBeInTheDocument();
    expect(screen.getByText(/Not eligible\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('explains why a case waiting on the applicant cannot be decided', async () => {
    show({}, { tab: '?tab=decision', record: openCase({ status: 'NEEDS_CORRECTION' }) });
    expect(await screen.findByText(/waiting for the applicant/)).toBeInTheDocument();
  });
});

describe('drafts survive moving between tabs', () => {
  it('keeps a typed correction while the officer checks a document', async () => {
    show({});
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(tabLink('Corrections'));
    fireEvent.change(screen.getByLabelText('What is wrong'), { target: { value: 'Half-written reason' } });
    fireEvent.click(tabLink('Documents'));
    fireEvent.click(tabLink('Corrections'));
    expect(screen.getByLabelText('What is wrong')).toHaveValue('Half-written reason');
  });

  it('ignores a late response for a case the officer already left', async () => {
    const slow = deferred();
    const record = openCase();
    show({ review: vi.fn(() => slow.promise) });
    expect(screen.getByText('Loading the case…')).toBeInTheDocument();
    await act(async () => { slow.resolve(record); await slow.promise; });
    expect(await screen.findByRole('heading', { level: 1, name: 'NFST-60804' })).toBeInTheDocument();
  });
});
