// Deterministic evaluator for the eligibility rule DSL. No eval, no dynamic
// code: field paths are pre-validated and read via own-property lookups only.

import { CHECK_REASONS, ELIGIBILITY_OUTCOMES } from '../schemes.constants.js';
import { RuleValidationError } from '../schemes.errors.js';
import { validateRule } from './ruleSchema.js';

const { PASS, FAIL, UNKNOWN } = ELIGIBILITY_OUTCOMES;

const isObjectLike = (v) => v !== null && typeof v === 'object';
const isPrimitive = (v) =>
  typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));

/**
 * "Missing" means absent, null, NaN, a blank string, or an empty array/object.
 * Zero and false are present.
 */
export function isMissing(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'number') return Number.isNaN(value);
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (isObjectLike(value)) return Object.keys(value).length === 0;
  return false;
}

/** Reads a dotted path using own properties only (never the prototype chain). */
export function readFieldValue(inputs, path) {
  let current = inputs;
  for (const segment of path.split('.')) {
    if (!isObjectLike(current) || Array.isArray(current) || !Object.hasOwn(current, segment)) return undefined;
    current = current[segment];
  }
  return current;
}

const toEvidenceValue = (v) => (isPrimitive(v) ? v : null);

export function combineAll(outcomes) {
  if (outcomes.includes(FAIL)) return FAIL;
  if (outcomes.includes(UNKNOWN)) return UNKNOWN;
  return PASS;
}

export function combineAny(outcomes) {
  if (outcomes.includes(PASS)) return PASS;
  if (outcomes.includes(UNKNOWN)) return UNKNOWN;
  return FAIL;
}

function evaluateCondition(node, inputs) {
  const actual = readFieldValue(inputs, node.field);
  const missing = isMissing(actual);
  const result = (outcome, reason = null) => ({
    checkId: node.id,
    field: node.field,
    operator: node.op,
    expected: node.op === 'exists' ? null : Array.isArray(node.value) ? [...node.value] : node.value,
    actual: toEvidenceValue(actual),
    outcome,
    reason,
    source: node.source.text,
  });

  if (node.op === 'exists') return missing ? result(FAIL, CHECK_REASONS.MISSING_INPUT) : result(PASS);
  if (missing) return result(UNKNOWN, CHECK_REASONS.MISSING_INPUT);

  switch (node.op) {
    case 'equals':
      if (!isPrimitive(actual) || typeof actual !== typeof node.value) return result(UNKNOWN, CHECK_REASONS.INVALID_TYPE);
      return result(actual === node.value ? PASS : FAIL);
    case 'gte':
    case 'lte':
      if (typeof actual !== 'number' || !Number.isFinite(actual)) return result(UNKNOWN, CHECK_REASONS.INVALID_TYPE);
      return result((node.op === 'gte' ? actual >= node.value : actual <= node.value) ? PASS : FAIL);
    case 'in':
      if (!isPrimitive(actual) || !node.value.some((v) => typeof v === typeof actual)) {
        return result(UNKNOWN, CHECK_REASONS.INVALID_TYPE);
      }
      return result(node.value.includes(actual) ? PASS : FAIL);
    default:
      // Unreachable: validateRule rejects unknown operators first.
      throw new RuleValidationError([{ path: node.id, message: `unsupported operator "${node.op}"` }]);
  }
}

/**
 * Evaluates a rule tree against inputs. Every node is evaluated (no
 * short-circuit) so the full evidence list is always returned.
 *
 * @returns {{ outcome: string, groups: object[], checks: object[] }}
 *   groups/checks are in depth-first order with parentId links.
 * @throws {RuleValidationError} when the rule tree is malformed.
 */
export function evaluateRule(rule, inputs, options) {
  const validation = validateRule(rule, options);
  if (!validation.valid) throw new RuleValidationError(validation.errors);

  const groups = [];
  const checks = [];

  const visit = (node, parentId) => {
    if (Object.hasOwn(node, 'all') || Object.hasOwn(node, 'any')) {
      const type = Object.hasOwn(node, 'all') ? 'all' : 'any';
      const entry = { checkId: node.id, type, parentId, outcome: null };
      groups.push(entry);
      const childOutcomes = node[type].map((child) => visit(child, node.id));
      entry.outcome = type === 'all' ? combineAll(childOutcomes) : combineAny(childOutcomes);
      return entry.outcome;
    }
    const check = { ...evaluateCondition(node, inputs), parentId };
    checks.push(check);
    return check.outcome;
  };

  const outcome = visit(rule, null);
  return { outcome, groups, checks };
}
