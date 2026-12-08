// M6 D5 — the expected counts, and the check that compares a seeded database with them.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createMemoryApplicationsRepository, createMemoryStorage } from '../../applications/index.js';
import { createFixtureRepository, createSchemesService } from '../../schemes/index.js';
import { DEMO_SCENARIOS } from '../scenarios.js';
import { expectedCounts } from '../expectedCounts.js';
import { loadSyntheticFiles } from '../syntheticFiles.js';
import { seedDemoApplications } from '../seedApplications.js';
import { verifySeed } from '../verifySeed.js';

const DB = 'tribalscholar_dev_member5';
const NOW = () => new Date('2026-12-06T10:00:00.000Z');
const officerExample = JSON.parse(readFileSync(new URL('../../reports/fixtures/dashboard-examples.json', import.meta.url), 'utf8'))['GET /dashboard/officer'].response200.data;
const idOf = (email) => `user-${email.split('@')[0]}`;

async function seededWorld(scenarios = DEMO_SCENARIOS) {
  const repository = createMemoryApplicationsRepository();
  const storage = createMemoryStorage();
  let manifest = null;
  const run = async () => seedDemoApplications({
    databaseName: DB, confirmDb: DB, repository, storage, scenarios,
    schemes: createSchemesService({ repository: createFixtureRepository(), now: NOW }),
    users: { officerId: async () => 'officer-1', applicantId: async (email) => idOf(email) },
    files: await loadSyntheticFiles(), manifest: { read: async () => manifest, write: async (data) => { manifest = data; } }, now: NOW
  });
  await run();
  const verify = (extra = {}) => verifySeed({ repository, ownerIdOf: async (email) => idOf(email), countFiles: async () => storage.files.size, ...extra });
  return { repository, storage, run, verify };
}

describe('expectedCounts', () => {
  const counts = expectedCounts();

  it('states the figures a presenter can quote for the demo data', () => {
    expect(counts.applicants).toBe(15);
    expect(counts.applications).toBe(15);
    expect(counts.byScheme).toEqual({ NFST: 9, NOS: 6 });
    expect(counts.byStatus).toEqual({ DRAFT: 2, SUBMITTED: 1, RESUBMITTED: 1, UNDER_REVIEW: 2, NEEDS_CORRECTION: 1, APPROVED: 7, REJECTED: 1 });
    expect(counts.deficiencies).toEqual({ OPEN: 1, RESPONDED: 1 });
    expect(counts.reviewRecords).toBe(counts.scenarios.filter((s) => s.confirmedInputs > 0).length);
  });

  it('has one stored file per document version, and the replaced marksheet adds one', () => {
    const resubmitted = counts.scenarios.find((s) => s.id === 'nfst-d-resubmitted');
    expect(resubmitted.versions).toBe(resubmitted.documents + 1);
    expect(counts.files).toBe(counts.documents + 1);
  });

  it('agrees with the published officer dashboard example (computed separately by M6 in D2)', () => {
    expect(counts.officerDashboard.byStatus).toEqual(Object.fromEntries(Object.entries(officerExample.byStatus).filter(([, value]) => value > 0)));
    expect(counts.officerDashboard.openDeficiencies).toBe(officerExample.workload.openDeficiencies);
    expect(counts.officerDashboard.respondedDeficiencies).toBe(officerExample.workload.respondedDeficiencies);
    expect(counts.officerDashboard.cases).toBe(counts.applications - counts.byStatus.DRAFT);
  });
});

describe('verifySeed', () => {
  it('passes on a fresh seed, and after a rerun', async () => {
    const world = await seededWorld();
    const first = await world.verify();
    expect(first.failures).toEqual([]);
    expect(first.ok).toBe(true);
    expect(first.checks.length).toBeGreaterThan(DEMO_SCENARIOS.length * 4);
    await world.run();
    expect((await world.verify()).ok).toBe(true);
  });

  it('reports a missing application by name', async () => {
    const world = await seededWorld(DEMO_SCENARIOS.slice(0, -1));
    const report = await world.verify();
    expect(report.ok).toBe(false);
    expect(report.failures.map((f) => f.name)).toContain(`${DEMO_SCENARIOS.at(-1).id}: application exists`);
    expect(report.failures.map((f) => f.name)).toContain('applications');
  });

  it('reports a wrong status and a wrong file count', async () => {
    const world = await seededWorld();
    const target = DEMO_SCENARIOS.find((s) => s.id === 'nfst-i-queued');
    const application = await world.repository.findApplicationForOwner({ ownerId: idOf(target.applicant), schemeCode: target.schemeCode, cycleId: target.cycleId });
    await world.repository.updateApplication({ ...application, status: 'APPROVED' }, { expectedRevision: application.revision });
    const [firstKey] = [...world.storage.files.keys()];
    await world.storage.remove(firstKey);
    const failures = (await world.verify()).failures.map((f) => f.name);
    expect(failures).toContain('nfst-i-queued: status');
    expect(failures).toContain('applications by status');
    expect(failures).toContain('stored files');
  });

  it('is read-only: it adds and changes nothing', async () => {
    const world = await seededWorld();
    const before = JSON.stringify(await world.repository.listApplications());
    const files = world.storage.files.size;
    await world.verify();
    expect(JSON.stringify(await world.repository.listApplications())).toBe(before);
    expect(world.storage.files.size).toBe(files);
  });
});
