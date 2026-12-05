// Read-only, in-memory repository backed by the demo fixtures. Used by tests
// and as a stand-in until the Mongoose repository (S3) exists. Both expose the
// same async interface so the service does not change.

import { readFileSync } from 'node:fs';

const loadFixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export function loadDemoFixtures() {
  return {
    schemes: [loadFixture('nfst.demo-v1.json'), loadFixture('nos.demo-v1.json')],
    cycles: loadFixture('cycles.demo.json'),
  };
}

/**
 * @param {{ schemes: object[], cycles: object[] }} [data]
 */
export function createFixtureRepository(data = loadDemoFixtures()) {
  const schemes = deepFreeze(structuredClone(data.schemes));
  const cycles = deepFreeze(structuredClone(data.cycles));

  return {
    async listSchemes() {
      return schemes;
    },
    async findScheme(code, version) {
      return schemes.find((s) => s.code === code && s.version === version) ?? null;
    },
    async listCycles({ schemeCode } = {}) {
      return schemeCode ? cycles.filter((c) => c.schemeCode === schemeCode) : cycles;
    },
    async findCycle(id) {
      return cycles.find((c) => c.id === id) ?? null;
    },
  };
}
