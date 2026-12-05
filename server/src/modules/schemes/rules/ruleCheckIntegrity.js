// Guards the boundary between the deterministic evaluator and AI output.
// The AI report's `ruleChecks` must be copied from an evaluation result
// (toRuleCheckSummaries), never taken from the model. Any report that claims
// different outcomes or unknown checks can be detected and rejected with
// findRuleCheckDiscrepancies before it is cached or shown.

import { deepFreeze } from '../utils/deepFreeze.js';

/**
 * Backend-authored rule check list for the AI report contract:
 * [{ checkId, outcome }], groups and conditions in evaluation order, plus the
 * overall outcome as a separate field.
 */
export function toRuleCheckSummaries(evaluation) {
  const byOrder = [...evaluation.groups, ...evaluation.checks];
  return deepFreeze({
    schemeCode: evaluation.schemeCode,
    schemeVersion: evaluation.schemeVersion,
    outcome: evaluation.outcome,
    ruleChecks: byOrder.map(({ checkId, outcome }) => ({ checkId, outcome })),
  });
}

/**
 * Compares claimed rule checks (e.g. inside an AI report) with the evaluator's
 * result. Returns an empty array only when every claim matches exactly.
 *
 * @param {unknown} claimed array of { checkId, outcome }
 * @param {object} evaluation result of evaluateEligibility
 * @param {{ requireAll?: boolean }} [options] requireAll: every evaluated check must be present
 * @returns {{ checkId: string | null, issue: 'MALFORMED' | 'UNKNOWN_CHECK' | 'DUPLICATE_CHECK' | 'OUTCOME_MISMATCH' | 'MISSING_CHECK', claimed?: unknown, actual?: string }[]}
 */
export function findRuleCheckDiscrepancies(claimed, evaluation, { requireAll = true } = {}) {
  const actual = new Map([...evaluation.groups, ...evaluation.checks].map((c) => [c.checkId, c.outcome]));
  if (!Array.isArray(claimed)) return [{ checkId: null, issue: 'MALFORMED', claimed }];

  const issues = [];
  const seen = new Set();
  for (const entry of claimed) {
    const checkId = entry !== null && typeof entry === 'object' ? entry.checkId : undefined;
    if (typeof checkId !== 'string') {
      issues.push({ checkId: null, issue: 'MALFORMED', claimed: entry });
      continue;
    }
    if (!actual.has(checkId)) {
      issues.push({ checkId, issue: 'UNKNOWN_CHECK', claimed: entry.outcome });
      continue;
    }
    if (seen.has(checkId)) issues.push({ checkId, issue: 'DUPLICATE_CHECK', claimed: entry.outcome });
    seen.add(checkId);
    if (entry.outcome !== actual.get(checkId)) {
      issues.push({ checkId, issue: 'OUTCOME_MISMATCH', claimed: entry.outcome, actual: actual.get(checkId) });
    }
  }
  if (requireAll) {
    for (const [checkId, outcome] of actual) {
      if (!seen.has(checkId)) issues.push({ checkId, issue: 'MISSING_CHECK', actual: outcome });
    }
  }
  return issues;
}
