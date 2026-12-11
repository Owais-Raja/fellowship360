import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ReviewError, applicantDeficiencies, officerReviewSnapshot, prepareConfirmedInputs, prepareDeficiencies,
  prepareResolution, prepareStartReview, prepareVerification
} from './review.mjs';

const actor = { id: 'officer-synthetic-1', role: 'OFFICER' };
const now = '2026-01-01T00:00:00.000Z';
const application = { id: 'app-synthetic-1', revision: 4, status: 'UNDER_REVIEW', schemeCode: 'NFST', schemeVersion: 1 };
const document = { id: 'doc-synthetic-1', version: 2, isCurrent: true, verificationStatus: 'VERIFIED_BY_OFFICER' };
const reason = 'The synthetic marksheet value needs correction.';
const item = { target: { documentId: document.id, documentVersion: 2 }, reason, expectedAction: 'Upload a replacement.' };
const throwsCode = (fn, code) => assert.throws(fn, (error) => error instanceof ReviewError && error.code === code);

test('start review is an explicit transition request with a revision guard', () => {
  const submitted = { ...application, status: 'SUBMITTED' };
  assert.equal(prepareStartReview({ application: submitted, expectedRevision: 4, actor, now }).transition, 'UNDER_REVIEW');
  throwsCode(() => prepareStartReview({ application: submitted, expectedRevision: 3, actor, now }), 'STALE_REVISION');
  throwsCode(() => prepareStartReview({ application: submitted, expectedRevision: 4, actor: { id: 'applicant', role: 'applicant' }, now }), 'FORBIDDEN');
});

test('deficiency is version-bound and AI provenance fails closed', () => {
  const args = { application, documents: [document], expectedRevision: 4, actor, now };
  const [created] = prepareDeficiencies({ ...args, items: [item] });
  assert.equal(created.status, 'OPEN');
  assert.equal(created.target.documentVersion, 2);
  assert.equal(created.opened.actorId, actor.id);
  throwsCode(() => prepareDeficiencies({ ...args, items: [{ ...item, target: { documentId: document.id, documentVersion: 1 } }] }), 'STALE_DOCUMENT');
  const assisted = { ...item, aiProvenance: { analysisId: 'analysis-1', sourceFingerprint: 'hash-1' } };
  throwsCode(() => prepareDeficiencies({ ...args, items: [assisted] }), 'STALE_ANALYSIS');
  assert.equal(prepareDeficiencies({ ...args, items: [assisted], validateAnalysis: ({ audience }) => audience === 'OFFICER' })[0].aiProvenance.analysisId, 'analysis-1');
  const combined = { ...item, target: { field: 'academics.pgPercent', documentId: document.id, documentVersion: 2 } };
  assert.deepEqual(prepareDeficiencies({ ...args, items: [combined] })[0].target, combined.target);
  throwsCode(() => prepareDeficiencies({ ...args, items: [{ ...combined, target: { ...combined.target, documentVersion: 1 } }] }), 'STALE_DOCUMENT');
  throwsCode(() => prepareDeficiencies({ ...args, items: [{ ...combined, target: { field: 'academics.pgPercent', documentVersion: 2 } }] }), 'INVALID_INPUT');
});

test('verification rejects an obsolete document and records officer evidence', () => {
  const args = { application, document, documentVersion: 2, status: 'VERIFIED_BY_OFFICER', method: 'MANUAL_DOCUMENT_INSPECTION', reason, actor, now };
  assert.equal(prepareVerification(args).documentVersion, 2);
  throwsCode(() => prepareVerification({ ...args, documentVersion: 1 }), 'STALE_DOCUMENT');
  throwsCode(() => prepareVerification({ ...args, actor: { id: 'applicant', role: 'applicant' } }), 'FORBIDDEN');
});

test('verifying needs no note, flagging a document does', () => {
  const args = { application, document, documentVersion: 2, status: 'VERIFIED_BY_OFFICER', actor, now };
  const verified = prepareVerification(args);
  assert.equal(verified.method, 'MANUAL_DOCUMENT_INSPECTION');
  assert.equal(verified.reason, '');
  assert.equal(prepareVerification({ ...args, method: 'OTHER_CHECK', reason: 'Seal matches.' }).method, 'OTHER_CHECK');
  throwsCode(() => prepareVerification({ ...args, status: 'NEEDS_CORRECTION' }), 'INVALID_INPUT');
  assert.equal(prepareVerification({ ...args, status: 'NEEDS_CORRECTION', reason: 'Seal is unreadable.' }).reason, 'Seal is unreadable.');
});

test('resolution requires a responded deficiency and verified replacement', () => {
  const deficiency = { id: 'def-1', applicationId: application.id, status: 'RESPONDED', target: { documentId: document.id, documentVersion: 1 } };
  const args = { application, deficiency, documents: [document], expectedRevision: 4, resolutionNote: 'Checked replacement.', actor, now };
  assert.equal(prepareResolution(args).status, 'RESOLVED');
  throwsCode(() => prepareResolution({ ...args, documents: [{ ...document, verificationStatus: 'PENDING_REVIEW' }] }), 'REVIEW_REQUIRED');
  throwsCode(() => prepareResolution({ ...args, deficiency: { ...deficiency, status: 'OPEN' } }), 'INVALID_STATE');
});

test('officer snapshot is read-only data and applicant projection omits internal notes', () => {
  const review = { internalNotes: 'Synthetic internal note' };
  const snapshot = officerReviewSnapshot({ application, documents: [{ ...document, storageKey: 'private/path' }], deficiencies: [], review });
  assert.equal(snapshot.revision, 4);
  assert.equal(snapshot.documents[0].storageKey, undefined);
  snapshot.review.internalNotes = 'changed';
  assert.equal(review.internalNotes, 'Synthetic internal note');
  const [publicItem] = applicantDeficiencies([{ id: 'def-1', target: item.target, status: 'OPEN', reason, expectedAction: item.expectedAction, internalNotes: 'Private' }]);
  assert.equal(publicItem.internalNotes, undefined);
});

test('confirmed inputs need current verified evidence and reasons for OCR corrections', () => {
  const source = { ...document, extraction: { candidates: { 'academics.pgPercent': 78 } } };
  const input = { field: 'academics.pgPercent', value: 72, sourceDocumentId: document.id, sourceDocumentVersion: 2 };
  const args = { application, documents: [source], confirmedInputs: [input], expectedRevision: 4, actor, now };
  throwsCode(() => prepareConfirmedInputs(args), 'INVALID_INPUT');
  const [confirmed] = prepareConfirmedInputs({ ...args, confirmedInputs: [{ ...input, ocrOverrideReason: 'Read the clearer scan.' }] });
  assert.equal(confirmed.confirmed.actorId, actor.id);
  throwsCode(() => prepareConfirmedInputs({ ...args, documents: [{ ...source, verificationStatus: 'PENDING_REVIEW' }] }), 'REVIEW_REQUIRED');
  throwsCode(() => prepareConfirmedInputs({ ...args, confirmedInputs: [{ ...input, sourceDocumentVersion: 1 }] }), 'STALE_DOCUMENT');
  throwsCode(() => prepareConfirmedInputs({ ...args, confirmedInputs: [input, input] }), 'INVALID_INPUT');
});

test('confirmed inputs read M4 array OCR candidates and allow optional expectedAction', () => {
  const m4Doc = { ...document, extraction: { candidates: [{ field: 'percentage', status: 'FOUND', value: 78, confidence: 92, sourceText: '78%' }] } };
  const nfstInput = { field: 'academics.pgPercent', value: 72, sourceDocumentId: document.id, sourceDocumentVersion: 2 };
  throwsCode(() => prepareConfirmedInputs({ application, documents: [m4Doc], confirmedInputs: [nfstInput], expectedRevision: 4, actor, now }), 'INVALID_INPUT');
  const [ok] = prepareConfirmedInputs({ application, documents: [m4Doc], confirmedInputs: [{ ...nfstInput, value: 78 }], expectedRevision: 4, actor, now });
  assert.equal(ok.value, 78);

  const nosApp = { ...application, schemeCode: 'NOS' };
  const nosInput = { field: 'academics.qualifyingPercent', value: 72, sourceDocumentId: document.id, sourceDocumentVersion: 2 };
  throwsCode(() => prepareConfirmedInputs({ application: nosApp, documents: [m4Doc], confirmedInputs: [nosInput], expectedRevision: 4, actor, now }), 'INVALID_INPUT');

  const [optionalDef] = prepareDeficiencies({
    application, documents: [document], expectedRevision: 4, actor, now,
    items: [{ target: { field: 'academics.pgPercent' }, reason }]
  });
  assert.equal(optionalDef.expectedAction, undefined);
});

test('a confirmed input records the declared value it was confirmed against', () => {
  const app = { ...application, declaredData: { academics: { pgPercent: 78 } } };
  const source = { ...document, extraction: { candidates: { 'academics.pgPercent': 72 } } };
  const input = { field: 'academics.pgPercent', value: 72, sourceDocumentId: document.id, sourceDocumentVersion: 2, ocrOverrideReason: 'Clearer scan.' };
  const [confirmed] = prepareConfirmedInputs({ application: app, documents: [source], confirmedInputs: [input], expectedRevision: 4, actor, now });
  assert.equal(confirmed.declaredAtConfirmation, 78, 'declared value at the time of confirmation');
  // A field the applicant never declared records null, not undefined, so the snapshot is explicit.
  const [undeclared] = prepareConfirmedInputs({ application: { ...application, declaredData: {} }, documents: [document], confirmedInputs: [{ ...input, ocrOverrideReason: null }], expectedRevision: 4, actor, now });
  assert.equal(undeclared.declaredAtConfirmation, null);
});

test('the officer snapshot carries the submitted profile and bank details as read-only copies', () => {
  const applicantProfile = { contact: { name: 'Synthetic Person', phone: '9876543210' }, address: { pin: '764001' } };
  const bank = { accountHolder: 'Synthetic Person', accountNumber: '123456789012', ifsc: 'SBIN0001234' };
  const snapshot = officerReviewSnapshot({ application: { ...application, applicantProfile, bank }, documents: [], deficiencies: [], review: null });
  assert.deepEqual(snapshot.applicantProfile, applicantProfile);
  assert.deepEqual(snapshot.bank, bank);
  assert.notEqual(snapshot.applicantProfile, applicantProfile, 'a copy, not the stored object');
  const bare = officerReviewSnapshot({ application, documents: [], deficiencies: [], review: null });
  assert.equal(bare.applicantProfile, null);
  assert.equal(bare.bank, null);
});
