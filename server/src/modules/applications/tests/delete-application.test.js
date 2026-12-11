// An applicant may delete an application. Before an officer opens it, it is deleted at once. Once an officer has
// started on it, only a request is recorded and the officer decides. An approved or rejected one is never deleted.

import { describe, expect, it } from 'vitest';
import { as, completeNfstDraft, createWorld, USERS } from './helpers.js';

const officer = USERS.officer;
const del = (client, id, revision) => client.delete(`/applications/${id}?expectedRevision=${revision}`);

async function submitted(world) {
  const client = as(world.app, 'a');
  const draft = await completeNfstDraft(client);
  const sent = (await client.post(`/applications/${draft.id}/submit`, { expectedRevision: draft.revision }).expect(200)).body.data;
  return { client, id: draft.id, revision: sent.revision };
}

const startReview = (world, id, revision) => world.applications.reviewPorts.transitionApplication({
  applicationId: id, expectedRevision: revision, to: 'UNDER_REVIEW', actor: officer
});

describe('deleting before an officer has started', () => {
  it('deletes a draft at once, with its documents and files', async () => {
    const world = createWorld();
    const client = as(world.app, 'a');
    const draft = await completeNfstDraft(client);
    expect(world.storage.files.size).toBe(5);
    const res = await del(client, draft.id, draft.revision).expect(200);
    expect(res.body.data).toEqual({ outcome: 'DELETED', application: null });
    await client.get(`/applications/${draft.id}`).expect(404);
    expect(await world.applications.repository.listDocuments(draft.id)).toEqual([]);
    expect(world.storage.files.size).toBe(0);
    expect(world.auditEvents.at(-1)).toMatchObject({ action: 'APPLICATION_DELETED', entityId: draft.id, reasonCode: 'APPLICANT_EDIT' });
    // The applicant can start again for the same scheme and cycle.
    await client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27' }).expect(201);
  });

  it('deletes a submitted application nobody has opened, without asking an officer', async () => {
    const world = createWorld();
    const { client, id, revision } = await submitted(world);
    const res = await del(client, id, revision).expect(200);
    expect(res.body.data.outcome).toBe('DELETED');
    expect(await world.applications.reviewPorts.getCase(id)).toBeNull();
    expect(await world.applications.reviewPorts.listCases()).toEqual([]);
  });

  it('removes the review, OCR and AI records through the purge hook', async () => {
    const purged = [];
    const world = createWorld({ purgeRelated: async (id) => { purged.push(id); } });
    const { client, id, revision } = await submitted(world);
    await del(client, id, revision).expect(200);
    expect(purged).toEqual([id]);
  });

  it('is refused when the application changed since it was loaded', async () => {
    const world = createWorld();
    const { client, id, revision } = await submitted(world);
    await startReview(world, id, revision); // an officer opened it first
    await del(client, id, revision).expect(409);
    expect((await client.get(`/applications/${id}`).expect(200)).body.data.status).toBe('UNDER_REVIEW');
  });

  it('needs a revision, and only the owner can delete', async () => {
    const world = createWorld();
    const { client, id, revision } = await submitted(world);
    await client.delete(`/applications/${id}`).expect(400);
    await del(as(world.app, 'b'), id, revision).expect(403);
    await del(as(world.app), id, revision).expect(401);
    await client.get(`/applications/${id}`).expect(200);
  });
});

describe('deleting while an officer is reviewing', () => {
  async function underReview(world) {
    const { client, id, revision } = await submitted(world);
    const started = await startReview(world, id, revision);
    return { client, id, revision: started.application.revision };
  }

  it('records a request instead of deleting, and the officer sees it', async () => {
    const world = createWorld();
    const { client, id, revision } = await underReview(world);
    const res = await del(client, id, revision).expect(200);
    expect(res.body.data.outcome).toBe('REQUESTED');
    expect(res.body.data.application).toMatchObject({ id, status: 'UNDER_REVIEW', deletionRequested: true });
    expect(world.auditEvents.at(-1)).toMatchObject({ action: 'DELETION_REQUESTED', entityId: id });
    const listed = (await world.applications.reviewPorts.listCases())[0];
    expect(listed).toMatchObject({ id, deletionRequestedAt: expect.any(Date) });
    expect((await world.applications.reviewPorts.getCase(id)).application.deletionRequestedAt).toEqual(expect.any(Date));
    expect((await client.get('/applications/my').expect(200)).body.data[0].deletionRequested).toBe(true);
  });

  it('cannot be requested twice', async () => {
    const world = createWorld();
    const { client, id, revision } = await underReview(world);
    const first = (await del(client, id, revision).expect(200)).body.data.application;
    await del(client, id, first.revision).expect(409);
  });

  it('is deleted when the officer agrees', async () => {
    const world = createWorld();
    const { client, id, revision } = await underReview(world);
    const requested = (await del(client, id, revision).expect(200)).body.data.application;
    const answer = await as(world.app, 'officer').post(`/officer/applications/${id}/deletion-request`, { expectedRevision: requested.revision, decision: 'DELETE' }).expect(200);
    expect(answer.body.data).toEqual({ outcome: 'DELETED' });
    await client.get(`/applications/${id}`).expect(404);
    expect(world.storage.files.size).toBe(0);
    expect(world.auditEvents.at(-1)).toMatchObject({ action: 'APPLICATION_DELETED', actorId: 'officer-1', reasonCode: 'OFFICER_REVIEW' });
  });

  it('stays when the officer keeps it, and the request is cleared', async () => {
    const world = createWorld();
    const { client, id, revision } = await underReview(world);
    const requested = (await del(client, id, revision).expect(200)).body.data.application;
    const answer = await as(world.app, 'officer').post(`/officer/applications/${id}/deletion-request`, { expectedRevision: requested.revision, decision: 'KEEP' }).expect(200);
    expect(answer.body.data).toEqual({ outcome: 'KEPT' });
    const after = (await client.get(`/applications/${id}`).expect(200)).body.data;
    expect(after).toMatchObject({ status: 'UNDER_REVIEW', deletionRequested: false });
    expect(world.auditEvents.at(-1)).toMatchObject({ action: 'DELETION_KEPT' });
  });

  it('can only be answered by an officer, and only when a request exists', async () => {
    const world = createWorld();
    const { client, id, revision } = await underReview(world);
    await as(world.app, 'officer').post(`/officer/applications/${id}/deletion-request`, { expectedRevision: revision, decision: 'DELETE' }).expect(409);
    const requested = (await del(client, id, revision).expect(200)).body.data.application;
    await as(world.app, 'a').post(`/officer/applications/${id}/deletion-request`, { expectedRevision: requested.revision, decision: 'DELETE' }).expect(403);
    await as(world.app, 'officer').post(`/officer/applications/${id}/deletion-request`, { expectedRevision: requested.revision, decision: 'MAYBE' }).expect(400);
    await as(world.app, 'officer').post(`/officer/applications/${id}/deletion-request`, { expectedRevision: requested.revision + 5, decision: 'DELETE' }).expect(409);
  });

  it('asks the officer in a correction round too', async () => {
    const world = createWorld();
    const { client, id, revision } = await underReview(world);
    const asked = await world.applications.reviewPorts.transitionApplication({
      applicationId: id, expectedRevision: revision, to: 'NEEDS_CORRECTION', actor: officer,
      deficiencies: [{ target: { field: 'profile.category' }, reason: 'Check the category' }]
    });
    const res = await del(client, id, asked.application.revision).expect(200);
    expect(res.body.data).toMatchObject({ outcome: 'REQUESTED', application: { status: 'NEEDS_CORRECTION', deletionRequested: true } });
  });
});

describe('deleting a decided application', () => {
  it('refuses an approved application', async () => {
    const world = createWorld();
    const { client, id, revision } = await submitted(world);
    const started = await startReview(world, id, revision);
    const approved = await world.applications.reviewPorts.transitionApplication({
      applicationId: id, expectedRevision: started.application.revision, to: 'APPROVED', actor: officer
    });
    const res = await del(client, id, approved.application.revision).expect(409);
    expect(res.body.error.message).toMatch(/approved application cannot be deleted/i);
    await client.get(`/applications/${id}`).expect(200);
  });

  it('refuses a rejected application', async () => {
    const world = createWorld();
    const { client, id, revision } = await submitted(world);
    const started = await startReview(world, id, revision);
    const rejected = await world.applications.reviewPorts.transitionApplication({
      applicationId: id, expectedRevision: started.application.revision, to: 'REJECTED', actor: officer, reason: 'Not eligible'
    });
    await del(client, id, rejected.application.revision).expect(409);
    await client.get(`/applications/${id}`).expect(200);
  });

  it('an approval wins over a pending deletion request', async () => {
    const world = createWorld();
    const { client, id, revision } = await submitted(world);
    const started = await startReview(world, id, revision);
    const requested = (await del(client, id, started.application.revision).expect(200)).body.data.application;
    await world.applications.reviewPorts.transitionApplication({
      applicationId: id, expectedRevision: requested.revision, to: 'APPROVED', actor: officer
    });
    const after = (await client.get(`/applications/${id}`).expect(200)).body.data;
    expect(after).toMatchObject({ status: 'APPROVED', deletionRequested: false });
  });
});
