// M6 D3 — the seed on a real (throwaway) MongoDB replica set. Mongoose's strict
// schemas reject unknown fields, and Member 2's real ports read the seeded data
// back. Never touches MONGODB_URI.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import {
  createApplicationsModule, createMemoryStorage, createMongooseApplicationsRepository, defineApplicationModels
} from '../../applications/index.js';
import { createAuditWriter } from '../../audit/audit.js';
import { createFixtureRepository, createSchemesService } from '../../schemes/index.js';
import { createMongooseReviewRepository, defineReviewModels } from '../../review/index.js';
import { DEMO_SCENARIOS } from '../scenarios.js';
import { loadSyntheticFiles } from '../syntheticFiles.js';
import { seedDemoApplications } from '../seedApplications.js';

const DB = 'tribalscholar_dev_member5';
let replSet;
let base;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  base = await mongoose.createConnection(replSet.getUri()).asPromise();
}, 180_000);

afterAll(async () => {
  await base?.close();
  await replSet?.stop();
});

async function seededWorld() {
  const db = base.useDb(`seed_test_${process.pid}_${Date.now()}`, { useCache: false });
  const models = defineApplicationModels(db);
  await Promise.all([models.Application.init(), models.ApplicationDocument.init()]);
  const repository = createMongooseApplicationsRepository(models, db);
  const storage = createMemoryStorage();
  const schemes = createSchemesService({ repository: createFixtureRepository(), now: () => new Date('2026-12-06T10:00:00.000Z') });
  let manifest = null;
  const users = { officerId: async () => 'officer-1', applicantId: async (email) => `user-${email.split('@')[0]}` };
  const files = await loadSyntheticFiles();
  const reviewModels = defineReviewModels(db);
  await reviewModels.ReviewRecord.init();
  const reviews = createMongooseReviewRepository(reviewModels);
  const run = () => seedDemoApplications({
    databaseName: DB, confirmDb: DB, repository, storage, schemes, users, files, reviews,
    manifest: { read: async () => manifest, write: async (data) => { manifest = data; } },
    now: () => new Date('2026-12-06T10:00:00.000Z')
  });
  const applications = createApplicationsModule({
    env: { uploadDir: 'unused', maxUploadBytes: 64 * 1024 }, schemes, repository, storage,
    appendAudit: createAuditWriter({ insert: async () => {} })
  });
  return { db, models, reviewModels, repository, storage, run, applications };
}

describe('demo seed on MongoDB', () => {
  it('installs all scenarios through the real strict schemas, and a rerun adds nothing', async () => {
    const w = await seededWorld();
    const first = await w.run();
    expect(first.created).toHaveLength(DEMO_SCENARIOS.length);
    expect(await w.models.Application.countDocuments()).toBe(DEMO_SCENARIOS.length);
    const versionCount = (await w.models.ApplicationDocument.find().lean()).reduce((sum, doc) => sum + doc.versions.length, 0);
    expect(w.storage.files.size).toBe(versionCount);

    const second = await w.run();
    expect(second.created).toEqual([]);
    expect(await w.models.Application.countDocuments()).toBe(DEMO_SCENARIOS.length);
    expect(w.storage.files.size).toBe(versionCount);
  });

  it("Member 2's review port lists every submitted case, and not the drafts", async () => {
    const w = await seededWorld();
    await w.run();
    const cases = await w.applications.reviewPorts.listCases({});
    const drafts = DEMO_SCENARIOS.filter((s) => s.status === 'DRAFT').length;
    expect(cases).toHaveLength(DEMO_SCENARIOS.length - drafts);
    const needsCorrection = await w.applications.reviewPorts.listCases({ schemeCode: 'NFST', status: 'NEEDS_CORRECTION' });
    expect(needsCorrection).toEqual([expect.objectContaining({ status: 'NEEDS_CORRECTION', openDeficiencies: 1, revision: 5 })]);
  });

  it("Member 3/4's AI port loads a seeded case with documents, declared values and the open deficiency", async () => {
    const w = await seededWorld();
    await w.run();
    const [seeded] = await w.applications.reviewPorts.listCases({ schemeCode: 'NFST', status: 'NEEDS_CORRECTION' });
    const loaded = await w.applications.aiPorts.loadCase(seeded.id);
    expect(loaded.application).toMatchObject({ status: 'NEEDS_CORRECTION', schemeCode: 'NFST', declared: { academics: { pgPercent: 78 } } });
    expect(loaded.documents.map((d) => d.type)).toEqual(expect.arrayContaining(['MARKSHEET', 'PHOTO']));
    expect(loaded.deficiencies).toEqual([expect.objectContaining({ status: 'OPEN', target: expect.objectContaining({ field: 'academics.pgPercent' }) })]);
  });

  it("the document read port returns the exact synthetic image Member 3's OCR will read", async () => {
    const w = await seededWorld();
    await w.run();
    const [mismatch] = (await w.applications.reviewPorts.listCases({ schemeCode: 'NFST', status: 'UNDER_REVIEW' }));
    const loaded = await w.applications.aiPorts.loadCase(mismatch.id);
    const marksheet = loaded.documents.find((d) => d.type === 'MARKSHEET');
    const bytes = await w.applications.aiPorts.readDocumentContent({ documentId: marksheet.id, version: marksheet.version });
    expect(bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
  });

  it('stores the confirmed merit inputs through the strict review schema, once, even after a rerun', async () => {
    const w = await seededWorld();
    await w.run();
    await w.run();
    const withInputs = DEMO_SCENARIOS.filter((s) => s.confirmedInputs?.length).length;
    expect(withInputs).toBeGreaterThan(0);
    expect(await w.reviewModels.ReviewRecord.countDocuments()).toBe(withInputs);
  });
});
