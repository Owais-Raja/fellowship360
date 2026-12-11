import { describe, expect, it } from 'vitest';
import {
  confirmationIsStale, daysSince, fieldsToConfirm, groupOf, matchesSearch, nextStep, progressSteps,
  documentToConfirm, fieldsForDocument, readiness, requiredDocuments, shortRef, SORTS, tabCounts, waitingLabel
} from './caseModel.js';

const verifiedDoc = (id, type, version = 1) => ({ id, type, version, isCurrent: true, verificationStatus: 'VERIFIED_BY_OFFICER' });
const pendingDoc = (id, type, version = 1) => ({ id, type, version, isCurrent: true, verificationStatus: 'PENDING_REVIEW' });

const base = () => ({
  applicationId: 'a'.repeat(19) + '60804', status: 'UNDER_REVIEW', schemeCode: 'NFST',
  declared: { academics: { pgPercent: 78 } },
  timeline: [{ at: '2026-12-07T05:00:00Z', to: 'SUBMITTED' }, { at: '2026-12-08T05:00:00Z', to: 'UNDER_REVIEW' }],
  documentRequirements: [{ type: 'MARKSHEET', required: true }, { type: 'PHOTO', required: true }, { type: 'INCOME_CERTIFICATE', required: false }],
  allowedConfirmedInputFields: ['academics.pgPercent'],
  documents: [verifiedDoc('d1', 'MARKSHEET', 2), verifiedDoc('d2', 'PHOTO')],
  deficiencies: [],
  review: { confirmedInputs: [{ field: 'academics.pgPercent', value: 78, sourceDocumentId: 'd1', sourceDocumentVersion: 2, declaredAtConfirmation: 78 }], eligibility: 'PASS' }
});

describe('queue helpers', () => {
  it('names a case by scheme and the last five characters of its id', () => {
    expect(shortRef({ id: '69f1c0a2e4b0aa1c2d760804', schemeCode: 'NFST' })).toBe('NFST-60804');
    expect(shortRef({ applicationId: 'xx-3ba25', schemeCode: 'NOS' })).toBe('NOS-3BA25');
  });

  it('puts every status in exactly one list', () => {
    expect(['SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'].map(groupOf)).toEqual(['action', 'action', 'action']);
    expect(groupOf('NEEDS_CORRECTION')).toBe('waiting');
    expect(['APPROVED', 'REJECTED'].map(groupOf)).toEqual(['decided', 'decided']);
  });

  it('counts whole days waiting and words them plainly', () => {
    const now = new Date('2026-12-11T12:00:00Z');
    expect(daysSince('2026-12-04T05:00:00Z', now)).toBe(7);
    expect(daysSince(null, now)).toBeNull();
    expect(daysSince('garbage', now)).toBeNull();
    expect([0, 1, 7, null].map(waitingLabel)).toEqual(['Today', '1 day', '7 days', '']);
  });

  it('says what to do next from the queue summary', () => {
    expect(nextStep({ status: 'SUBMITTED' })).toMatchObject({ label: 'Start the review', cta: 'Start review', needsMe: true });
    expect(nextStep({ status: 'RESUBMITTED' }).label).toMatch(/corrections/);
    expect(nextStep({ status: 'UNDER_REVIEW', respondedDeficiencies: 2 }).label).toBe('Check 2 applicant replies');
    expect(nextStep({ status: 'UNDER_REVIEW', respondedDeficiencies: 1 }).label).toBe('Check 1 applicant reply');
    expect(nextStep({ status: 'UNDER_REVIEW', documentsTotal: 5, documentsVerified: 2 }).label).toBe('Verify 3 documents');
    expect(nextStep({ status: 'UNDER_REVIEW', documentsTotal: 5, documentsVerified: 5 }).label).toBe('Confirm values and decide');
    expect(nextStep({ status: 'NEEDS_CORRECTION' })).toMatchObject({ needsMe: false });
    expect(nextStep({ status: 'APPROVED' })).toMatchObject({ label: 'Approved', needsMe: false });
  });

  it('does not invent a document count an older server did not send', () => {
    expect(nextStep({ status: 'UNDER_REVIEW' }).label).toBe('Confirm values and decide');
  });

  it('searches reference, id, applicant name and scheme, ignoring case', () => {
    const item = { id: '69f1c0a2e4b0aa1c2d760804', schemeCode: 'NFST', applicantName: 'Asha Munda' };
    expect(['60804', 'nfst-608', 'asha', 'MUNDA', 'nfst', '69f1c0a2'].every((text) => matchesSearch(item, text))).toBe(true);
    expect(matchesSearch(item, 'zzz')).toBe(false);
    expect(matchesSearch(item, '   ')).toBe(true);
    expect(matchesSearch({ id: 'x', schemeCode: 'NOS' }, 'asha')).toBe(false);
  });

  it('sorts oldest first by default and puts cases without a date last', () => {
    const items = [{ id: 'b', submittedAt: '2026-12-09T00:00:00Z' }, { id: 'c' }, { id: 'a', submittedAt: '2026-12-01T00:00:00Z' }];
    expect([...items].sort(SORTS.oldest.compare).map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect([...items].sort(SORTS.newest.compare).map((item) => item.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('required documents', () => {
  it('lists the scheme requirements, not every upload, and flags what is unverified or missing', () => {
    const review = base();
    review.documents = [verifiedDoc('d1', 'MARKSHEET', 2), pendingDoc('d9', 'INCOME_CERTIFICATE')];
    const docs = requiredDocuments(review);
    expect(docs.map((doc) => [doc.type, doc.verified, Boolean(doc.document)])).toEqual([['MARKSHEET', true, true], ['PHOTO', false, false]]);
  });

  it('falls back to the uploaded documents when the server sends no requirement list', () => {
    const review = base();
    delete review.documentRequirements;
    expect(requiredDocuments(review)).toHaveLength(2);
  });

  it('ignores historical document versions', () => {
    const review = base();
    review.documents = [{ ...pendingDoc('d1', 'MARKSHEET', 1), isCurrent: false }, verifiedDoc('d1', 'MARKSHEET', 2), verifiedDoc('d2', 'PHOTO')];
    expect(requiredDocuments(review).every((doc) => doc.verified)).toBe(true);
  });
});

describe('confirmed values', () => {
  it('needs nothing when the value is confirmed against the current verified document', () => {
    expect(fieldsToConfirm(base())).toEqual([]);
  });

  it('asks again when the source document is replaced or no longer verified', () => {
    const replaced = base();
    replaced.documents = [verifiedDoc('d1', 'MARKSHEET', 3), verifiedDoc('d2', 'PHOTO')];
    expect(fieldsToConfirm(replaced)).toEqual(['academics.pgPercent']);
    const unverified = base();
    unverified.documents = [pendingDoc('d1', 'MARKSHEET', 2), verifiedDoc('d2', 'PHOTO')];
    expect(fieldsToConfirm(unverified)).toEqual(['academics.pgPercent']);
  });

  it('asks again when the applicant changed the declared value after confirmation', () => {
    const review = base();
    review.declared = { academics: { pgPercent: 80 } };
    expect(confirmationIsStale(review.review.confirmedInputs[0], review)).toBe(true);
    expect(fieldsToConfirm(review)).toEqual(['academics.pgPercent']);
  });

  it('leaves older confirmations without a snapshot alone, as the server does', () => {
    const review = base();
    delete review.review.confirmedInputs[0].declaredAtConfirmation;
    review.declared = { academics: { pgPercent: 99 } };
    expect(fieldsToConfirm(review)).toEqual([]);
  });
});

describe('readiness (the "Ready to decide?" checklist)', () => {
  it('is ready only when every step is done and the case is under review', () => {
    const result = readiness(base());
    expect(result.items.map((item) => item.key)).toEqual(['started', 'documents', 'corrections', 'eligibility']);
    expect(result.items.map((item) => item.done)).toEqual([true, true, true, true]);
    expect(result.ready).toBe(true);
    expect(result.remaining).toBe(0);
    expect(readiness({ ...base(), status: 'APPROVED' }).ready).toBe(false);
  });

  it('has no separate "confirm values" step: a document is done when it is verified and its values are confirmed', () => {
    const review = base();
    review.review.confirmedInputs = [];
    review.review.eligibility = null;
    const item = readiness(review).items.find((entry) => entry.key === 'documents');
    expect(item).toMatchObject({ done: false, label: 'Check 1 document', tab: 'documents', doc: 'd1' });
    expect(item.detail).toBe('Marksheet (confirm its values)');
    expect(readiness(review).items.some((entry) => entry.key === 'values')).toBe(false);
  });

  it('names exactly which documents are blocking', () => {
    const review = base();
    review.documents = [verifiedDoc('d1', 'MARKSHEET', 2), pendingDoc('d2', 'PHOTO')];
    const item = readiness(review).items.find((entry) => entry.key === 'documents');
    expect(item).toMatchObject({ done: false, label: 'Check 1 document', tab: 'documents', doc: 'd2' });
    expect(item.detail).toBe('Photograph');
  });

  it('flags a required document the applicant never uploaded', () => {
    const review = base();
    review.documents = [verifiedDoc('d1', 'MARKSHEET', 2)];
    expect(readiness(review).items[1].detail).toBe('Photograph (not uploaded)');
  });

  it('counts replies and open corrections separately', () => {
    const review = base();
    review.deficiencies = [{ id: 'x', status: 'RESPONDED' }, { id: 'y', status: 'OPEN' }, { id: 'z', status: 'RESOLVED' }];
    const item = readiness(review).items[2];
    expect(item.done).toBe(false);
    expect(item.label).toBe('Resolve 2 corrections');
    expect(item.detail).toBe('1 reply to check · 1 waiting on the applicant');
  });

  it('blocks on eligibility that is not a pass, even when values are confirmed', () => {
    for (const outcome of ['FAIL', 'UNKNOWN', null]) {
      const review = base();
      review.review.eligibility = outcome;
      const result = readiness(review);
      expect(result.ready).toBe(false);
      expect(result.items[3].done).toBe(false);
    }
  });

  it('cannot be ready with no confirmed values, whatever the stored eligibility says', () => {
    const review = base();
    review.review.confirmedInputs = [];
    expect(readiness(review).ready).toBe(false);
  });

  it('asks for a document to be checked again when the applicant changed the value it showed', () => {
    const review = base();
    review.declared = { academics: { pgPercent: 80 } };
    const item = readiness(review).items[1];
    expect(item).toMatchObject({ done: false, doc: 'd1' });
    expect(item.detail).toBe('Marksheet (confirm its values)');
  });

  it('is not ready before the review is started', () => {
    const result = readiness({ ...base(), status: 'SUBMITTED' });
    expect(result.items[0]).toMatchObject({ done: false });
    expect(result.ready).toBe(false);
    expect(result.blockedReason).toMatch(/left/);
  });

  it('says when the review was started, from the history', () => {
    expect(readiness(base()).items[0].detail).toBe('Started 8 Dec');
  });
});

describe('progress strip', () => {
  it('has four steps in the order of the work and locks Decide until ready', () => {
    const review = base();
    review.documents = [verifiedDoc('d1', 'MARKSHEET', 2), pendingDoc('d2', 'PHOTO')];
    const steps = progressSteps(review);
    expect(steps.map((step) => step.key)).toEqual(['start', 'documents', 'corrections', 'decide']);
    expect(steps[1]).toMatchObject({ detail: '1 of 2 checked', state: 'active', fraction: 0.5 });
    expect(steps[3]).toMatchObject({ state: 'locked', detail: 'Locked' });
  });

  it('does not count a verified document whose values are not confirmed yet', () => {
    const review = base();
    review.review.confirmedInputs = [];
    expect(progressSteps(review)[1]).toMatchObject({ detail: '1 of 2 checked' });
  });

  it('opens Decide when the case is ready, and shows the outcome once decided', () => {
    expect(progressSteps(base())[3]).toMatchObject({ state: 'active', detail: 'Ready' });
    expect(progressSteps({ ...base(), status: 'APPROVED' })[3]).toMatchObject({ state: 'done', detail: 'Approved' });
    expect(progressSteps({ ...base(), status: 'REJECTED' })[3]).toMatchObject({ detail: 'Rejected' });
  });

  it('locks everything after Start review until the review has started', () => {
    const steps = progressSteps({ ...base(), status: 'SUBMITTED' });
    expect(steps[0]).toMatchObject({ state: 'active', detail: 'Not started' });
    expect(steps.slice(1).every((step) => step.state === 'locked')).toBe(true);
  });

  it('describes outstanding corrections', () => {
    const review = base();
    review.deficiencies = [{ id: 'x', status: 'RESPONDED' }];
    expect(progressSteps(review)[2].detail).toBe('1 reply to check');
    review.deficiencies = [{ id: 'x', status: 'OPEN' }];
    expect(progressSteps(review)[2].detail).toBe('1 with applicant');
  });
});

describe('tab counts', () => {
  it('counts current documents and unresolved corrections', () => {
    const review = base();
    review.deficiencies = [{ status: 'OPEN' }, { status: 'RESOLVED' }];
    expect(tabCounts(review)).toEqual({ documents: 2, corrections: 1 });
  });
});

describe('values come from the document that shows them', () => {
  it('lists, for each document, only the details the scheme asks officers to confirm', () => {
    const review = base();
    review.allowedConfirmedInputFields = ['academics.pgPercent', 'profile.category', 'admission.mode'];
    expect(fieldsForDocument(review, { type: 'MARKSHEET' })).toEqual(['academics.pgPercent']);
    expect(fieldsForDocument(review, { type: 'CATEGORY_CERTIFICATE' })).toEqual(['profile.category']);
    expect(fieldsForDocument(review, { type: 'ADMISSION_LETTER' })).toEqual(['admission.mode']);
    expect(fieldsForDocument(review, { type: 'PHOTO' })).toEqual([]);
    expect(fieldsForDocument(review, null)).toEqual([]);
  });

  it('points the checklist at the first document that still has something to confirm', () => {
    const review = base();
    review.review.confirmedInputs = [];
    expect(documentToConfirm(review)?.id).toBe('d1');
    expect(readiness(review).items.find((item) => item.key === 'documents')).toMatchObject({ tab: 'documents', doc: 'd1' });
  });

  it('points nowhere once everything is confirmed', () => {
    expect(documentToConfirm(base())).toBeNull();
  });
});
