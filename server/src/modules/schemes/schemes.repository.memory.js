// In-memory scheme/cycle repository that enforces the S3 version rules.
// The Mongoose repository (once the scaffold exists) must implement the same
// async interface and the same rules:
//   - a published scheme version (code + version) is immutable; republishing
//     identical content is a no-op, different content is 409;
//   - a cycle is bound to one published scheme version for life; a new
//     version is only used by a new cycle;
//   - cycle status moves UPCOMING -> OPEN -> CLOSED only;
//   - nothing is ever deleted.

import { CYCLE_STATUSES, SCHEME_STATUSES } from './schemes.constants.js';
import { SchemeError } from './schemes.errors.js';
import { canonicalJson, computeConfigHash } from './rules/configHash.js';
import { validateCycleConfig, validateSchemeConfig } from './rules/schemeConfigSchema.js';
import { deepFreeze } from './utils/deepFreeze.js';

const CYCLE_TRANSITIONS = {
  [CYCLE_STATUSES.UPCOMING]: [CYCLE_STATUSES.OPEN],
  [CYCLE_STATUSES.OPEN]: [CYCLE_STATUSES.CLOSED],
  [CYCLE_STATUSES.CLOSED]: [],
};

const toFields = (errors) => Object.fromEntries(errors.map((e) => [e.path || 'body', e.message]));
const schemeKey = (code, version) => `${code}@${version}`;
// Status is operational state, so re-seeding a cycle that has since opened/closed is not a conflict.
const cycleIdentity = ({ status, ...rest }) => canonicalJson(rest);

/**
 * @param {{ schemes?: object[], cycles?: object[] }} [initial] loaded through the same checks
 */
export function createInMemoryRepository(initial = {}) {
  const schemes = new Map();
  const cycles = new Map();

  function publish(scheme) {
    const { valid, errors } = validateSchemeConfig(scheme);
    if (!valid) throw new SchemeError(400, 'INVALID_SCHEME_CONFIG', 'Scheme configuration is invalid', toFields(errors));
    if (scheme.status !== SCHEME_STATUSES.PUBLISHED) {
      throw new SchemeError(400, 'INVALID_SCHEME_CONFIG', 'Scheme configuration is invalid', { status: 'Only PUBLISHED versions can be stored' });
    }

    const key = schemeKey(scheme.code, scheme.version);
    const configHash = computeConfigHash(scheme);
    const existing = schemes.get(key);
    if (existing) {
      if (computeConfigHash(existing) === configHash) return { created: false, configHash };
      throw new SchemeError(
        409,
        'SCHEME_VERSION_CONFLICT',
        `Scheme ${key} is already published with different content; publish a new version for a new cycle`,
      );
    }
    schemes.set(key, deepFreeze(structuredClone(scheme)));
    return { created: true, configHash };
  }

  function addCycle(cycle) {
    const published = [...schemes.values()].map(({ code, version }) => ({ code, version }));
    const { valid, errors } = validateCycleConfig(cycle, published);
    if (!valid) throw new SchemeError(400, 'INVALID_CYCLE_CONFIG', 'Cycle configuration is invalid', toFields(errors));

    const existing = cycles.get(cycle.id);
    if (existing) {
      if (cycleIdentity(existing) === cycleIdentity(cycle)) return { created: false };
      throw new SchemeError(409, 'CYCLE_CONFLICT', `Cycle ${cycle.id} already exists with a different configuration`);
    }
    cycles.set(cycle.id, deepFreeze(structuredClone(cycle)));
    return { created: true };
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
      if (!CYCLE_TRANSITIONS[cycle.status]?.includes(status)) {
        throw new SchemeError(409, 'INVALID_CYCLE_TRANSITION', `Cycle ${id} cannot move from ${cycle.status} to ${String(status)}`);
      }
      const updated = deepFreeze({ ...structuredClone(cycle), status });
      cycles.set(id, updated);
      return updated;
    },
  };
}
