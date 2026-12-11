import assert from 'node:assert/strict';
import test from 'node:test';
import { createApplicationsModule, createMemoryApplicationsRepository, createMemoryStorage } from '../applications/index.js';
import { createAuditWriter } from '../audit/audit.js';
import { createFixtureRepository, createSchemesService } from '../schemes/index.js';
import { createMemoryReviewRepository, createReviewModule, ReviewError } from './index.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const applicant = { id: 'applicant-1', role: 'APPLICANT' };
const officer = { id: 'officer-1', role: 'OFFICER' };
const now = () => new Date('2026-12-07T10:00:00.000Z');

async function buildWorld({ applicantNames } = {}) {
  const auditEvents = [];
  const appendAudit = createAuditWriter({ insert: async (event) => { auditEvents.push(event); }, now });
  const schemes = createSchemesService({ repository: createFixtureRepository(), now });
  const repository = createMemoryApplicationsRepository();
  const storage = createMemoryStorage();
  let reviewModule;
  const applications = createApplicationsModule({
    env: { uploadDir: 'unused', maxUploadBytes: 64 * 1024 },
    schemes,
    repository,
    storage,
    appendAudit,
    now,
    loadReviewNotes: (id) => reviewModule?.loadReviewNotes(id) ?? []
  });
  const analyses = new Map();
  const ai = {
    async getAnalysis(id) {
      return analyses.get(id) ?? null;
    }
  };
  const extractions = new Map();
  const ocr = {
    async latestForDocuments(docs) {
      return docs.map((doc) => extractions.get(`${doc.id}:${doc.version}`)).filter(Boolean);
    }
  };
  const reviewRepo = createMemoryReviewRepository();
  reviewModule = createReviewModule({
    applications,
    schemes,
    ai,
    ocr,
    repository: reviewRepo,
    appendAudit,
    clock: now,
    ...(applicantNames ? { applicantNames } : {})
  });

  const draft = await applications.service.createApplication(
    { user: applicant, requestId: 'req-1' },
    { schemeCode: 'NFST', cycleId: 'NFST-2026-27' }
  );
  await applications.service.updateApplication(
    { user: applicant, requestId: 'req-2' },
    draft.id,
    {
      expectedRevision: 1,
      declaredData: {
        profile: { category: 'ST', dateOfBirth: '1998-01-20' },
        academics: { qualificationLevel: 'PG', pgPercent: 74 },
        admission: { programLevel: 'PHD', mode: 'FULL_TIME' }
      }
    }
  );
  let revision = 2;
  const docs = {};
  for (const type of ['PHOTO', 'DOB_PROOF', 'CATEGORY_CERTIFICATE', 'MARKSHEET', 'ADMISSION_LETTER']) {
    const uploaded = await applications.service.uploadDocument(
      { user: applicant, requestId: 'req-upload' },
      draft.id,
      { documentType: type },
      { buffer: PNG, size: PNG.length }
    );
    docs[type] = uploaded.document.id;
    revision = uploaded.application.revision;
  }
  const submitted = await applications.service.submitApplication(
    { user: applicant, requestId: 'req-submit' },
    draft.id,
    { expectedRevision: revision }
  );

  return { applications, reviewModule, auditEvents, analyses, extractions, applicationId: submitted.id, revision: submitted.revision, docs };
}

test('production M5 adapter completes full scrutiny, correction, confirmation, approval, and merit flow against real M2/M3', async () => {
  const { applications, reviewModule, auditEvents, analyses, extractions, applicationId, revision, docs } = await buildWorld();
  const { service } = reviewModule;

  // Drafts are hidden; submitted application appears in queue.
  const queue = await service.queue({ actor: officer, schemeCode: 'NFST' });
  assert.equal(queue.length, 1);
  assert.equal(queue[0].id, applicationId);

  // Start review
  const started = await service.start({ actor: officer, applicationId, expectedRevision: revision });
  assert.equal(started.application.status, 'UNDER_REVIEW');

  // Request AI-assisted deficiency (without expectedAction, verifying OpenAPI/M3 alignment)
  analyses.set('analysis-1', {
    analysisId: 'analysis-1',
    applicationId,
    audience: 'OFFICER',
    sourceFingerprint: 'fp-1',
    current: true
  });
  const requested = await service.requestDeficiencies({
    actor: officer,
    applicationId,
    expectedRevision: started.application.revision,
    items: [{
      target: { field: 'academics.pgPercent', documentId: docs.MARKSHEET, documentVersion: 1 },
      reason: 'Verify marksheet scan.',
      aiProvenance: { analysisId: 'analysis-1', sourceFingerprint: 'fp-1' }
    }]
  });
  assert.equal(requested.application.status, 'NEEDS_CORRECTION');
  const deficiencyId = requested.deficiencies[0].id;

  // Applicant uploads replacement marksheet and resubmits
  const replaced = await applications.service.uploadDocument(
    { user: applicant, requestId: 'req-replace' },
    applicationId,
    { documentType: 'MARKSHEET', targetDeficiencyId: deficiencyId },
    { buffer: PNG, size: PNG.length }
  );
  const resubmitted = await applications.service.resubmitApplication(
    { user: applicant, requestId: 'req-resubmit' },
    applicationId,
    { expectedRevision: replaced.application.revision }
  );

  // Re-start review
  let current = await service.start({ actor: officer, applicationId, expectedRevision: resubmitted.revision });

  // Attach M4 array-format OCR extraction for marksheet v2 (reading 74%)
  extractions.set(`${docs.MARKSHEET}:2`, {
    extractionId: 'ext-1',
    documentId: docs.MARKSHEET,
    documentVersion: 2,
    extractionVersion: 1,
    status: 'COMPLETED',
    source: 'LIVE_OCR',
    engine: { name: 'tesseract.js', version: '5.1.1', lang: 'eng' },
    requestedAt: now().toISOString(),
    completedAt: now().toISOString(),
    durationMs: 120,
    meanConfidence: 95,
    rawText: '74%',
    candidates: [{ field: 'percentage', status: 'FOUND', value: 74, confidence: 95, sourceText: '74%' }],
    error: null
  });

  // Verify every current document
  for (const type of ['PHOTO', 'DOB_PROOF', 'CATEGORY_CERTIFICATE', 'MARKSHEET', 'ADMISSION_LETTER']) {
    const doc = current.documents.find((item) => item.id === docs[type] && item.isCurrent);
    current = await service.verify({
      actor: officer,
      documentId: doc.id,
      documentVersion: doc.version,
      status: 'VERIFIED_BY_OFFICER',
      method: 'MANUAL_DOCUMENT_INSPECTION',
      reason: 'Verified against uploaded document.'
    });
  }

  // Resolve responded deficiency
  current = await service.resolve({
    actor: officer,
    deficiencyId,
    expectedRevision: current.application.revision,
    resolutionNote: 'Replacement marksheet v2 verified at 74%.'
  });

  // Confirm inputs: differing from OCR 74% without override reason is rejected
  await assert.rejects(
    service.confirm({
      actor: officer,
      applicationId,
      expectedRevision: current.application.revision,
      confirmedInputs: [{
        field: 'academics.pgPercent',
        value: 76,
        sourceDocumentId: docs.MARKSHEET,
        sourceDocumentVersion: 2
      }]
    }),
    (error) => error instanceof ReviewError && error.code === 'INVALID_INPUT'
  );

  // Confirm inputs matching OCR 74%
  const catDoc = current.documents.find((item) => item.id === docs.CATEGORY_CERTIFICATE && item.isCurrent);
  const admDoc = current.documents.find((item) => item.id === docs.ADMISSION_LETTER && item.isCurrent);
  const confirmed = await service.confirm({
    actor: officer,
    applicationId,
    expectedRevision: current.application.revision,
    confirmedInputs: [
      { field: 'profile.category', value: 'ST', sourceDocumentId: catDoc.id, sourceDocumentVersion: catDoc.version },
      { field: 'academics.qualificationLevel', value: 'PG', sourceDocumentId: docs.MARKSHEET, sourceDocumentVersion: 2 },
      { field: 'academics.pgPercent', value: 74, sourceDocumentId: docs.MARKSHEET, sourceDocumentVersion: 2 },
      { field: 'admission.programLevel', value: 'PHD', sourceDocumentId: admDoc.id, sourceDocumentVersion: admDoc.version },
      { field: 'admission.mode', value: 'FULL_TIME', sourceDocumentId: admDoc.id, sourceDocumentVersion: admDoc.version }
    ]
  });
  assert.equal(confirmed.review.eligibility, 'PASS');
  assert.equal(confirmed.application.revision, current.application.revision + 1);

  // Approve scrutiny
  const approved = await service.decide({
    actor: officer,
    applicationId,
    expectedRevision: confirmed.application.revision,
    decision: 'APPROVED',
    reason: 'All NFST criteria and documents verified.'
  });
  assert.equal(approved.application.status, 'APPROVED');

  // Merit preview returns ranked result
  const merit = await service.merit({ actor: officer, cycleId: 'NFST-2026-27' });
  assert.equal(merit.ranked.length, 1);
  assert.equal(merit.ranked[0].applicationId, applicationId);
  assert.equal(merit.ranked[0].rank, 1);

  // Audit events recorded for every officer action
  const actions = auditEvents.map((event) => event.action);
  assert.ok(actions.includes('REVIEW_STARTED'));
  assert.ok(actions.includes('CORRECTION_REQUESTED'));
  assert.ok(actions.includes('DOCUMENT_VERIFIED'));
  assert.ok(actions.includes('CORRECTION_RESOLVED'));
  assert.ok(actions.includes('INPUTS_CONFIRMED'));
  assert.ok(actions.includes('SCRUTINY_APPROVED'));
});

test('competing confirmed-input saves cannot reuse one application revision', async () => {
  const { reviewModule, applicationId, revision, docs, auditEvents } = await buildWorld();
  const { service } = reviewModule;
  await service.start({ actor: officer, applicationId, expectedRevision: revision });
  const verified = await service.verify({
    actor: officer, documentId: docs.MARKSHEET, documentVersion: 1,
    status: 'VERIFIED_BY_OFFICER', method: 'MANUAL_DOCUMENT_INSPECTION', reason: 'Checked.'
  });
  const request = {
    actor: officer, applicationId, expectedRevision: verified.application.revision,
    confirmedInputs: [{ field: 'academics.pgPercent', value: 74,
      sourceDocumentId: docs.MARKSHEET, sourceDocumentVersion: 1 }]
  };
  const results = await Promise.allSettled([service.confirm(request), service.confirm(request)]);
  const saved = results.filter((result) => result.status === 'fulfilled');
  const rejected = results.filter((result) => result.status === 'rejected');
  assert.equal(saved.length, 1);
  assert.equal(saved[0].value.application.revision, verified.application.revision + 1);
  assert.equal(rejected.length, 1);
  assert.ok(['STALE_REVISION', 'CONFLICT'].includes(rejected[0].reason.code));
  assert.equal(auditEvents.filter((event) => event.action === 'INPUTS_CONFIRMED').length, 1);
  await assert.rejects(
    service.decide({ actor: officer, applicationId, expectedRevision: verified.application.revision,
      decision: 'APPROVED', reason: 'Stale approval attempt.' }),
    (error) => error instanceof ReviewError && error.code === 'STALE_REVISION'
  );
});

test('merit preview for an unknown cycle is a 404 NOT_FOUND, not an unhandled error', async () => {
  const { reviewModule } = await buildWorld();
  await assert.rejects(
    reviewModule.service.merit({ actor: officer, cycleId: 'NO-SUCH-CYCLE-2099' }),
    (error) => error instanceof ReviewError && error.status === 404 && error.code === 'NOT_FOUND'
  );
});

test('the queue and the case carry what the officer screens need: name, progress, requirements, history', async () => {
  const asked = [];
  const { reviewModule, applicationId, revision, docs } = await buildWorld({
    applicantNames: async (ids) => { asked.push(...ids); return new Map([['applicant-1', 'Asha Test']]); }
  });
  const { service } = reviewModule;
  const [item] = await service.queue({ actor: officer });
  assert.equal(item.applicantName, 'Asha Test');
  assert.deepEqual(asked, ['applicant-1']);
  assert.equal(item.documentsTotal, 5);
  assert.equal(item.documentsVerified, 0);
  assert.equal(item.respondedDeficiencies, 0);
  assert.equal('ownerId' in item, false, 'the owner id stays server-side');

  const started = await service.start({ actor: officer, applicationId, expectedRevision: revision });
  await service.verify({ actor: officer, documentId: docs.MARKSHEET, documentVersion: 1, status: 'VERIFIED_BY_OFFICER' });
  const [after] = await service.queue({ actor: officer });
  assert.equal(after.documentsVerified, 1);

  const snapshot = await service.review({ actor: officer, applicationId });
  assert.equal(snapshot.applicantName, 'Asha Test');
  assert.ok(snapshot.submittedAt && !Number.isNaN(new Date(snapshot.submittedAt).getTime()), 'submission time is present');
  assert.ok(snapshot.documentRequirements.some((entry) => entry.type === 'MARKSHEET' && entry.required === true));
  assert.deepEqual(snapshot.timeline.map((entry) => entry.to), ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW']);
  assert.equal(snapshot.documents.find((doc) => doc.id === docs.MARKSHEET).mediaType, 'image/png');
  assert.equal(JSON.stringify(snapshot).includes('applicant-1'), false, 'no owner id in the officer snapshot');
  assert.equal(started.application.status, 'UNDER_REVIEW');
});

test('without a name lookup the applicant name is simply absent', async () => {
  const { reviewModule } = await buildWorld();
  const [item] = await reviewModule.service.queue({ actor: officer });
  assert.equal(item.applicantName, null);
});

test('an officer’s rejection reason reaches the applicant’s own view, and nothing else of the review does', async () => {
  const { applications, reviewModule, applicationId, revision } = await buildWorld();
  const { service } = reviewModule;
  const started = await service.start({ actor: officer, applicationId, expectedRevision: revision });
  await service.decide({ actor: officer, applicationId, expectedRevision: started.application.revision, decision: 'REJECTED', reason: 'Not a Scheduled Tribe certificate.' });
  const view = await applications.service.getApplication({ user: applicant }, applicationId);
  assert.equal(view.status, 'REJECTED');
  assert.equal(view.timeline.at(-1).reason, 'Not a Scheduled Tribe certificate.');
  assert.equal(JSON.stringify(view).includes('officer-1'), false, 'no officer identity in the applicant view');
});
