// Structural validation for scheme versions and application cycles.
// Plain JS for now; to be replaced/backed by Mongoose + Zod schemas once the
// lead's scaffold provides those dependencies.

import {
  CYCLE_STATUSES,
  DOCUMENT_TYPES,
  MERIT_INPUT_SOURCES,
  MERIT_SORT_DIRECTIONS,
  MERIT_TIE_METHODS,
  RULE_FIELD_PATHS,
  SCHEME_STATUSES,
} from '../schemes.constants.js';
import { validateRule } from './ruleSchema.js';

const SCHEME_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,19}$/;
const VERSION_PATTERN = /^[a-z0-9][a-z0-9.-]{0,31}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isNonEmptyString = (v) => typeof v === 'string' && v.trim() !== '';
const isIsoDate = (v) => typeof v === 'string' && ISO_DATE_PATTERN.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/**
 * @returns {{ valid: boolean, errors: { path: string, message: string }[] }}
 */
export function validateSchemeConfig(scheme) {
  const errors = [];
  const fail = (path, message) => errors.push({ path, message });

  if (scheme === null || typeof scheme !== 'object') {
    return { valid: false, errors: [{ path: '', message: 'scheme must be an object' }] };
  }

  if (!SCHEME_CODE_PATTERN.test(scheme.code ?? '')) fail('code', 'code must be upper-case, e.g. "NFST"');
  if (!isNonEmptyString(scheme.name)) fail('name', 'name is required');
  if (!VERSION_PATTERN.test(scheme.version ?? '')) fail('version', 'version must be lower-case, e.g. "demo-v1"');
  if (!Object.values(SCHEME_STATUSES).includes(scheme.status)) fail('status', 'invalid scheme status');
  if (!isNonEmptyString(scheme.demoLabel)) fail('demoLabel', 'demoLabel is required');

  const ruleResult = validateRule(scheme.rules);
  errors.push(...ruleResult.errors);

  if (!Array.isArray(scheme.documentRequirements) || scheme.documentRequirements.length === 0) {
    fail('documentRequirements', 'at least one document requirement is required');
  } else {
    const seen = new Set();
    scheme.documentRequirements.forEach((req, i) => {
      const p = `documentRequirements[${i}]`;
      if (!DOCUMENT_TYPES.includes(req?.type)) fail(`${p}.type`, `unknown document type "${String(req?.type)}"`);
      if (seen.has(req?.type)) fail(`${p}.type`, `duplicate document type "${req.type}"`);
      seen.add(req?.type);
      if (!isNonEmptyString(req?.label)) fail(`${p}.label`, 'label is required');
      if (typeof req?.required !== 'boolean') fail(`${p}.required`, 'required must be boolean');
    });
  }

  const merit = scheme.meritStrategy;
  if (merit === null || typeof merit !== 'object') {
    fail('meritStrategy', 'meritStrategy is required');
  } else {
    if (!isNonEmptyString(merit.id)) fail('meritStrategy.id', 'id is required');
    if (!MERIT_TIE_METHODS.includes(merit.tieMethod)) fail('meritStrategy.tieMethod', 'unsupported tie method');
    if (!MERIT_INPUT_SOURCES.includes(merit.inputSource)) fail('meritStrategy.inputSource', 'unsupported input source');
    if (!Array.isArray(merit.sortKeys) || merit.sortKeys.length === 0) {
      fail('meritStrategy.sortKeys', 'at least one sort key is required');
    } else {
      merit.sortKeys.forEach((key, i) => {
        const p = `meritStrategy.sortKeys[${i}]`;
        if (!RULE_FIELD_PATHS.includes(key?.field)) fail(`${p}.field`, `field "${String(key?.field)}" is not allowed`);
        if (!MERIT_SORT_DIRECTIONS.includes(key?.direction)) fail(`${p}.direction`, 'direction must be ASC or DESC');
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * @param {object} cycle
 * @param {{ code: string, version: string }[] | null} [knownSchemes] published scheme versions the cycle may
 *   reference; null skips the reference check, an empty array means none exist
 */
export function validateCycleConfig(cycle, knownSchemes = null) {
  const errors = [];
  const fail = (path, message) => errors.push({ path, message });

  if (cycle === null || typeof cycle !== 'object') {
    return { valid: false, errors: [{ path: '', message: 'cycle must be an object' }] };
  }

  if (!isNonEmptyString(cycle.id)) fail('id', 'id is required');
  if (!SCHEME_CODE_PATTERN.test(cycle.schemeCode ?? '')) fail('schemeCode', 'invalid scheme code');
  if (!VERSION_PATTERN.test(cycle.schemeVersion ?? '')) fail('schemeVersion', 'invalid scheme version');
  if (!Number.isInteger(cycle.year)) fail('year', 'year must be an integer');
  if (!Object.values(CYCLE_STATUSES).includes(cycle.status)) fail('status', 'invalid cycle status');
  for (const key of ['opensOn', 'closesOn', 'ageAsOfDate']) {
    if (!isIsoDate(cycle[key])) fail(key, `${key} must be an ISO date (YYYY-MM-DD)`);
  }
  if (isIsoDate(cycle.opensOn) && isIsoDate(cycle.closesOn) && cycle.opensOn > cycle.closesOn) {
    fail('closesOn', 'closesOn must not be before opensOn');
  }

  if (Array.isArray(knownSchemes)) {
    const match = knownSchemes.some((s) => s.code === cycle.schemeCode && s.version === cycle.schemeVersion);
    if (!match) fail('schemeVersion', `no scheme ${cycle.schemeCode}@${cycle.schemeVersion}`);
  }

  return { valid: errors.length === 0, errors };
}
