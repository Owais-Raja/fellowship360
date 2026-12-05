// Scheme/cycle seed module for the lead's seed entrypoint (scripts/seed.js).
//
// Additive and idempotent: publishes each scheme version and creates each
// cycle; re-running with identical data changes nothing. It never deletes or
// overwrites. A published version with different content fails with 409
// SCHEME_VERSION_CONFLICT; publish a new version and a new cycle instead.
//
// Usage from the entrypoint, after it has verified the target database name:
//   import { seedSchemes } from '../src/modules/schemes/seeds/schemes.seed.js';
//   const report = await seedSchemes(schemesRepository);

import { loadDemoFixtures } from '../schemes.repository.fixtures.js';

export function getSchemeSeedData() {
  return loadDemoFixtures();
}

/**
 * @param {{ publishSchemeVersion: Function, createCycle: Function }} repository
 * @param {{ schemes: object[], cycles: object[] }} [data]
 * @returns {Promise<{ schemes: { code: string, version: string, created: boolean, configHash: string }[], cycles: { id: string, created: boolean }[] }>}
 */
export async function seedSchemes(repository, data = getSchemeSeedData()) {
  const report = { schemes: [], cycles: [] };
  for (const scheme of data.schemes) {
    const { created, configHash } = await repository.publishSchemeVersion(scheme);
    report.schemes.push({ code: scheme.code, version: scheme.version, created, configHash });
  }
  for (const cycle of data.cycles) {
    const { created } = await repository.createCycle(cycle);
    report.cycles.push({ id: cycle.id, created });
  }
  return report;
}
