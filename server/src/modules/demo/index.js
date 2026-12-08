// M6 demo / seed module: the synthetic scenario matrix and its installer.
// The lead wires seedDemoApplications into server/scripts/seed.js (see README.md here).
export { DEMO_SCENARIOS } from './scenarios.js';
export { loadSyntheticFiles, placeholderPng } from './syntheticFiles.js';
export {
  assertSeedTarget, createDiskManifest, seedDemoApplications, SeedGuardError, SEED_DATABASE_POLICY, SEED_NOT_INCLUDED, STATUS_PATHS, toDeclaredData
} from './seedApplications.js';
export { createMongooseDemoUsers, applicantNameFromEmail } from './seedApplicants.js';
export { expectedCounts, expectedForScenario } from './expectedCounts.js';
export { verifySeed } from './verifySeed.js';
