import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { applicantDashboardSchema, officerDashboardSchema, OFFICER_DASHBOARD_STATUSES } from '../dashboard.contracts.js';
import { DEMO_SCENARIOS } from '../../demo/scenarios.js';

const examples = JSON.parse(readFileSync(new URL('../fixtures/dashboard-examples.json', import.meta.url), 'utf8'));
const applicant = examples['GET /dashboard/applicant'];
const officer = examples['GET /dashboard/officer'];

/** Independent oracle: officer counts expected from the seeded scenario matrix. */
function expectedOfficerCounts(scenarios) {
  const reviewable = scenarios.filter((s) => OFFICER_DASHBOARD_STATUSES.includes(s.status));
  const byStatus = Object.fromEntries(OFFICER_DASHBOARD_STATUSES.map((st) => [st, reviewable.filter((s) => s.status === st).length]));
  const cards = [];
  for (const schemeCode of ['NFST', 'NOS']) {
    for (const status of OFFICER_DASHBOARD_STATUSES) {
      const count = reviewable.filter((s) => s.schemeCode === schemeCode && s.status === status).length;
      if (count > 0) cards.push({ schemeCode, status, count, queueFilter: { schemeCode, status } });
    }
  }
  const deficiencies = reviewable.flatMap((s) => s.deficiencies);
  const inReview = reviewable.filter((s) => ['SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'].includes(s.status));
  return {
    byStatus,
    cards,
    workload: {
      awaitingReview: byStatus.SUBMITTED + byStatus.RESUBMITTED,
      openDeficiencies: deficiencies.filter((d) => d.status === 'OPEN').length,
      respondedDeficiencies: deficiencies.filter((d) => d.status === 'RESPONDED').length,
      documentsPendingReview: inReview.flatMap((s) => s.documents).filter((d) => d.verificationStatus === 'PENDING_REVIEW').length
    }
  };
}

describe('dashboard DTO examples', () => {
  it('applicant examples parse against the published schema', () => {
    expect(applicantDashboardSchema.parse(applicant.response200.data)).toBeTruthy();
    expect(applicantDashboardSchema.parse(applicant.response200Empty.data)).toBeTruthy();
  });

  it('applicant totals are consistent with the listed applications', () => {
    const { totals, applications } = applicant.response200.data;
    expect(totals.applications).toBe(applications.length);
    expect(totals.openCorrections).toBe(applications.reduce((n, a) => n + a.openCorrections, 0));
  });

  it('officer example parses against the published schema', () => {
    expect(officerDashboardSchema.parse(officer.response200.data)).toBeTruthy();
  });

  it('officer example counts equal what the scenario matrix will seed', () => {
    const { byStatus, cards, workload } = officer.response200.data;
    expect({ byStatus, cards, workload }).toEqual(expectedOfficerCounts(DEMO_SCENARIOS));
  });

  it('rejects unknown statuses and extra fields', () => {
    const data = structuredClone(officer.response200.data);
    data.byStatus.DRAFT = 2;
    expect(officerDashboardSchema.safeParse(data).success).toBe(false);
    const leaky = structuredClone(applicant.response200.data);
    leaky.applications[0].officerNotes = 'internal';
    expect(applicantDashboardSchema.safeParse(leaky).success).toBe(false);
  });
});

describe('demo scenario matrix', () => {
  it('uses only synthetic identities and unique IDs', () => {
    const ids = DEMO_SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of DEMO_SCENARIOS) expect(s.applicant).toMatch(/@example\.test$/);
  });

  it('covers both schemes and every stage the demo needs', () => {
    const stages = new Set(DEMO_SCENARIOS.map((s) => s.status));
    for (const st of ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'NEEDS_CORRECTION', 'RESUBMITTED', 'APPROVED', 'REJECTED']) {
      expect(stages.has(st), st).toBe(true);
    }
    expect(new Set(DEMO_SCENARIOS.map((s) => s.schemeCode))).toEqual(new Set(['NFST', 'NOS']));
  });

  it('only APPROVED scenarios with confirmed inputs expect a merit rank', () => {
    for (const s of DEMO_SCENARIOS) {
      if (s.merit?.expectedRank) {
        expect(s.status, s.id).toBe('APPROVED');
        expect(s.confirmedInputs.length, s.id).toBeGreaterThan(0);
      }
    }
  });

  it('merit expectations follow competition ranking per cycle', () => {
    const key = {
      NFST: (s) => [-s.confirmedInputs[0].value],
      NOS: (s) => [s.confirmedInputs[0].value, -s.confirmedInputs[1].value]
    };
    for (const scheme of ['NFST', 'NOS']) {
      const ranked = DEMO_SCENARIOS.filter((s) => s.schemeCode === scheme && s.merit?.expectedRank);
      const keys = ranked.map((s) => key[scheme](s).join(','));
      const sorted = [...keys].sort((a, b) => {
        const [x, y] = [a.split(',').map(Number), b.split(',').map(Number)];
        return x[0] - y[0] || (x[1] ?? 0) - (y[1] ?? 0);
      });
      ranked.forEach((s, i) => {
        const competitionRank = sorted.indexOf(keys[i]) + 1; // first position of an equal key
        expect(s.merit.expectedRank, s.id).toBe(competitionRank);
      });
    }
  });

  it('a resubmitted replacement is PENDING_REVIEW with no inherited extraction', () => {
    const d = DEMO_SCENARIOS.find((s) => s.id === 'nfst-d-resubmitted');
    const marksheet = d.documents.find((doc) => doc.type === 'MARKSHEET');
    expect(marksheet).toMatchObject({ currentVersion: 2, verificationStatus: 'PENDING_REVIEW', ocrFixture: 'corrected' });
    expect(d.deficiencies.every((def) => def.status === 'RESPONDED')).toBe(true);
  });
});
