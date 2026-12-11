// Applicant B demo story (PROJECT-CONTEXT §17): declared 78, marksheet reads 72,
// officer requests a correction, applicant replaces the marksheet and resubmits,
// officer re-verifies the new version and approves. Officer steps use the M5
// ports exactly as M5's apply() is expected to call them.

import { describe, expect, it } from 'vitest';
import { as, completeNfstDraft, createWorld, FILES, USERS } from './helpers.js';

const officer = { id: USERS.officer.id, role: 'OFFICER' };

async function submittedCase() {
  const world = createWorld();
  const client = as(world.app, 'b');
  const draft = await completeNfstDraft(client);
  const submitted = (await client.post(`/applications/${draft.id}/submit`, { expectedRevision: draft.revision }).expect(200)).body.data;
  return { ...world, client, ...draft, revision: submitted.revision, ports: world.applications.reviewPorts };
}

async function caseNeedingCorrection() {
  const world = await submittedCase();
  const { ports, id, documents } = world;
  let review = await ports.transitionApplication({ applicationId: id, expectedRevision: world.revision, to: 'UNDER_REVIEW', actor: officer });
  review = await ports.transitionApplication({
    applicationId: id, expectedRevision: review.application.revision, to: 'NEEDS_CORRECTION', actor: officer,
    deficiencies: [{
      target: { field: 'academics.pgPercent', documentId: documents.MARKSHEET, documentVersion: 1 },
      reason: 'The declared percentage differs from the marksheet.',
      expectedAction: 'Upload a clear marksheet and confirm the percentage.'
    }]
  });
  return { ...world, review, deficiencyId: review.deficiencies[0].id };
}

describe('correction, replacement and resubmission', () => {
  it('shows the applicant exactly what to fix and limits edits to it', async () => {
    const { client, id, deficiencyId } = await caseNeedingCorrection();
    const detail = (await client.get(`/applications/${id}`).expect(200)).body.data;
    expect(detail.status).toBe('NEEDS_CORRECTION');
    expect(detail.openDeficiencies).toBe(1);
    expect(detail.editableFields).toEqual(['academics.pgPercent']);
    expect(detail.deficiencies).toEqual([expect.objectContaining({
      id: deficiencyId, status: 'OPEN', reason: 'The declared percentage differs from the marksheet.',
      expectedAction: 'Upload a clear marksheet and confirm the percentage.', response: null
    })]);
    expect(detail.deficiencies[0]).not.toHaveProperty('createdBy');
    expect(detail.timeline.map((entry) => entry.to)).toEqual(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'NEEDS_CORRECTION']);

    const outside = await client.patch(`/applications/${id}`, { expectedRevision: detail.revision, declaredData: { profile: { category: 'PVTG' } } }).expect(400);
    expect(outside.body.error.fields['declaredData.profile.category']).toMatch(/not open for correction/);
    const resubmitTooEarly = await client.post(`/applications/${id}/resubmit`, { expectedRevision: detail.revision }).expect(400);
    expect(resubmitTooEarly.body.error.fields[`deficiencies.${deficiencyId}`]).toBeTruthy();
    await client.post(`/applications/${id}/submit`, { expectedRevision: detail.revision }).expect(409);
  });

  it('accepts only uploads that answer an open correction for that document', async () => {
    const { client, id, documents, deficiencyId } = await caseNeedingCorrection();
    await client.upload(`/applications/${id}/documents`, { documentType: 'MARKSHEET', file: FILES.png('marks 78') }).expect(400);
    await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', targetDeficiencyId: deficiencyId, file: FILES.png() }).expect(400);
    await client.upload(`/applications/${id}/documents`, { documentType: 'MARKSHEET', targetDeficiencyId: 'def-unknown', file: FILES.png() }).expect(400);
    const detail = (await client.get(`/applications/${id}`)).body.data;
    expect(detail.documents.find((doc) => doc.id === documents.MARKSHEET).currentVersion).toBe(1);
  });

  it('runs the whole loop: replace, respond, resubmit, re-verify the new version and approve', async () => {
    const { client, id, documents, deficiencyId, ports, auditEvents, applications } = await caseNeedingCorrection();
    let detail;
    const upload = (await client.upload(`/applications/${id}/documents`, {
      documentType: 'MARKSHEET', targetDeficiencyId: deficiencyId, file: FILES.png('marks 78 corrected')
    }).expect(201)).body.data;
    expect(upload.document).toMatchObject({ id: documents.MARKSHEET, currentVersion: 2 });
    expect(upload.document.versions[1]).toMatchObject({ version: 2, verificationStatus: 'PENDING_REVIEW', isCurrent: true });

    detail = (await client.get(`/applications/${id}`)).body.data;
    expect(detail.deficiencies[0]).toMatchObject({ status: 'RESPONDED', response: { documentId: documents.MARKSHEET, documentVersion: 2 } });

    const noted = (await client.patch(`/applications/${id}`, {
      expectedRevision: detail.revision,
      deficiencyResponses: [{ deficiencyId, responseNote: 'Uploaded a clearer marksheet; the percentage is 78.' }]
    }).expect(200)).body.data;
    expect(noted.deficiencies[0]).toMatchObject({ status: 'RESPONDED', response: { note: 'Uploaded a clearer marksheet; the percentage is 78.', documentVersion: 2 } });

    const resubmitted = (await client.post(`/applications/${id}/resubmit`, { expectedRevision: noted.revision }).expect(200)).body.data;
    expect(resubmitted).toMatchObject({ status: 'RESUBMITTED', evaluation: { outcome: 'PASS' } });
    await client.post(`/applications/${id}/resubmit`, { expectedRevision: resubmitted.revision }).expect(409);

    let review = await ports.transitionApplication({ applicationId: id, expectedRevision: resubmitted.revision, to: 'UNDER_REVIEW', actor: officer });
    await expect(ports.recordDocumentVerification({ documentId: documents.MARKSHEET, documentVersion: 1, status: 'VERIFIED_BY_OFFICER',
      expectedRevision: review.application.revision, actor: officer })).rejects.toMatchObject({ statusCode: 409 });
    for (const documentId of Object.values(documents)) {
      const current = review.documents.find((doc) => doc.id === documentId && doc.isCurrent);
      review = await ports.recordDocumentVerification({ documentId, documentVersion: current.version, status: 'VERIFIED_BY_OFFICER',
        expectedRevision: review.application.revision, actor: officer });
    }
    const marksheets = review.documents.filter((doc) => doc.id === documents.MARKSHEET);
    expect(marksheets.map(({ version, isCurrent, verificationStatus }) => [version, isCurrent, verificationStatus]))
      .toEqual([[1, false, 'PENDING_REVIEW'], [2, true, 'VERIFIED_BY_OFFICER']]);

    await expect(ports.transitionApplication({ applicationId: id, expectedRevision: review.application.revision, to: 'APPROVED', actor: officer }))
      .rejects.toMatchObject({ statusCode: 409 });
    review = await ports.resolveDeficiency({ deficiencyId, expectedRevision: review.application.revision, actor: officer });
    expect(review.deficiencies[0]).toMatchObject({ status: 'RESOLVED', resolvedBy: 'officer-1' });
    review = await ports.transitionApplication({ applicationId: id, expectedRevision: review.application.revision, to: 'APPROVED', actor: officer });
    expect(review.application.status).toBe('APPROVED');

    // Final state is read-only.
    detail = (await client.get(`/applications/${id}`)).body.data;
    expect(detail.timeline.map((entry) => entry.to)).toEqual(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'NEEDS_CORRECTION', 'RESUBMITTED', 'UNDER_REVIEW', 'APPROVED']);
    await client.patch(`/applications/${id}`, { expectedRevision: detail.revision, declaredData: { academics: { pgPercent: 90 } } }).expect(409);
    await client.upload(`/applications/${id}/documents`, { documentType: 'MARKSHEET', file: FILES.png() }).expect(409);
    await expect(ports.transitionApplication({ applicationId: id, expectedRevision: detail.revision, to: 'REJECTED', actor: officer }))
      .rejects.toMatchObject({ statusCode: 409 });

    expect(auditEvents.filter((event) => event.action === 'CORRECTION_RESPONDED').map((event) => event.entityType)).toEqual(['DEFICIENCY', 'APPLICATION']);
    expect(auditEvents.filter((event) => event.action === 'APPLICATION_RESUBMITTED')).toHaveLength(1);
    expect(JSON.stringify(auditEvents)).not.toMatch(/marks 78|clearer|pgPercent|percentage|:78\b/i);

    // M4 sees the new current version and nothing inherited from v1.
    const context = await applications.aiPorts.getDocumentContext(documents.MARKSHEET);
    expect(context.document).toMatchObject({ version: 2, mediaType: 'image/png' });
  });

  it('marks a field-only correction RESPONDED when the requested field is changed', async () => {
    const world = await submittedCase();
    const { ports, client, id } = world;
    let review = await ports.transitionApplication({ applicationId: id, expectedRevision: world.revision, to: 'UNDER_REVIEW', actor: officer });
    review = await ports.transitionApplication({ applicationId: id, expectedRevision: review.application.revision, to: 'NEEDS_CORRECTION', actor: officer,
      deficiencies: [{ target: { field: 'academics.pgPercent' }, reason: 'Confirm the percentage.' }] });
    const edited = (await client.patch(`/applications/${id}`, { expectedRevision: review.application.revision, declaredData: { academics: { pgPercent: 72 } } }).expect(200)).body.data;
    expect(edited.deficiencies[0].status).toBe('RESPONDED');
    expect(edited.declaredData.academics.pgPercent).toBe(72);
    await client.post(`/applications/${id}/resubmit`, { expectedRevision: edited.revision }).expect(200);
  });

  it('shows the officer’s reason to the applicant on a rejection, and only on a rejection', async () => {
    const rejected = await submittedCase();
    let review = await rejected.ports.transitionApplication({ applicationId: rejected.id, expectedRevision: rejected.revision, to: 'UNDER_REVIEW', actor: officer });
    review = await rejected.ports.transitionApplication({
      applicationId: rejected.id, expectedRevision: review.application.revision, to: 'REJECTED', actor: officer, reason: 'The category certificate is not from a competent authority.'
    });
    expect(review.application.status).toBe('REJECTED');
    const detail = (await rejected.client.get(`/applications/${rejected.id}`)).body.data;
    expect(detail.timeline.at(-1)).toEqual(expect.objectContaining({ to: 'REJECTED', reason: 'The category certificate is not from a competent authority.' }));
    expect(detail.timeline.slice(0, -1).every((entry) => !('reason' in entry))).toBe(true);

    // An approval note is internal: it never reaches the applicant.
    const approved = await submittedCase();
    let second = await approved.ports.transitionApplication({ applicationId: approved.id, expectedRevision: approved.revision, to: 'UNDER_REVIEW', actor: officer });
    for (const documentId of Object.values(approved.documents)) {
      const current = second.documents.find((doc) => doc.id === documentId && doc.isCurrent);
      second = await approved.ports.recordDocumentVerification({ documentId, documentVersion: current.version, status: 'VERIFIED_BY_OFFICER', expectedRevision: second.application.revision, actor: officer });
    }
    second = await approved.ports.transitionApplication({ applicationId: approved.id, expectedRevision: second.application.revision, to: 'APPROVED', actor: officer, reason: 'Internal note' });
    expect(second.application.status).toBe('APPROVED');
    const view = (await approved.client.get(`/applications/${approved.id}`)).body.data;
    expect(JSON.stringify(view)).not.toContain('Internal note');
    expect(view.timeline.every((entry) => !('reason' in entry))).toBe(true);
  });
});
