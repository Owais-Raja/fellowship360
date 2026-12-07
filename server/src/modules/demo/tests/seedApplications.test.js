// M6 D3 — the demo application seed, run against Member 2's REAL repository
// (in-memory), the REAL schemes service and storage, with synthetic users.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALLOWED_APPLICATION_TRANSITIONS } from '../../../shared/enums.js';
import { createMemoryApplicationsRepository, createMemoryStorage } from '../../applications/index.js';
import { createFixtureRepository, createSchemesService } from '../../schemes/index.js';
import { buildApplicantDashboard, buildOfficerDashboard } from '../../reports/dashboard.service.js';
import { DEMO_SCENARIOS } from '../scenarios.js';
import { loadSyntheticFiles, placeholderPng } from '../syntheticFiles.js';
import { assertSeedTarget, seedDemoApplications, SeedGuardError, STATUS_PATHS, toDeclaredData } from '../seedApplications.js';

const DB = 'tribalscholar_dev_member5';
const examples = JSON.parse(readFileSync(new URL('../../reports/fixtures/dashboard-examples.json', import.meta.url), 'utf8'));
const OCR_DIR = new URL('../../ocr/fixtures/', import.meta.url);
const imageBytes = (name) => readFileSync(new URL(name, OCR_DIR));

const users = {
  officerId: async () => 'officer-1',
  applicantId: async (email) => `user-${email.split('@')[0]}`
};

function memoryManifest(initial = null) {
  const box = { data: initial };
  return { read: async () => box.data, write: async (data) => { box.data = structuredClone(data); }, box };
}

async function world(overrides = {}) {
  const repository = overrides.repository ?? createMemoryApplicationsRepository();
  const storage = createMemoryStorage();
  const manifest = memoryManifest(overrides.manifest);
  const schemes = createSchemesService({ repository: createFixtureRepository(), now: () => new Date('2026-12-06T10:00:00.000Z') });
  const files = await loadSyntheticFiles();
  const run = (extra = {}) => seedDemoApplications({
    databaseName: DB, confirmDb: DB, repository, storage, schemes, users, files, manifest,
    now: () => new Date('2026-12-06T10:00:00.000Z'), ...extra
  });
  return { repository, storage, manifest, run };
}

/** The seeded data as the dashboard service wants it (current document versions only). */
async function dashboardRecords(repository) {
  const applications = await repository.listApplications();
  return Promise.all(applications.map(async (app) => {
    const documents = await repository.listDocuments(app.id);
    return {
      applicationId: app.id, ownerId: app.ownerId, schemeCode: app.schemeCode, cycleId: app.cycleId, status: app.status,
      revision: app.revision, updatedAt: new Date(app.updatedAt).toISOString(),
      deficiencies: app.deficiencies.map((d) => ({ status: d.status })),
      currentDocuments: documents.map((doc) => ({ verificationStatus: doc.versions.find((v) => v.version === doc.currentVersion).verificationStatus }))
    };
  }));
}

describe('seed guard', () => {
  it('refuses a database outside the tribalscholar_* policy, or one that was not confirmed', async () => {
    expect(() => assertSeedTarget({ databaseName: 'production', confirmDb: 'production' })).toThrow(SeedGuardError);
    expect(() => assertSeedTarget({ databaseName: DB, confirmDb: 'tribalscholar_dev_other' })).toThrow(/SEED_CONFIRM_DB/);
    expect(() => assertSeedTarget({ databaseName: DB, confirmDb: '' })).toThrow(SeedGuardError);
    expect(() => assertSeedTarget({ databaseName: 'tribalscholar_integration', confirmDb: 'tribalscholar_integration' })).not.toThrow();
  });

  it('writes nothing when the guard fails', async () => {
    const w = await world();
    await expect(w.run({ confirmDb: 'wrong' })).rejects.toBeInstanceOf(SeedGuardError);
    expect(await w.repository.listApplications()).toEqual([]);
    expect(w.storage.files.size).toBe(0);
    expect(w.manifest.box.data).toBeNull();
  });

  it('refuses an upload folder that was seeded for another database', async () => {
    const w = await world({ manifest: { databaseName: 'tribalscholar_dev_someone_else', scenarioIds: [] } });
    await expect(w.run()).rejects.toThrow(/seeded for database "tribalscholar_dev_someone_else"/);
    expect(await w.repository.listApplications()).toEqual([]);
    expect(w.storage.files.size).toBe(0);
  });
});

describe('seedDemoApplications', () => {
  it('installs every scenario with the right scheme, cycle, status and owner', async () => {
    const w = await world();
    const result = await w.run();
    expect(result.created).toHaveLength(DEMO_SCENARIOS.length);
    expect(result.skipped).toEqual([]);
    const apps = await w.repository.listApplications();
    expect(apps).toHaveLength(DEMO_SCENARIOS.length);
    for (const scenario of DEMO_SCENARIOS) {
      const stored = await w.repository.findApplicationForOwner({ ownerId: await users.applicantId(scenario.applicant), schemeCode: scenario.schemeCode, cycleId: scenario.cycleId });
      expect(stored, scenario.id).toMatchObject({ status: scenario.status, schemeCode: scenario.schemeCode, cycleId: scenario.cycleId });
      expect(stored.declaredData).toEqual(toDeclaredData(scenario.declared));
    }
  });

  it('every status route is a legal path through the state machine', () => {
    for (const [status, route] of Object.entries(STATUS_PATHS)) {
      expect(route.at(-1)).toBe(status);
      for (let i = 1; i < route.length; i += 1) expect(ALLOWED_APPLICATION_TRANSITIONS[route[i - 1]], `${route[i - 1]} -> ${route[i]}`).toContain(route[i]);
    }
  });

  it('builds a consistent timeline, revision and submission time', async () => {
    const w = await world();
    await w.run();
    for (const app of await w.repository.listApplications()) {
      expect(app.timeline.at(-1).to).toBe(app.status);
      expect(app.timeline[0]).toMatchObject({ from: null, to: 'DRAFT' });
      expect(app.revision).toBeGreaterThanOrEqual(app.timeline.length);
      expect(app.timeline.at(-1).revision).toBe(app.revision);
      expect(app.submittedAt === null).toBe(app.status === 'DRAFT');
      const times = app.timeline.map((entry) => new Date(entry.at).getTime());
      expect([...times].sort((x, y) => x - y)).toEqual(times);
    }
  });

  it('stores the deterministic eligibility result only once an application is submitted', async () => {
    const w = await world();
    await w.run();
    for (const app of await w.repository.listApplications()) {
      if (app.status === 'DRAFT') expect(app.evaluation).toBeNull();
      else expect(app.evaluation).toMatchObject({ inputSource: 'DECLARED', schemeVersion: app.schemeVersion });
    }
  });

  it('installs a file for every document version, and records and files match one to one', async () => {
    const w = await world();
    const result = await w.run();
    const documents = (await Promise.all((await w.repository.listApplications()).map((a) => w.repository.listDocuments(a.id)))).flat();
    const keys = documents.flatMap((doc) => doc.versions.map((v) => v.storageKey));
    expect(new Set(keys).size).toBe(keys.length);
    expect([...w.storage.files.keys()].sort()).toEqual([...keys].sort());
    expect(result.files).toBe(keys.length);
    expect(result.documents).toBe(documents.length);
    for (const doc of documents) {
      for (const version of doc.versions) {
        expect(version.storageKey.startsWith(`${doc.applicationId}/`)).toBe(true);
        expect(version.mediaType).toBe('image/png');
        expect(version.sizeBytes).toBe((await w.storage.read(version.storageKey)).length);
        expect(doc.ownerId).toBe(version.uploadedBy);
      }
    }
  });

  it('uses the real synthetic marksheet images that match each scenario', async () => {
    const w = await world();
    await w.run();
    const marksheet = async (scenarioId, version) => {
      const scenario = DEMO_SCENARIOS.find((s) => s.id === scenarioId);
      const app = await w.repository.findApplicationForOwner({ ownerId: await users.applicantId(scenario.applicant), schemeCode: scenario.schemeCode, cycleId: scenario.cycleId });
      const doc = await w.repository.findDocumentByType(app.id, 'MARKSHEET');
      return w.storage.read(doc.versions.find((v) => v.version === version).storageKey);
    };
    expect((await marksheet('nfst-a-clean', 1)).equals(imageBytes('marksheet-a-clean.png'))).toBe(true); // 74%, declared 74
    expect((await marksheet('nfst-b-mismatch', 1)).equals(imageBytes('marksheet-b-mismatch.png'))).toBe(true); // 72%, declared 78
    expect((await marksheet('nfst-e-unreadable', 1)).equals(imageBytes('marksheet-u-unreadable.png'))).toBe(true);
    expect((await marksheet('nfst-d-resubmitted', 1)).equals(imageBytes('marksheet-b-mismatch.png'))).toBe(true);
    expect((await marksheet('nfst-d-resubmitted', 2)).equals(imageBytes('marksheet-b-mismatch.png'))).toBe(true); // 72%, declared 72
    // Non-marksheet documents are text-free placeholders.
    const [photoApp] = await w.repository.listApplications();
    const photo = await w.repository.findDocumentByType(photoApp.id, 'PHOTO');
    expect((await w.storage.read(photo.versions[0].storageKey)).equals(placeholderPng())).toBe(true);
  });

  it('the seeded Applicant A declares what the clean marksheet image shows (74)', () => {
    const a = DEMO_SCENARIOS.find((s) => s.id === 'nfst-a-clean');
    const g = DEMO_SCENARIOS.find((s) => s.id === 'nfst-g-tied');
    expect(a.declared['academics.pgPercent']).toBe(74);
    expect(g.declared['academics.pgPercent']).toBe(74);
  });

  it('keeps versions separate: a replacement is PENDING_REVIEW and answers its deficiency', async () => {
    const w = await world();
    await w.run();
    const scenario = DEMO_SCENARIOS.find((s) => s.id === 'nfst-d-resubmitted');
    const app = await w.repository.findApplicationForOwner({ ownerId: await users.applicantId(scenario.applicant), schemeCode: 'NFST', cycleId: 'NFST-2026-27' });
    const doc = await w.repository.findDocumentByType(app.id, 'MARKSHEET');
    const [v1, v2] = doc.versions;
    expect(doc.currentVersion).toBe(2);
    expect(v1.verificationStatus).toBe('NEEDS_CORRECTION');
    expect(v2.verificationStatus).toBe('PENDING_REVIEW');
    expect(v2.verifiedAt).toBeUndefined();
    expect(v1.storageKey).not.toBe(v2.storageKey);
    const [deficiency] = app.deficiencies;
    expect(deficiency).toMatchObject({ status: 'RESPONDED', target: { field: 'academics.pgPercent', documentId: doc.id, documentVersion: 1 } });
    expect(deficiency.response).toMatchObject({ documentId: doc.id, documentVersion: 2 });
    expect(v2.targetDeficiencyId).toBe(deficiency.id);
  });

  it('an OPEN deficiency points at the real document and is created by the officer', async () => {
    const w = await world();
    await w.run();
    const scenario = DEMO_SCENARIOS.find((s) => s.id === 'nfst-c-correction');
    const app = await w.repository.findApplicationForOwner({ ownerId: await users.applicantId(scenario.applicant), schemeCode: 'NFST', cycleId: 'NFST-2026-27' });
    const doc = await w.repository.findDocumentByType(app.id, 'MARKSHEET');
    expect(app.deficiencies).toEqual([expect.objectContaining({ status: 'OPEN', response: null, createdBy: 'officer-1', target: { field: 'academics.pgPercent', documentId: doc.id, documentVersion: 1 } })]);
  });

  it('a missing document stays missing (nos-e has no income certificate)', async () => {
    const w = await world();
    await w.run();
    const scenario = DEMO_SCENARIOS.find((s) => s.id === 'nos-e-missing-income');
    const app = await w.repository.findApplicationForOwner({ ownerId: await users.applicantId(scenario.applicant), schemeCode: 'NOS', cycleId: 'NOS-2026-27' });
    const types = (await w.repository.listDocuments(app.id)).map((doc) => doc.type);
    expect(types).not.toContain('INCOME_CERTIFICATE');
    expect(types).toContain('MARKSHEET');
  });

  it('is repeatable: a second run changes nothing and adds no files', async () => {
    const w = await world();
    await w.run();
    const before = { apps: structuredClone(await w.repository.listApplications()), files: new Set(w.storage.files.keys()) };
    const second = await w.run();
    expect(second.created).toEqual([]);
    expect(second.skipped).toHaveLength(DEMO_SCENARIOS.length);
    expect(second.files).toBe(0);
    expect(await w.repository.listApplications()).toEqual(before.apps);
    expect(new Set(w.storage.files.keys())).toEqual(before.files);
  });

  it('never overwrites an application that already exists', async () => {
    const w = await world();
    await w.run();
    const scenario = DEMO_SCENARIOS[0];
    const ownerId = await users.applicantId(scenario.applicant);
    const existing = await w.repository.findApplicationForOwner({ ownerId, schemeCode: scenario.schemeCode, cycleId: scenario.cycleId });
    await w.repository.updateApplication({ ...existing, declaredData: { profile: {}, academics: { pgPercent: 99 }, admission: {} }, revision: existing.revision + 1 }, { expectedRevision: existing.revision });
    await w.run();
    const after = await w.repository.findApplicationForOwner({ ownerId, schemeCode: scenario.schemeCode, cycleId: scenario.cycleId });
    expect(after.declaredData.academics.pgPercent).toBe(99);
  });

  it('removes the files it wrote when the database write fails', async () => {
    const base = createMemoryApplicationsRepository();
    const repository = { ...base, createDocument: async () => { throw new Error('synthetic database outage'); } };
    const w = await world({ repository });
    await expect(w.run()).rejects.toThrow('synthetic database outage');
    expect(w.storage.files.size).toBe(0);
    expect(await base.listApplications()).toEqual([]);
    expect(w.manifest.box.data).toBeNull();
  });

  it('records the database name in the manifest, and lists what it does not install', async () => {
    const w = await world();
    const result = await w.run();
    expect(w.manifest.box.data).toMatchObject({ databaseName: DB, scenarioIds: expect.arrayContaining(DEMO_SCENARIOS.map((s) => s.id)) });
    expect(result.notIncluded.join(' ')).toMatch(/AI reports/);
    expect(result.notIncluded.join(' ')).toMatch(/OCR extractions/);
  });
});

describe('seeded data and the dashboards agree', () => {
  it('officer counts computed from the seeded records equal the published example', async () => {
    const w = await world();
    await w.run();
    const dashboard = buildOfficerDashboard({ records: await dashboardRecords(w.repository), now: new Date(examples['GET /dashboard/officer'].response200.data.generatedAt) });
    expect(dashboard).toEqual(examples['GET /dashboard/officer'].response200.data);
  });

  it("applicant C's dashboard computed from the seeded records equals the published example", async () => {
    const w = await world();
    await w.run();
    const userId = await users.applicantId('applicant.c@example.test');
    const example = examples['GET /dashboard/applicant'].response200.data;
    const dashboard = buildApplicantDashboard({ userId, records: await dashboardRecords(w.repository), now: new Date(example.generatedAt) });
    // The example's application IDs are placeholders; compare everything else.
    expect(dashboard.totals).toEqual(example.totals);
    const withoutId = (list) => list.map((item) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== 'applicationId')));
    expect(withoutId(dashboard.applications)).toEqual(withoutId(example.applications));
  });
});

describe('toDeclaredData', () => {
  it('turns dotted scenario fields into Member 2\'s nested declaredData', () => {
    expect(toDeclaredData({ 'profile.category': 'ST', 'academics.pgPercent': 74, 'admission.mode': 'FULL_TIME' })).toEqual({
      profile: { category: 'ST' }, academics: { pgPercent: 74 }, admission: { mode: 'FULL_TIME' }
    });
  });
});
