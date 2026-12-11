import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryReviewPorts } from './fixtures/memoryPorts.mjs';
import { createReviewService } from './service.mjs';
import { ReviewError } from './review.mjs';

const actor = { id: 'officer-synthetic-1', role: 'OFFICER' };
const applicant = { id: 'applicant-synthetic-1', role: 'APPLICANT' };
const fixedClock = () => new Date('2026-01-01T00:00:00.000Z');
const document = { id: 'doc-1', type: 'MARKSHEET', version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW' };
const caseRecord = (id = 'app-1', status = 'SUBMITTED') => ({
  application: { id, cycleId: 'cycle-1', schemeCode: 'NFST', schemeVersion: 1, status, revision: 1 },
  documents: [{ ...document, id: `doc-${id}` }], deficiencies: [],
  review: { confirmedInputs: [], decisions: [] },
  documentRequirements: [{ type: 'MARKSHEET', required: true }],
  allowedFieldTargets: ['academics.pgPercent'],
  allowedConfirmedInputFields: ['academics.pgPercent'],
  syntheticEligibilityOutcome: 'PASS'
});
const serviceWith = (cases, analyses = []) => {
  const ports = createMemoryReviewPorts({ cases, cycles: [{ id: 'cycle-1', schemeVersion: 1,
    meritStrategy: { id: 'NFST_PG_PERCENT_DESC', inputSource: 'OFFICER_CONFIRMED',
      tieMethod: 'COMPETITION', sortKeys: [{ field: 'academics.pgPercent', direction: 'DESC' }] } }], analyses });
  return { service: createReviewService({ ports, clock: fixedClock }), ports };
};
const rejectsCode = (promise, code) => assert.rejects(promise, (error) => error instanceof ReviewError && error.code === code);

test('service refuses an incomplete port adapter', () => {
  assert.throws(() => createReviewService({ ports: {} }), (error) => error.code === 'INVALID_INPUT' && /listCases/.test(error.message));
});

test('verifies the current replacement when M3 returns version history oldest first', async () => {
  const record = caseRecord('replacement', 'UNDER_REVIEW');
  record.documents = [
    { ...document, isCurrent: false },
    { ...document, version: 2, isCurrent: true }
  ];
  const { service } = serviceWith([record]);
  await service.verify({ actor, documentId: 'doc-1', documentVersion: 2,
    status: 'VERIFIED_BY_OFFICER', method: 'MANUAL_DOCUMENT_INSPECTION', reason: 'Checked replacement.' });
});

test('queue and review GET equivalents never mutate; applicant is denied', async () => {
  const { service, ports } = serviceWith([caseRecord()]);
  assert.equal((await service.queue({ actor }))[0].status, 'SUBMITTED');
  assert.equal((await service.review({ actor, applicationId: 'app-1' })).revision, 1);
  assert.equal(ports.getCase('app-1').application.revision, 1);
  await rejectsCode(service.queue({ actor: applicant }), 'FORBIDDEN');
  await rejectsCode(service.review({ actor: applicant, applicationId: 'app-1' }), 'FORBIDDEN');
});

test('accepts M3 declaredData and a deficiency bound by its owning case', async () => {
  const record = caseRecord('m3-case', 'UNDER_REVIEW');
  record.application.declaredData = { academics: { pgPercent: 78 } };
  record.deficiencies = [{ id: 'def-m3', status: 'RESPONDED', target: { field: 'academics.pgPercent' } }];
  const { service, ports } = serviceWith([record]);
  assert.deepEqual((await service.review({ actor, applicationId: 'm3-case' })).declared, record.application.declaredData);
  await service.resolve({ actor, deficiencyId: 'def-m3', expectedRevision: 1, resolutionNote: 'Correction checked.' });
  assert.equal(ports.getCase('m3-case').deficiencies[0].status, 'RESOLVED');
});

test('start review, verify, confirm and approve through the adapter', async () => {
  const { service, ports } = serviceWith([caseRecord()]);
  await service.start({ actor, applicationId: 'app-1', expectedRevision: 1 });
  await rejectsCode(service.start({ actor, applicationId: 'app-1', expectedRevision: 1 }), 'STALE_REVISION');
  await rejectsCode(service.verify({ actor, documentId: 'doc-app-1', documentVersion: 2,
    status: 'VERIFIED_BY_OFFICER', method: 'MANUAL_DOCUMENT_INSPECTION', reason: 'Checked.' }), 'STALE_DOCUMENT');
  await service.verify({ actor, documentId: 'doc-app-1', documentVersion: 1,
    status: 'VERIFIED_BY_OFFICER', method: 'MANUAL_DOCUMENT_INSPECTION', reason: 'Checked.' });
  await service.confirm({ actor, applicationId: 'app-1', expectedRevision: 3, confirmedInputs: [{
    field: 'academics.pgPercent', value: 78, sourceDocumentId: 'doc-app-1', sourceDocumentVersion: 1
  }] });
  await service.decide({ actor, applicationId: 'app-1', expectedRevision: 4, decision: 'APPROVED', reason: 'All gates pass.' });
  assert.equal(ports.getCase('app-1').application.status, 'APPROVED');
  assert.deepEqual((await service.merit({ actor, cycleId: 'cycle-1' })).ranked.map(({ rank }) => rank), [1]);
  assert.equal(ports.getCase('app-1').auditEvents.length, 4);
});

test('AI draft submission needs current officer analysis; manual correction works', async () => {
  const record = caseRecord('app-2', 'UNDER_REVIEW');
  const analysis = { id: 'analysis-1', applicationId: 'app-2', audience: 'OFFICER', sourceFingerprint: 'fp-1', current: true };
  const { service } = serviceWith([record], [analysis]);
  const basic = { target: { documentId: 'doc-app-2', documentVersion: 1 }, reason: 'Synthetic mismatch.', expectedAction: 'Replace marksheet.' };
  await rejectsCode(service.requestDeficiencies({ actor, applicationId: 'app-2', expectedRevision: 1,
    items: [{ ...basic, aiProvenance: { analysisId: 'analysis-1', sourceFingerprint: 'old' } }] }), 'STALE_ANALYSIS');
  await service.requestDeficiencies({ actor, applicationId: 'app-2', expectedRevision: 1,
    items: [{ ...basic, aiProvenance: { analysisId: 'analysis-1', sourceFingerprint: 'fp-1' } }] });
  assert.equal((await service.review({ actor, applicationId: 'app-2' })).status, 'NEEDS_CORRECTION');
  const { service: manual } = serviceWith([caseRecord('app-3', 'UNDER_REVIEW')]);
  await manual.requestDeficiencies({ actor, applicationId: 'app-3', expectedRevision: 1,
    items: [{ ...basic, target: { documentId: 'doc-app-3', documentVersion: 1 } }] });
});

test('approval remains blocked when a mandatory document is not verified', async () => {
  const record = caseRecord('app-4', 'UNDER_REVIEW');
  record.review.confirmedInputs = [{ field: 'academics.pgPercent', value: 78,
    sourceDocumentId: 'doc-app-4', sourceDocumentVersion: 1 }];
  const { service } = serviceWith([record]);
  await rejectsCode(service.decide({ actor, applicationId: 'app-4', expectedRevision: 1,
    decision: 'APPROVED', reason: 'Approve.' }), 'APPROVAL_BLOCKED');
});

test('queue rejects filter values that are not a known scheme code or application status', async () => {
  const { service } = serviceWith([caseRecord('app-q')]);
  await rejectsCode(service.queue({ actor, status: 'NOT_A_STATUS' }), 'INVALID_INPUT');
  await rejectsCode(service.queue({ actor, schemeCode: 'NOT_A_SCHEME' }), 'INVALID_INPUT');
  await rejectsCode(service.queue({ actor, status: ['SUBMITTED', 'APPROVED'] }), 'INVALID_INPUT');
  // Valid or absent filters still work.
  assert.equal((await service.queue({ actor, status: 'SUBMITTED', schemeCode: 'NFST' })).length, 1);
  assert.equal((await service.queue({ actor })).length, 1);
});
