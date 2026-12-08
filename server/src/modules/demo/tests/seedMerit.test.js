// M6 D3 — the confirmed merit inputs the seed installs, checked through Member 4's REAL
// review ports and merit preview. The expected ranks come from the scenario matrix,
// so the tied, secondary-key and incomplete cases are proven, not just described.
import { describe, expect, it } from 'vitest';
import { createApplicationsModule, createMemoryApplicationsRepository, createMemoryStorage } from '../../applications/index.js';
import { createAuditWriter } from '../../audit/audit.js';
import { createFixtureRepository, createSchemesService } from '../../schemes/index.js';
import { createMemoryReviewRepository, createReviewPorts } from '../../review/index.js';
import { meritPreview } from '../../review/decisions.mjs';
import { DEMO_SCENARIOS } from '../scenarios.js';
import { loadSyntheticFiles } from '../syntheticFiles.js';
import { seedDemoApplications, toReviewRecord } from '../seedApplications.js';

const DB = 'tribalscholar_dev_member5';
const NOW = () => new Date('2026-12-06T10:00:00.000Z');
const idOf = (email) => `user-${email.split('@')[0]}`;

async function seededWorld({ withReviews = true } = {}) {
  const repository = createMemoryApplicationsRepository();
  const storage = createMemoryStorage();
  const reviewRepository = createMemoryReviewRepository();
  const schemes = createSchemesService({ repository: createFixtureRepository(), now: NOW });
  let manifest = null;
  const summary = await seedDemoApplications({
    databaseName: DB, confirmDb: DB, repository, storage, schemes,
    users: { officerId: async () => 'officer-1', applicantId: async (email) => idOf(email) },
    files: await loadSyntheticFiles(), manifest: { read: async () => manifest, write: async (data) => { manifest = data; } },
    reviews: withReviews ? reviewRepository : null, now: NOW
  });
  const applications = createApplicationsModule({
    env: { uploadDir: 'unused', maxUploadBytes: 64 * 1024 }, schemes, repository, storage,
    appendAudit: createAuditWriter({ insert: async () => {} })
  });
  const ports = createReviewPorts({ applications, schemes, reviewRepository });
  async function merit(cycleId) {
    const cycle = await ports.getCycleCases(cycleId);
    return meritPreview({
      cycleId, schemeVersion: cycle.schemeVersion, strategy: cycle.meritStrategy,
      applications: cycle.cases.map(({ application, review }) => ({ ...application, confirmedInputs: review.confirmedInputs || [] })),
      documentsByApplication: Object.fromEntries(cycle.cases.map(({ application, documents }) => [application.id, documents])),
      generatedAt: NOW()
    });
  }
  return { repository, reviewRepository, summary, merit };
}

async function applicationIdOf(repository, scenario) {
  const app = await repository.findApplicationForOwner({ ownerId: idOf(scenario.applicant), schemeCode: scenario.schemeCode, cycleId: scenario.cycleId });
  return app.id;
}

describe('seeded merit inputs through the real merit preview', () => {
  for (const cycleId of [...new Set(DEMO_SCENARIOS.map((s) => s.cycleId))]) {
    it(`${cycleId}: every scenario ranks, or is excluded, exactly as the matrix says`, async () => {
      const w = await seededWorld();
      const preview = await w.merit(cycleId);
      const inCycle = DEMO_SCENARIOS.filter((s) => s.cycleId === cycleId && s.merit);
      expect(inCycle.length).toBeGreaterThan(0);
      for (const scenario of inCycle) {
        const id = await applicationIdOf(w.repository, scenario);
        if (scenario.merit.expectedRank) {
          expect(preview.ranked.find((entry) => entry.applicationId === id), scenario.id).toMatchObject({ rank: scenario.merit.expectedRank });
        } else {
          expect(preview.excluded.find((entry) => entry.applicationId === id), scenario.id).toBeDefined();
          expect(preview.ranked.some((entry) => entry.applicationId === id), scenario.id).toBe(false);
        }
      }
    });
  }

  it('tied scenarios share a rank, and the next rank is skipped (competition ranking)', async () => {
    const w = await seededWorld();
    const preview = await w.merit('NOS-2026-27');
    expect(preview.ranked.map((entry) => entry.rank)).toEqual([1, 2, 2, 4]);
  });

  it('the incomplete case has no confirmed input and is excluded for that reason', async () => {
    const w = await seededWorld();
    const incomplete = DEMO_SCENARIOS.find((s) => s.merit?.excludedReason === 'MISSING_CONFIRMED_INPUT');
    const id = await applicationIdOf(w.repository, incomplete);
    expect(await w.reviewRepository.findByApplicationId(id)).toBeNull();
    const preview = await w.merit(incomplete.cycleId);
    expect(preview.excluded.find((entry) => entry.applicationId === id).reason).toMatch(/Incomplete or stale/);
  });

  it('without the review repository nothing is written, and the seed reports that merit inputs were skipped', async () => {
    const w = await seededWorld({ withReviews: false });
    expect(w.summary.created.length).toBe(DEMO_SCENARIOS.length);
    expect(await w.reviewRepository.findByApplicationIds(w.summary.created)).toEqual([]);
    expect(w.summary.notIncluded.join(' ')).toMatch(/Confirmed merit inputs are installed only when/);
  });

  it('a confirmed input always points at its source document\'s current version', async () => {
    const w = await seededWorld();
    for (const scenario of DEMO_SCENARIOS.filter((s) => s.confirmedInputs?.length)) {
      const id = await applicationIdOf(w.repository, scenario);
      const review = await w.reviewRepository.findByApplicationId(id);
      const documents = await w.repository.listDocuments(id);
      expect(review.confirmedInputs).toHaveLength(scenario.confirmedInputs.length);
      for (const input of review.confirmedInputs) {
        const doc = documents.find((d) => d.id === input.sourceDocumentId);
        expect(doc, scenario.id).toBeDefined();
        expect(input.sourceDocumentVersion).toBe(doc.currentVersion);
      }
    }
  });

  it('toReviewRecord refuses a confirmed input whose source document does not exist', () => {
    const scenario = { id: 'x', confirmedInputs: [{ field: 'a', value: 1, sourceDocumentType: 'MARKSHEET' }] };
    const built = { application: { id: 'app-1', updatedAt: NOW() }, documents: [] };
    expect(() => toReviewRecord({ scenario, built, officerId: 'officer-1' })).toThrow(/no MARKSHEET document/);
  });
});
