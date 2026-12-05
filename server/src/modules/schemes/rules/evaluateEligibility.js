// Public eligibility entry point for M3 (submission preview) and M5
// (scrutiny on officer-confirmed inputs). One engine for both.

import { EVALUATION_INPUT_SOURCES } from '../schemes.constants.js';
import { SchemeError } from '../schemes.errors.js';
import { deriveInputs } from './deriveInputs.js';
import { evaluateRule } from './evaluateRule.js';

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/**
 * @param {object} params
 * @param {object} params.scheme published scheme version (code, version, rules, demoLabel)
 * @param {object} params.cycle cycle that references that exact version (id, schemeCode, schemeVersion, ageAsOfDate)
 * @param {object} params.inputs { profile, academics, admission }; any client `derived` is ignored and recomputed
 * @param {'DECLARED'|'OFFICER_CONFIRMED'} params.inputSource
 * @param {() => Date} [params.now] clock for evaluatedAt only; never affects outcomes
 * @returns {Readonly<object>} deeply frozen result: callers (including AI code) cannot alter outcomes
 */
export function evaluateEligibility({ scheme, cycle, inputs, inputSource, now = () => new Date() }) {
  if (!Object.values(EVALUATION_INPUT_SOURCES).includes(inputSource)) {
    throw new TypeError(`inputSource must be one of ${Object.values(EVALUATION_INPUT_SOURCES).join(', ')}`);
  }
  if (!scheme || !cycle || cycle.schemeCode !== scheme.code || cycle.schemeVersion !== scheme.version) {
    throw new SchemeError(500, 'SCHEME_CYCLE_MISMATCH', 'Scheme configuration does not match the cycle');
  }

  const base = inputs !== null && typeof inputs === 'object' && !Array.isArray(inputs) ? inputs : {};
  const derived = deriveInputs(base, cycle);
  const { outcome, groups, checks } = evaluateRule(scheme.rules, { ...base, derived });

  return deepFreeze({
    schemeCode: scheme.code,
    schemeVersion: scheme.version,
    cycleId: cycle.id,
    ageAsOfDate: cycle.ageAsOfDate,
    inputSource,
    outcome,
    derived,
    demoLabel: scheme.demoLabel,
    evaluatedAt: now().toISOString(),
    groups,
    checks,
  });
}
