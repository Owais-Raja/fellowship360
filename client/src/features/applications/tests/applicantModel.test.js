import { describe, expect, it } from 'vitest';
import fixtures from '../mocks/applicationFixtures.json';
import {
  applicantStatusLabel, daysLeftText, deadlineOf, fixItems, fixSummary, listMessage, nextAction, readTabFromParam,
  startAction, statusMessage, stepFromParam, stepNotes
} from '../applicantModel.js';

const details = fixtures['GET /applications/:id'];
const draft = details.draftComplete.data;
const correction = details.needsCorrection.data;
const responded = details.responded.data;
const clone = (value) => structuredClone(value);

describe('status wording for applicants', () => {
  it('says "Approved after review" instead of the officers\' word, and leaves the rest alone', () => {
    expect(applicantStatusLabel('APPROVED', 'Scrutiny approved')).toBe('Approved after review');
    expect(applicantStatusLabel('REJECTED', 'Rejected')).toBe('Rejected');
    expect(applicantStatusLabel('DRAFT')).toBe('DRAFT');
  });
});

describe('addresses of the steps and tabs', () => {
  it('accepts only known steps and falls back for tabs', () => {
    expect(stepFromParam('documents')).toBe('documents');
    expect(stepFromParam('nope')).toBeNull();
    expect(stepFromParam(null)).toBeNull();
    expect(readTabFromParam('history')).toBe('history');
    expect(readTabFromParam('nope')).toBe('summary');
  });
});

describe('deadline', () => {
  const schemes = [{ code: 'NFST', openCycles: [{ id: 'NFST-2026-27', closesOn: '2027-01-31' }] }];
  it('counts the days left in the application\'s own round', () => {
    expect(deadlineOf({ cycleId: 'NFST-2026-27' }, schemes, new Date('2026-12-11T10:00:00Z'))).toEqual({ closesOn: '2027-01-31', days: 51 });
  });
  it('is null when the round is not open or the list is missing', () => {
    expect(deadlineOf({ cycleId: 'NOS-2026-27' }, schemes)).toBeNull();
    expect(deadlineOf({ cycleId: 'NFST-2026-27' }, undefined)).toBeNull();
    expect(deadlineOf({ cycleId: 'NFST-2026-27' }, [{ openCycles: [{ id: 'NFST-2026-27', closesOn: 'garbage' }] }])).toBeNull();
  });
  it('words the days plainly', () => {
    expect([0, 1, 51].map(daysLeftText)).toEqual(['closes today', '1 day left', '51 days left']);
  });
});

describe('next action', () => {
  it('sends a complete draft to review and submit', () => {
    expect(nextAction(draft)).toMatchObject({ step: 'submit', title: 'Check your answers, then submit' });
  });

  it('asks for the missing answers first, naming them', () => {
    const incomplete = clone(draft);
    incomplete.declaredData.academics.pgPercent = null;
    const action = nextAction(incomplete);
    expect(action).toMatchObject({ step: 'details', title: 'Answer 1 more question', button: 'Continue your details' });
    expect(action.text).toMatch(/Postgraduate percentage/);
  });

  it('asks for missing documents once the answers are in', () => {
    const missing = clone(draft);
    const doc = missing.requirements.documents.find((item) => item.required);
    doc.documentId = null;
    expect(nextAction(missing)).toMatchObject({ step: 'documents', title: 'Upload 1 more document' });
  });

  it('says how many corrections are waiting, and when they are all answered', () => {
    expect(nextAction(correction)).toMatchObject({ tone: 'act', button: 'Fix these now', step: null });
    expect(nextAction(correction).title).toMatch(/^Fix \d+ things? the officer asked about$/);
    expect(nextAction(responded)).toMatchObject({ tone: 'go', title: 'Send your corrections to the officer' });
  });

  it('has nothing for the applicant to do once it is sent', () => {
    expect(nextAction({ ...draft, status: 'UNDER_REVIEW' })).toBeNull();
    expect(nextAction({ ...draft, status: 'APPROVED' })).toBeNull();
  });
});

describe('step notes', () => {
  it('counts answers and uploads and says whether review is ready', () => {
    const notes = stepNotes(draft);
    expect(notes.details).toMatch(/^All \d+ answered$/);
    expect(notes.documents).toMatch(/^\d+ of \d+ uploaded$/);
    expect(notes.submit).toBe('Ready to submit');
    const incomplete = clone(draft);
    incomplete.declaredData.academics.pgPercent = null;
    expect(stepNotes(incomplete).details).toMatch(/^\d+ of \d+ answered$/);
    expect(stepNotes(incomplete).submit).toBe('Not ready yet');
  });

  it('locks what the officer did not ask about during a correction', () => {
    const notes = stepNotes(correction);
    expect(Object.values(notes)).toContain('Correction needed');
    expect(notes.submit).toBe('Send your corrections');
  });

  it('says "Sent" once the application is with the officer', () => {
    expect(stepNotes({ ...draft, status: 'UNDER_REVIEW' })).toEqual({ details: 'Sent', documents: 'Sent', submit: 'Sent' });
  });
});

describe('fix checklist', () => {
  it('lists what the officer said and what was asked, not yet answered', () => {
    const [item] = fixItems(correction);
    expect(item).toMatchObject({ done: false, status: 'Not answered yet.' });
    expect(item.title).toMatch(/Postgraduate percentage/);
    expect(item.reason).toBeTruthy();
  });

  it('marks an answered correction done and describes the answer', () => {
    const [item] = fixItems(responded);
    expect(item.done).toBe(true);
    expect(item.status).toMatch(/^(You uploaded version \d+|You changed the answer|note:|Answered)/);
  });

  it('counts what is left and is ready only when every one is answered', () => {
    expect(fixSummary(correction)).toMatchObject({ ready: false });
    expect(fixSummary(correction).left).toBeGreaterThan(0);
    expect(fixSummary(responded)).toMatchObject({ ready: true, left: 0, title: 'Send your corrections to the officer' });
  });

  it('ignores corrections the officer already resolved in an earlier round', () => {
    const later = clone(responded);
    later.deficiencies.push({ ...later.deficiencies[0], id: 'old', status: 'RESOLVED' });
    expect(fixItems(later)).toHaveLength(responded.deficiencies.length);
  });

  it('describes a note-only answer', () => {
    const noted = clone(correction);
    noted.deficiencies[0] = { ...noted.deficiencies[0], status: 'RESPONDED', response: { note: 'The marksheet is correct.', documentId: null, documentVersion: null } };
    expect(fixItems(noted)[0].status).toContain('note: “The marksheet is correct.”');
  });
});

describe('what a sent application\'s status means', () => {
  const base = { ...draft, timeline: [{ to: 'SUBMITTED' }] };
  it('explains each stage in plain words', () => {
    expect(statusMessage({ ...base, status: 'SUBMITTED' }).title).toMatch(/waiting for an officer/);
    expect(statusMessage({ ...base, status: 'UNDER_REVIEW' }).title).toMatch(/reviewing/);
    expect(statusMessage({ ...base, status: 'RESUBMITTED' }).title).toMatch(/corrections were sent/);
    expect(statusMessage({ ...base, status: 'APPROVED' })).toMatchObject({ tone: 'success' });
    expect(statusMessage({ ...base, status: 'APPROVED' }).text).toMatch(/not a scholarship award/);
  });

  it('shows the officer\'s reason on a rejection', () => {
    const rejected = { ...base, status: 'REJECTED', timeline: [{ to: 'SUBMITTED' }, { to: 'REJECTED', reason: 'The certificate is not from a competent authority.' }] };
    expect(statusMessage(rejected)).toMatchObject({ tone: 'error', reason: 'The certificate is not from a competent authority.', text: 'The officer gave this reason:' });
  });

  it('does not invent a reason when there is none', () => {
    const rejected = { ...base, status: 'REJECTED', timeline: [{ to: 'REJECTED' }] };
    expect(statusMessage(rejected)).toMatchObject({ reason: null });
    expect(statusMessage(rejected).text).toMatch(/Contact the scheme team/);
  });

  it('has no message for a draft or a correction', () => {
    expect(statusMessage(draft)).toBeNull();
    expect(statusMessage(correction)).toBeNull();
  });
});

describe('one line for a list row', () => {
  it('says what is going on from the summary alone', () => {
    expect(listMessage({ status: 'DRAFT' })).toBe('Not sent yet. Only you can see it.');
    expect(listMessage({ status: 'NEEDS_CORRECTION', openDeficiencies: 2 })).toBe('2 corrections waiting for you.');
    expect(listMessage({ status: 'NEEDS_CORRECTION', openDeficiencies: 1 })).toBe('1 correction waiting for you.');
    expect(listMessage({ status: 'NEEDS_CORRECTION', openDeficiencies: 0 })).toMatch(/Send them/);
    expect(listMessage({ status: 'APPROVED' })).toMatch(/not a scholarship award/);
  });
});

describe('what a scheme card\'s main button does', () => {
  const cycle = { id: 'NFST-2026-27' };
  it('starts an application when the applicant has none for this round', () => {
    expect(startAction(cycle, [])).toEqual({ label: 'Start application', to: '/applications/new?cycleId=NFST-2026-27', primary: true });
    expect(startAction(cycle, undefined).label).toBe('Start application');
    expect(startAction(cycle, [{ id: 'x', cycleId: 'NOS-2026-27', status: 'DRAFT' }]).label).toBe('Start application');
  });
  it('continues the existing application instead of creating a duplicate', () => {
    expect(startAction(cycle, [{ id: 'a1', cycleId: cycle.id, status: 'DRAFT' }])).toEqual({ label: 'Continue your draft', to: '/applications/a1', primary: false });
    expect(startAction(cycle, [{ id: 'a1', cycleId: cycle.id, status: 'NEEDS_CORRECTION', openDeficiencies: 2 }])).toMatchObject({ label: 'Continue: fix 2 things', primary: true });
    expect(startAction(cycle, [{ id: 'a1', cycleId: cycle.id, status: 'NEEDS_CORRECTION', openDeficiencies: 1 }]).label).toBe('Continue: fix 1 thing');
    expect(startAction(cycle, [{ id: 'a1', cycleId: cycle.id, status: 'NEEDS_CORRECTION', openDeficiencies: 0 }]).label).toBe('Continue: send your corrections');
    expect(startAction(cycle, [{ id: 'a1', cycleId: cycle.id, status: 'UNDER_REVIEW' }])).toMatchObject({ label: 'View your application', to: '/applications/a1' });
  });
});
