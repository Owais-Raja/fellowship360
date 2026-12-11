import { describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { createAuditWriter } from '../src/modules/audit/audit.js';
import { createFixtureRepository } from '../src/modules/schemes/index.js';
import { createMemoryApplicationsRepository, createMemoryStorage } from '../src/modules/applications/index.js';
import { createMemoryOcrRepository } from '../src/modules/ocr/index.js';
import { createGroqProvider, createMemoryAnalysisRepository } from '../src/modules/ai/index.js';
import { createMemoryReviewRepository } from '../src/modules/review/index.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const env = {
  nodeEnv: 'test',
  jwtSecret: 'synthetic-integration-secret-at-least-32-characters',
  jwtExpiresIn: '1h',
  ocrEnabled: true,
  aiEnabled: true,
  aiProvider: 'groq',
  aiModel: 'synthetic-model',
  aiTimeoutMs: 5000,
  aiMaxModelCalls: 3
};

const usersById = {
  'applicant-1': {
    _id: 'applicant-1', name: 'Synthetic Applicant', email: 'applicant.one@example.test', phone: '9876543210', role: 'APPLICANT', status: 'ACTIVE',
    profile: {
      personal: { dateOfBirth: '1998-01-20', gender: 'FEMALE', guardianName: 'Synthetic Guardian' },
      community: { category: 'ST', tribe: 'Synthetic Tribe', familyIncome: 120000 },
      address: { state: 'Odisha', district: 'Koraput', village: 'Synthetic Village', pin: '764001', line: 'Ward 3' },
      education: { qualification: 'PG', institution: 'Synthetic University', percentage: 78 }
    }
  },
  'officer-1': { _id: 'officer-1', role: 'OFFICER', status: 'ACTIVE' }
};

function sign(sub) {
  return jwt.sign({}, env.jwtSecret, { subject: sub });
}

describe('full integrated API router (M1–M6)', () => {
  it('runs applicant submission, dashboards, OCR, AI, officer review, correction loop, approval, and merit preview through createApp', async () => {
    const auditEvents = [];
    const appendAudit = createAuditWriter({ insert: async (event) => { auditEvents.push(event); } });

    const aiProvider = createGroqProvider({
      apiKey: 'test-key',
      model: 'synthetic-model',
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        const sent = JSON.parse(body.messages[1].content);
        const marksheetEvidence = sent.evidence.find((e) => e.kind === 'OCR_FIELD' || e.kind === 'OCR_STATUS');
        const declaredEvidence = sent.evidence.find((e) => e.field === 'academics.pgPercent');
        const ids = [declaredEvidence?.id, marksheetEvidence?.id].filter(Boolean);
        const docId = sent.allowedTargets.documentIds[0];
        const message = body.tools?.length && body.messages.length === 2
          ? {
            role: 'assistant',
            content: null,
            tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'readEvidence', arguments: JSON.stringify({ evidenceIds: ids }) } }]
          }
          : {
            role: 'assistant',
            content: JSON.stringify({
              summary: 'Declared value requires officer verification against the uploaded marksheet.',
              findings: [
                {
                  code: 'REVIEW_PRIORITY',
                  priority: 'REVIEW',
                  message: 'Check marksheet percentage against declared value.',
                  target: { field: 'academics.pgPercent', documentId: docId },
                  evidenceIds: ids
                }
              ],
              correctionDrafts: docId ? [
                {
                  target: { field: 'academics.pgPercent', documentId: docId },
                  message: 'Please upload a clearer marksheet for verification.',
                  evidenceIds: ids
                }
              ] : [],
              limitations: ['AI output is advisory; officers verify every document manually.']
            })
          };
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } })
        };
      }
    });

    const app = createApp({
      env,
      getDbStatus: () => ({ configured: true, connected: true }),
      users: { findById: async (id) => usersById[id] ?? null },
      schemesRepository: createFixtureRepository(),
      applicationsRepository: createMemoryApplicationsRepository(),
      storage: createMemoryStorage(),
      ocrRepository: createMemoryOcrRepository(),
      ocrRecognizer: { async recognize() { return { text: 'Percentage: 74.00%', confidence: 94 }; } },
      analysisRepository: createMemoryAnalysisRepository(),
      aiProvider,
      reviewRepository: createMemoryReviewRepository(),
      appendAudit
    });

    const asApplicant = (req) => req.set('Authorization', `Bearer ${sign('applicant-1')}`);
    const asOfficer = (req) => req.set('Authorization', `Bearer ${sign('officer-1')}`);

    // Role boundaries across mounted routers
    await asApplicant(request(app).get('/api/v1/officer/applications')).expect(403);
    await asApplicant(request(app).get('/api/v1/dashboard/officer')).expect(403);
    await asOfficer(request(app).get('/api/v1/applications/my')).expect(403);
    await asOfficer(request(app).get('/api/v1/dashboard/applicant')).expect(403);

    // Applicant creates, fills, uploads documents, and submits NFST application
    const created = await asApplicant(request(app).post('/api/v1/applications'))
      .send({ schemeCode: 'NFST', cycleId: 'NFST-2026-27' })
      .expect(201);
    const appId = created.body.data.id;

    const patched = await asApplicant(request(app).patch(`/api/v1/applications/${appId}`))
      .send({
        expectedRevision: 1,
        declaredData: {
          profile: { category: 'ST', dateOfBirth: '1998-01-20' },
          academics: { qualificationLevel: 'PG', pgPercent: 74 },
          admission: { programLevel: 'PHD', mode: 'FULL_TIME' }
        }
      })
      .expect(200);
    let revision = patched.body.data.revision;

    const docIds = {};
    for (const type of ['PHOTO', 'DOB_PROOF', 'CATEGORY_CERTIFICATE', 'MARKSHEET', 'ADMISSION_LETTER']) {
      const uploaded = await asApplicant(request(app).post(`/api/v1/applications/${appId}/documents`))
        .field('documentType', type)
        .attach('file', PNG, `${type.toLowerCase()}.png`)
        .expect(201);
      docIds[type] = uploaded.body.data.document.id;
      revision = uploaded.body.data.application.revision;
    }

    const submitted = await asApplicant(request(app).post(`/api/v1/applications/${appId}/submit`))
      .send({ expectedRevision: revision })
      .expect(200);
    revision = submitted.body.data.revision;

    // Dashboards reflect live records
    const applicantDash = await asApplicant(request(app).get('/api/v1/dashboard/applicant')).expect(200);
    expect(applicantDash.body.data.totals.applications).toBe(1);
    const officerDash = await asOfficer(request(app).get('/api/v1/dashboard/officer')).expect(200);
    expect(officerDash.body.data.byStatus.SUBMITTED).toBe(1);

    // Officer starts review, runs OCR, runs AI, requests correction with AI provenance
    const started = await asOfficer(request(app).post(`/api/v1/officer/applications/${appId}/start-review`))
      .send({ expectedRevision: revision })
      .expect(200);
    revision = started.body.data.application.revision;

    await asOfficer(request(app).post(`/api/v1/documents/${docIds.MARKSHEET}/extract`))
      .send({ documentVersion: 1 })
      .expect(202);
    await app.locals.modules.ocr.service.idle();

    const aiRes = await asOfficer(request(app).post(`/api/v1/officer/applications/${appId}/ai-analysis`))
      .send({ expectedRevision: revision })
      .expect(200);
    expect(aiRes.body.data.audience).toBe('OFFICER');

    const defRes = await asOfficer(request(app).post(`/api/v1/officer/applications/${appId}/deficiencies`))
      .send({
        expectedRevision: revision,
        items: [{
          target: { field: 'academics.pgPercent', documentId: docIds.MARKSHEET, documentVersion: 1 },
          reason: 'Verify clearer marksheet scan.',
          aiProvenance: {
            analysisId: aiRes.body.data.analysisId,
            sourceFingerprint: aiRes.body.data.sourceFingerprint
          }
        }]
      })
      .expect(201);
    revision = defRes.body.data.application.revision;
    const deficiencyId = defRes.body.data.deficiencies[0].id;

    // Applicant uploads replacement and resubmits
    const replaced = await asApplicant(request(app).post(`/api/v1/applications/${appId}/documents`))
      .field('documentType', 'MARKSHEET')
      .field('targetDeficiencyId', deficiencyId)
      .attach('file', PNG, 'marksheet-v2.png')
      .expect(201);
    const resubmitted = await asApplicant(request(app).post(`/api/v1/applications/${appId}/resubmit`))
      .send({ expectedRevision: replaced.body.data.application.revision })
      .expect(200);

    // Officer re-starts review, verifies all current documents, resolves deficiency, confirms inputs, approves, and runs merit preview
    let reviewCase = (await asOfficer(request(app).post(`/api/v1/officer/applications/${appId}/start-review`))
      .send({ expectedRevision: resubmitted.body.data.revision })
      .expect(200)).body.data;

    for (const type of ['PHOTO', 'DOB_PROOF', 'CATEGORY_CERTIFICATE', 'MARKSHEET', 'ADMISSION_LETTER']) {
      const currentDoc = reviewCase.documents.find((d) => d.id === docIds[type] && d.isCurrent);
      reviewCase = (await asOfficer(request(app).post(`/api/v1/officer/documents/${currentDoc.id}/verification`))
        .send({
          documentVersion: currentDoc.version,
          status: 'VERIFIED_BY_OFFICER',
          method: 'MANUAL_DOCUMENT_INSPECTION',
          reason: 'Verified synthetic document.'
        })
        .expect(200)).body.data;
    }

    reviewCase = (await asOfficer(request(app).post(`/api/v1/officer/deficiencies/${deficiencyId}/resolve`))
      .send({ expectedRevision: reviewCase.application.revision, resolutionNote: 'Marksheet v2 verified.' })
      .expect(200)).body.data;

    const marksheetV2 = reviewCase.documents.find((d) => d.id === docIds.MARKSHEET && d.isCurrent);
    const catDoc = reviewCase.documents.find((d) => d.id === docIds.CATEGORY_CERTIFICATE && d.isCurrent);
    const admDoc = reviewCase.documents.find((d) => d.id === docIds.ADMISSION_LETTER && d.isCurrent);

    reviewCase = (await asOfficer(request(app).put(`/api/v1/officer/applications/${appId}/confirmed-inputs`))
      .send({
        expectedRevision: reviewCase.application.revision,
        confirmedInputs: [
          { field: 'profile.category', value: 'ST', sourceDocumentId: catDoc.id, sourceDocumentVersion: catDoc.version },
          { field: 'academics.qualificationLevel', value: 'PG', sourceDocumentId: marksheetV2.id, sourceDocumentVersion: marksheetV2.version },
          { field: 'academics.pgPercent', value: 74, sourceDocumentId: marksheetV2.id, sourceDocumentVersion: marksheetV2.version },
          { field: 'admission.programLevel', value: 'PHD', sourceDocumentId: admDoc.id, sourceDocumentVersion: admDoc.version },
          { field: 'admission.mode', value: 'FULL_TIME', sourceDocumentId: admDoc.id, sourceDocumentVersion: admDoc.version }
        ]
      })
      .expect(200)).body.data;

    const approved = await asOfficer(request(app).post(`/api/v1/officer/applications/${appId}/decision`))
      .send({
        expectedRevision: reviewCase.application.revision,
        decision: 'APPROVED',
        reason: 'All NFST rules and documents verified.'
      })
      .expect(200);
    expect(approved.body.data.application.status).toBe('APPROVED');

    const merit = await asOfficer(request(app).post('/api/v1/officer/cycles/NFST-2026-27/merit-preview'))
      .send({})
      .expect(200);
    expect(merit.body.data.ranked).toHaveLength(1);
    expect(merit.body.data.ranked[0]).toMatchObject({ applicationId: appId, rank: 1 });
    expect(auditEvents.length).toBeGreaterThan(0);
  });
});
