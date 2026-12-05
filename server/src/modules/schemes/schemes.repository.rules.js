// Version rules shared by every scheme repository (in-memory and Mongoose),
// so both enforce exactly the same behaviour:
//   - only valid PUBLISHED scheme versions are stored;
//   - a published version is immutable (identical republish = no-op,
//     different content = 409 SCHEME_VERSION_CONFLICT);
//   - a cycle references one published version for life (409 CYCLE_CONFLICT);
//   - cycle status moves UPCOMING -> OPEN -> CLOSED only.

import { CYCLE_STATUSES, SCHEME_STATUSES } from './schemes.constants.js';
import { SchemeError } from './schemes.errors.js';
import { canonicalJson, computeConfigHash } from './rules/configHash.js';
import { validateCycleConfig, validateSchemeConfig } from './rules/schemeConfigSchema.js';

const CYCLE_TRANSITIONS = Object.freeze({
  [CYCLE_STATUSES.UPCOMING]: [CYCLE_STATUSES.OPEN],
  [CYCLE_STATUSES.OPEN]: [CYCLE_STATUSES.CLOSED],
  [CYCLE_STATUSES.CLOSED]: [],
});

// Fields a stored scheme version may contain (everything else is storage metadata).
export const SCHEME_CONTENT_FIELDS = Object.freeze([
  'code', 'name', 'version', 'status', 'demoLabel', 'description', 'rules', 'documentRequirements', 'meritStrategy',
]);
export const CYCLE_CONTENT_FIELDS = Object.freeze([
  'id', 'schemeCode', 'schemeVersion', 'year', 'status', 'opensOn', 'closesOn', 'ageAsOfDate', 'quota',
]);

const toFields = (errors) => Object.fromEntries(errors.map((e) => [e.path || 'body', e.message]));

export const schemeKey = (code, version) => `${code}@${version}`;

/** Validates a scheme version for storage; returns its configHash. */
export function assertPublishable(scheme) {
  const { valid, errors } = validateSchemeConfig(scheme);
  if (!valid) throw new SchemeError(400, 'INVALID_SCHEME_CONFIG', 'Scheme configuration is invalid', toFields(errors));
  if (scheme.status !== SCHEME_STATUSES.PUBLISHED) {
    throw new SchemeError(400, 'INVALID_SCHEME_CONFIG', 'Scheme configuration is invalid', { status: 'Only PUBLISHED versions can be stored' });
  }
  return computeConfigHash(pickSchemeContent(scheme));
}

/** Decides what to do when a version with the same code+version may already exist. */
export function resolveRepublish(existing, configHash, key) {
  if (!existing) return { created: true, configHash };
  if (computeConfigHash(pickSchemeContent(existing)) === configHash) return { created: false, configHash };
  throw new SchemeError(
    409,
    'SCHEME_VERSION_CONFLICT',
    `Scheme ${key} is already published with different content; publish a new version for a new cycle`,
  );
}

/** Validates a cycle against the published versions it may reference. */
export function assertCycleValid(cycle, publishedVersions) {
  const { valid, errors } = validateCycleConfig(cycle, publishedVersions);
  if (!valid) throw new SchemeError(400, 'INVALID_CYCLE_CONFIG', 'Cycle configuration is invalid', toFields(errors));
}

// Status is operational state, so re-seeding a cycle that has since opened/closed is not a conflict.
const cycleIdentity = (cycle) => {
  const rest = pickCycleContent(cycle);
  delete rest.status;
  return canonicalJson(rest);
};

export function resolveRecreate(existing, cycle) {
  if (!existing) return { created: true };
  if (cycleIdentity(existing) === cycleIdentity(cycle)) return { created: false };
  throw new SchemeError(409, 'CYCLE_CONFLICT', `Cycle ${cycle.id} already exists with a different configuration`);
}

export function assertCycleTransition(cycle, status) {
  if (!CYCLE_TRANSITIONS[cycle.status]?.includes(status)) {
    throw new SchemeError(409, 'INVALID_CYCLE_TRANSITION', `Cycle ${cycle.id} cannot move from ${cycle.status} to ${String(status)}`);
  }
}

const pick = (source, fields) =>
  Object.fromEntries(fields.filter((f) => source[f] !== undefined).map((f) => [f, source[f]]));

export const pickSchemeContent = (scheme) => pick(scheme, SCHEME_CONTENT_FIELDS);
export const pickCycleContent = (cycle) => pick(cycle, CYCLE_CONTENT_FIELDS);
