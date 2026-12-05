// In-memory scheme/cycle repository. Used by tests and as a stand-in before
// MongoDB is available. Same async interface and same version rules
// (schemes.repository.rules.js) as the Mongoose repository; nothing is ever
// deleted and there are no update operations.

import { deepFreeze } from './utils/deepFreeze.js';
import {
  assertCycleTransition,
  assertCycleValid,
  assertPublishable,
  pickCycleContent,
  pickSchemeContent,
  resolveRecreate,
  resolveRepublish,
  schemeKey,
} from './schemes.repository.rules.js';
import { SchemeError } from './schemes.errors.js';

/**
 * @param {{ schemes?: object[], cycles?: object[] }} [initial] loaded through the same checks
 */
export function createInMemoryRepository(initial = {}) {
  const schemes = new Map();
  const cycles = new Map();

  function publish(scheme) {
    const configHash = assertPublishable(scheme);
    const key = schemeKey(scheme.code, scheme.version);
    const result = resolveRepublish(schemes.get(key), configHash, key);
    if (result.created) schemes.set(key, deepFreeze(structuredClone(pickSchemeContent(scheme))));
    return result;
  }

  function addCycle(cycle) {
    assertCycleValid(cycle, [...schemes.values()].map(({ code, version }) => ({ code, version })));
    const result = resolveRecreate(cycles.get(cycle.id), cycle);
    if (result.created) cycles.set(cycle.id, deepFreeze(structuredClone(pickCycleContent(cycle))));
    return result;
  }

  for (const scheme of initial.schemes ?? []) publish(scheme);
  for (const cycle of initial.cycles ?? []) addCycle(cycle);

  return {
    async listSchemes() {
      return [...schemes.values()];
    },
    async findScheme(code, version) {
      return schemes.get(schemeKey(code, version)) ?? null;
    },
    async listCycles({ schemeCode } = {}) {
      const all = [...cycles.values()];
      return schemeCode ? all.filter((c) => c.schemeCode === schemeCode) : all;
    },
    async findCycle(id) {
      return cycles.get(id) ?? null;
    },

    /** @returns {Promise<{ created: boolean, configHash: string }>} */
    async publishSchemeVersion(scheme) {
      return publish(scheme);
    },

    /** @returns {Promise<{ created: boolean }>} */
    async createCycle(cycle) {
      return addCycle(cycle);
    },

    async setCycleStatus(id, status) {
      const cycle = cycles.get(id);
      if (!cycle) throw new SchemeError(404, 'CYCLE_NOT_FOUND', `No cycle ${id}`);
      if (cycle.status === status) return cycle;
      assertCycleTransition(cycle, status);
      const updated = deepFreeze({ ...structuredClone(cycle), status });
      cycles.set(id, updated);
      return updated;
    },
  };
}
