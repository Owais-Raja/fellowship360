// M6 D5 — what a correct demo seed must contain, worked out from the scenario matrix alone.
// It reads no database and does not call the seed, so it is an independent answer to check
// the seeded data against (see verifySeed.js). Synthetic data only.
import { APPLICATION_STATUS as S, DEFICIENCY_STATUS as DEF } from '../../shared/enums.js';
import { DEMO_SCENARIOS } from './scenarios.js';

const tally = (items, keyOf) => items.reduce((counts, item) => {
  const key = keyOf(item);
  counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}, {});

const versionsOf = (document) => (document.history?.length ?? 0) + 1;

/** Counts for one scenario: what its application and documents must look like once seeded. */
export function expectedForScenario(scenario) {
  return {
    id: scenario.id,
    applicant: scenario.applicant,
    status: scenario.status,
    schemeCode: scenario.schemeCode,
    cycleId: scenario.cycleId,
    documents: scenario.documents.length,
    versions: scenario.documents.reduce((sum, document) => sum + versionsOf(document), 0),
    deficiencies: tally(scenario.deficiencies, (d) => d.status),
    confirmedInputs: scenario.confirmedInputs?.length ?? 0
  };
}

/** Totals for the whole matrix, including the numbers the officer dashboard must show. */
export function expectedCounts(scenarios = DEMO_SCENARIOS) {
  const perScenario = scenarios.map(expectedForScenario);
  const submitted = scenarios.filter((scenario) => scenario.status !== S.DRAFT);
  return {
    scenarios: perScenario,
    applicants: new Set(scenarios.map((scenario) => scenario.applicant)).size,
    applications: scenarios.length,
    byStatus: tally(scenarios, (s) => s.status),
    byScheme: tally(scenarios, (s) => s.schemeCode),
    documents: perScenario.reduce((sum, item) => sum + item.documents, 0),
    // One stored file per document version.
    files: perScenario.reduce((sum, item) => sum + item.versions, 0),
    deficiencies: tally(scenarios.flatMap((s) => s.deficiencies), (d) => d.status),
    reviewRecords: perScenario.filter((item) => item.confirmedInputs > 0).length,
    officerDashboard: {
      // Drafts are not review cases and are not counted.
      cases: submitted.length,
      byStatus: tally(submitted, (s) => s.status),
      openDeficiencies: submitted.flatMap((s) => s.deficiencies).filter((d) => d.status === DEF.OPEN).length,
      respondedDeficiencies: submitted.flatMap((s) => s.deficiencies).filter((d) => d.status === DEF.RESPONDED).length
    }
  };
}
