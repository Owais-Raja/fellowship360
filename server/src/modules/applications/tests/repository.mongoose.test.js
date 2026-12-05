// Runs the repository contract against a real throwaway MongoDB replica set
// (mongodb-memory-server), so conditional writes, unique indexes and
// transaction rollback are checked for real. Never touches MONGODB_URI.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { defineApplicationModels } from '../applications.models.js';
import { createMongooseApplicationsRepository } from '../applications.repository.mongoose.js';
import { defineRepositoryContract, sampleApplication } from './repositoryContract.js';
import { as, completeNfstDraft, createWorld, FILES } from './helpers.js';

let replSet;
let base;
let counter = 0;

async function freshMongooseRepository() {
  const db = base.useDb(`m3_test_${process.pid}_${(counter += 1)}`, { useCache: false });
  const models = defineApplicationModels(db);
  await Promise.all([models.Application.init(), models.ApplicationDocument.init()]);
  return { repository: createMongooseApplicationsRepository(models, db), models, db };
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  base = await mongoose.createConnection(replSet.getUri()).asPromise();
}, 180_000);

afterAll(async () => {
  await base?.close();
  await replSet?.stop();
});

describe('mongoose applications repository contract', () => {
  defineRepositoryContract(async () => (await freshMongooseRepository()).repository);

  it('rejects unknown fields and invalid statuses at the schema level', async () => {
    const { models } = await freshMongooseRepository();
    const stored = { ...sampleApplication() };
    delete stored.id;
    await models.Application.create({ ...stored, _id: 'app-valid' });
    await expect(models.Application.create({ ...stored, _id: 'app-x', ownerId: 'user-x', secret: 'x' })).rejects.toThrow();
    await expect(models.Application.create({ ...stored, _id: 'app-y', ownerId: 'user-y', status: 'SELECTED' })).rejects.toThrow();
    expect(await models.Application.countDocuments()).toBe(1);
  });
});

describe('applicant journey on MongoDB with real transactions', () => {
  async function mongoWorld() {
    const { repository, db } = await freshMongooseRepository();
    const Audit = db.model('TestAuditEvent', new mongoose.Schema({}, { strict: false, collection: 'auditEvents' }));
    await Audit.createCollection();
    const control = { fail: false };
    const world = createWorld({
      repository,
      insertAudit: async (event, options) => {
        await Audit.create([event], options);
        if (control.fail) throw new Error('synthetic audit outage');
      }
    });
    return { ...world, Audit, control, client: as(world.app, 'a') };
  }

  it('creates, saves, uploads, submits once and writes one audit event per change', async () => {
    const { client, Audit } = await mongoWorld();
    const { id, revision } = await completeNfstDraft(client);
    await client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27' }).expect(409);
    const submitted = (await client.post(`/applications/${id}/submit`, { expectedRevision: revision }).expect(200)).body.data;
    expect(submitted).toMatchObject({ status: 'SUBMITTED', evaluation: { outcome: 'PASS' } });
    await client.post(`/applications/${id}/submit`, { expectedRevision: revision }).expect(409);
    expect(await Audit.countDocuments({ action: 'APPLICATION_SUBMITTED' })).toBe(1);
    expect(await Audit.countDocuments({ action: 'DOCUMENT_UPLOADED' })).toBe(5);
  }, 60_000);

  it('rolls back the change and its audit event together when the audit write fails', async () => {
    const { client, Audit, control, storage } = await mongoWorld();
    const id = (await client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27' }).expect(201)).body.data.id;
    control.fail = true;
    await client.patch(`/applications/${id}`, { expectedRevision: 1, declaredData: { profile: { category: 'ST' } } }).expect(500);
    await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.png() }).expect(500);
    control.fail = false;
    const detail = (await client.get(`/applications/${id}`).expect(200)).body.data;
    expect(detail).toMatchObject({ revision: 1, declaredData: { profile: {} }, documents: [] });
    expect(await Audit.countDocuments()).toBe(1);
    expect(storage.files.size).toBe(0);
  }, 60_000);
});
