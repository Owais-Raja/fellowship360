// SYNTHETIC record source for tests and local development only.
// Turns the demo scenario matrix into dashboard records. ownerId is the
// scenario's synthetic applicant email. Never use this as the source in the
// integration or demo environment: real counts must come from real records.
import { DEMO_SCENARIOS } from '../../demo/scenarios.js';

const SYNTHETIC_UPDATED_AT = '2026-12-01T09:00:00.000Z';

export function scenarioToRecord(scenario) {
  return {
    applicationId: scenario.id,
    ownerId: scenario.applicant,
    schemeCode: scenario.schemeCode,
    cycleId: scenario.cycleId,
    status: scenario.status,
    revision: scenario.revision ?? 1,
    updatedAt: scenario.updatedAt ?? SYNTHETIC_UPDATED_AT,
    deficiencies: scenario.deficiencies.map(({ status }) => ({ status })),
    currentDocuments: scenario.documents.map(({ verificationStatus }) => ({ verificationStatus }))
  };
}

export function createScenarioSource(scenarios = DEMO_SCENARIOS) {
  const records = scenarios.map(scenarioToRecord);
  return {
    async listApplicantRecords(userId) {
      return records.filter((record) => record.ownerId === userId);
    },
    async listReviewerRecords() {
      return records;
    }
  };
}
