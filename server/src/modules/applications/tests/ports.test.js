// Ports for M4 (OCR/AI, read-only) and M5 (review, transition service), using
// exactly the shapes in M4's handoff (docs/m4-ocr-ai-handoff.md §3) and M5's
// review README.

import { describe, expect, it } from 'vitest';
import { as, completeNfstDraft, createWorld, FILES, USERS } from './helpers.js';
import { createMemoryApplicationsRepository } from '../applications.repository.memory.js';

const officer = { id: USERS.officer.id, role: 'OFFICER' };
const applicant = { id: USERS.a.id, role: 'APPLICANT' };

async function draftWorld(options) {
  const world = createWorld(options);
  const client = as(world.app, 'a');
  const draft = await completeNfstDraft(client);
  return { ...world, client, ...draft, ai: world.applications.aiPorts, review: world.applications.reviewPorts };
}

describe('M4 read-only ports', () => {
  it('getDocumentContext returns the current version, media type and owning application', async () => {
    const { ai, id, documents, client } = await draftWorld();
    await client.upload(`/applications/${id}/documents`, { documentType: 'MARKSHEET', file: FILES.jpg('marks v2') }).expect(201);
    const context = await ai.getDocumentContext(documents.MARKSHEET);
    expect(context).toEqual({
      document: { id: documents.MARKSHEET, applicationId: id, type: 'MARKSHEET', version: 2, mediaType: 'image/jpeg' },
      application: { id, ownerId: 'user-a', status: 'DRAFT', schemeCode: 'NFST',
        declared: { profile: { category: 'ST', dateOfBirth: '1998-01-20' }, academics: { qualificationLevel: 'PG', pgPercent: 78 }, admission: { programLevel: 'PHD', mode: 'FULL_TIME' } } }
    });
    expect(await ai.getDocumentContext('unknown-document')).toBeNull();
  });

  it('readDocumentContent returns the exact bytes of the requested version', async () => {
    const { ai, id, documents, client } = await draftWorld();
    await client.upload(`/applications/${id}/documents`, { documentType: 'MARKSHEET', file: FILES.png('marks 78') }).expect(201);
    expect((await ai.readDocumentContent({ documentId: documents.MARKSHEET, version: 1 })).equals(FILES.png('MARKSHEET v1'))).toBe(true);
    expect((await ai.readDocumentContent({ documentId: documents.MARKSHEET, version: 2 })).equals(FILES.png('marks 78'))).toBe(true);
    await expect(ai.readDocumentContent({ documentId: documents.MARKSHEET, version: 3 })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('loadCase returns the agreed shape, current documents only, and review notes from the supplied loader', async () => {
    const { ai, id, revision, documents } = await draftWorld({ loadReviewNotes: async (applicationId) => [{ id: 'note-1', text: `Synthetic note for ${applicationId}` }] });
    const loaded = await ai.loadCase(id);
    expect(loaded.application).toEqual({ id, ownerId: 'user-a', status: 'DRAFT', revision, cycleId: 'NFST-2026-27', schemeCode: 'NFST',
      schemeVersion: 'demo-v1', declared: expect.objectContaining({ academics: { qualificationLevel: 'PG', pgPercent: 78 } }) });
    expect(loaded.documents).toHaveLength(5);
    expect(loaded.documents.find((doc) => doc.id === documents.MARKSHEET)).toEqual({ id: documents.MARKSHEET, type: 'MARKSHEET', version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW' });
    expect(loaded.deficiencies).toEqual([]);
    expect(loaded.reviewNotes).toEqual([{ id: 'note-1', text: `Synthetic note for ${id}` }]);
    expect(await ai.loadCase('unknown-application')).toBeNull();
  });

  it('ports never change state', async () => {
    const { ai, id, documents, client } = await draftWorld();
    const before = (await client.get(`/applications/${id}`)).body.data;
    await ai.getDocumentContext(documents.PHOTO);
    await ai.readDocumentContent({ documentId: documents.PHOTO, version: 1 });
    await ai.loadCase(id);
    expect((await client.get(`/applications/${id}`)).body.data).toEqual(before);
  });
});

describe('M5 review ports and transition service', () => {
  async function submitted() {
    const world = await draftWorld();
    const res = await world.client.post(`/applications/${world.id}/submit`, { expectedRevision: world.revision }).expect(200);
    return { ...world, revision: res.body.data.revision };
  }

  it('lists and loads only submitted cases, resolving IDs from the database', async () => {
    const world = await draftWorld();
    expect(await world.review.listCases()).toEqual([]);
    expect(await world.review.getCase(world.id)).toBeNull();
    await world.client.post(`/applications/${world.id}/submit`, { expectedRevision: world.revision }).expect(200);
    expect(await world.review.listCases({ schemeCode: 'NFST', status: 'SUBMITTED' })).toEqual([expect.objectContaining({ id: world.id, status: 'SUBMITTED' })]);
    expect(await world.review.listCases({ schemeCode: 'NOS' })).toEqual([]);
    const found = await world.review.getCase(world.id);
    expect(found.application).toMatchObject({ id: world.id, status: 'SUBMITTED', cycleId: 'NFST-2026-27', schemeCode: 'NFST', schemeVersion: 'demo-v1' });
    expect(found.documents.every((doc) => doc.isCurrent && doc.version === 1)).toBe(true);
    expect(found.documentRequirements.map((item) => item.type)).toContain('MARKSHEET');
    expect(found.allowedFieldTargets).toContain('academics.pgPercent');
    expect(found.allowedConfirmedInputFields).toEqual(expect.arrayContaining(['profile.category', 'academics.pgPercent']));
    expect((await world.review.getCaseByDocument(world.documents.PHOTO)).application.id).toBe(world.id);
    expect(await world.review.getCaseByDocument('unknown')).toBeNull();
    expect(await world.review.getCaseByDeficiency('unknown')).toBeNull();
  });

  it('allows only officer-driven moves along the shared state machine', async () => {
    const { review, id, revision } = await submitted();
    await expect(review.transitionApplication({ applicationId: id, expectedRevision: revision, to: 'UNDER_REVIEW', actor: applicant })).rejects.toMatchObject({ statusCode: 403 });
    await expect(review.transitionApplication({ applicationId: id, expectedRevision: revision, to: 'SUBMITTED', actor: officer })).rejects.toMatchObject({ statusCode: 409 });
    await expect(review.transitionApplication({ applicationId: id, expectedRevision: revision, to: 'APPROVED', actor: officer })).rejects.toMatchObject({ statusCode: 409 });
    await expect(review.transitionApplication({ applicationId: id, expectedRevision: revision - 1, to: 'UNDER_REVIEW', actor: officer })).rejects.toMatchObject({ statusCode: 409 });
    await expect(review.transitionApplication({ applicationId: 'missing', expectedRevision: 1, to: 'UNDER_REVIEW', actor: officer })).rejects.toMatchObject({ statusCode: 404 });
    const started = await review.transitionApplication({ applicationId: id, expectedRevision: revision, to: 'UNDER_REVIEW', actor: officer });
    expect(started.application).toMatchObject({ status: 'UNDER_REVIEW', revision: revision + 1 });
    expect(started.application.timeline.at(-1)).toMatchObject({ from: 'SUBMITTED', to: 'UNDER_REVIEW', actorRole: 'OFFICER' });
    // Repeating the same command with the old revision cannot apply twice.
    await expect(review.transitionApplication({ applicationId: id, expectedRevision: revision, to: 'UNDER_REVIEW', actor: officer })).rejects.toMatchObject({ statusCode: 409 });
  });

  it('validates correction requests against real fields and the current document version', async () => {
    const { review, id, revision, documents, client } = await submitted();
    const started = await review.transitionApplication({ applicationId: id, expectedRevision: revision, to: 'UNDER_REVIEW', actor: officer });
    const request = (deficiencies) => review.transitionApplication({ applicationId: id, expectedRevision: started.application.revision, to: 'NEEDS_CORRECTION', actor: officer, deficiencies });
    await expect(request([])).rejects.toMatchObject({ statusCode: 400 });
    await expect(request(undefined)).rejects.toMatchObject({ statusCode: 400 });
    const derived = await request([{ target: { field: 'academics.pgPercent' }, reason: 'ok' }, { target: { field: 'derived.ageYears' }, reason: 'x' }]).catch((error) => error);
    expect(derived).toMatchObject({ statusCode: 400, fields: { 'deficiencies.1.target.field': expect.any(String) } });
    await expect(request([{ target: {}, reason: 'x' }])).rejects.toMatchObject({ statusCode: 400 });
    await expect(request([{ target: { field: 'academics.pgPercent', documentVersion: 1 }, reason: 'x' }])).rejects.toMatchObject({ statusCode: 400 });
    await expect(request([{ target: { documentId: 'not-this-application' }, reason: 'x' }])).rejects.toMatchObject({ statusCode: 400 });
    await expect(request([{ target: { documentId: documents.MARKSHEET, documentVersion: 2 }, reason: 'x' }])).rejects.toMatchObject({ statusCode: 409 });
    await expect(review.transitionApplication({ applicationId: id, expectedRevision: started.application.revision, to: 'REJECTED', actor: officer,
      deficiencies: [{ target: { field: 'academics.pgPercent' }, reason: 'x' }] })).rejects.toMatchObject({ statusCode: 400 });
    expect((await client.get(`/applications/${id}`)).body.data).toMatchObject({ status: 'UNDER_REVIEW', revision: started.application.revision, deficiencies: [] });

    const corrected = await request([{ target: { documentId: documents.MARKSHEET }, reason: 'Unreadable scan.' }]);
    expect(corrected.deficiencies).toEqual([expect.objectContaining({ status: 'OPEN', target: { documentId: documents.MARKSHEET, documentVersion: 1 }, sourceDocumentVersion: 1, createdBy: 'officer-1' })]);
    expect((await review.getCaseByDeficiency(corrected.deficiencies[0].id)).application.id).toBe(id);
  });

  it('binds verification to the exact current version and resets it for a replacement', async () => {
    const { review, id, revision, documents, client } = await submitted();
    let current = await review.transitionApplication({ applicationId: id, expectedRevision: revision, to: 'UNDER_REVIEW', actor: officer });
    await expect(review.recordDocumentVerification({ documentId: documents.MARKSHEET, documentVersion: 1, status: 'VERIFIED_BY_OFFICER', expectedRevision: current.application.revision, actor: applicant }))
      .rejects.toMatchObject({ statusCode: 403 });
    await expect(review.recordDocumentVerification({ documentId: documents.MARKSHEET, documentVersion: 1, status: 'PENDING_REVIEW', expectedRevision: current.application.revision, actor: officer }))
      .rejects.toMatchObject({ statusCode: 400 });
    current = await review.recordDocumentVerification({ documentId: documents.MARKSHEET, documentVersion: 1, status: 'VERIFIED_BY_OFFICER', expectedRevision: current.application.revision, actor: officer });
    current = await review.transitionApplication({ applicationId: id, expectedRevision: current.application.revision, to: 'NEEDS_CORRECTION', actor: officer,
      deficiencies: [{ target: { field: 'academics.pgPercent', documentId: documents.MARKSHEET }, reason: 'Percentage differs.' }] });

    await client.upload(`/applications/${id}/documents`, { documentType: 'MARKSHEET', targetDeficiencyId: current.deficiencies[0].id, file: FILES.png('v2') }).expect(201);
    const after = await review.getCase(id);
    expect(after.documents.filter((doc) => doc.id === documents.MARKSHEET).map(({ version, isCurrent, verificationStatus }) => [version, isCurrent, verificationStatus]))
      .toEqual([[1, false, 'VERIFIED_BY_OFFICER'], [2, true, 'PENDING_REVIEW']]);
  });

  it('rolls back the document, the file and the revision when the audit write fails', async () => {
    let failAudit = false;
    const world = createWorld({ insertAudit: async () => { if (failAudit) throw new Error('synthetic audit outage'); } });
    const client = as(world.app, 'a');
    const id = (await client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27' })).body.data.id;
    failAudit = true;
    await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.png() }).expect(500);
    failAudit = false;
    const detail = (await client.get(`/applications/${id}`)).body.data;
    expect(detail).toMatchObject({ revision: 1, documents: [] });
    expect(world.storage.files.size).toBe(0);
  });

  it('keeps the file when the transaction committed but the caller still saw an error', async () => {
    const inner = createMemoryApplicationsRepository();
    const lostAcknowledgement = { ...inner, withTransaction: async (work) => { await inner.withTransaction(work); throw new Error('synthetic lost commit acknowledgement'); } };
    const world = createWorld({ repository: inner });
    const client = as(world.app, 'a');
    const id = (await client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27' })).body.data.id;
    const flaky = createWorld({ repository: lostAcknowledgement });
    await as(flaky.app, 'a').upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.png() }).expect(500);
    const saved = await inner.findDocumentByType(id, 'PHOTO');
    expect(saved.versions).toHaveLength(1);
    expect(flaky.storage.files.has(saved.versions[0].storageKey)).toBe(true);
  });

  it('lists deficiencies as changed in the audit event only when one actually changed', async () => {
    const { review, id, revision, client, auditEvents } = await submitted();
    let current = await review.transitionApplication({ applicationId: id, expectedRevision: revision, to: 'UNDER_REVIEW', actor: officer });
    current = await review.transitionApplication({ applicationId: id, expectedRevision: current.application.revision, to: 'NEEDS_CORRECTION', actor: officer,
      deficiencies: [{ target: { field: 'academics.pgPercent' }, reason: 'Confirm the percentage.' }] });
    const first = (await client.patch(`/applications/${id}`, { expectedRevision: current.application.revision, declaredData: { academics: { pgPercent: 72 } } }).expect(200)).body.data;
    await client.patch(`/applications/${id}`, { expectedRevision: first.revision, declaredData: { academics: { pgPercent: 73 } } }).expect(200);
    expect(auditEvents.filter((event) => event.action === 'CORRECTION_RESPONDED').map((event) => event.changedFields))
      .toEqual([['declaredData', 'deficiencies'], ['declaredData']]);
  });
});
