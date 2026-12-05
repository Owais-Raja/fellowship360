// Rule source registry for the AI snapshot (M4) and the lead's readRuleChecks
// tool: stable check IDs with their configured rule text. Outcomes are never
// included here; they come only from evaluateEligibility.

import { RuleValidationError } from '../schemes.errors.js';
import { computeConfigHash } from './configHash.js';
import { validateRule } from './ruleSchema.js';
import { deepFreeze } from '../utils/deepFreeze.js';

const GROUP_TEXT = {
  all: 'All of the following conditions must pass.',
  any: 'At least one of the following conditions must pass.',
};

/**
 * @returns {Readonly<{ schemeCode: string, schemeVersion: string, configHash: string, checks: object[] }>}
 *   checks are depth-first: groups { checkId, parentId, kind: 'GROUP', type, sourceText }
 *   and conditions { checkId, parentId, kind: 'CONDITION', field, operator, expected, sourceText }.
 */
export function buildRuleSourceRegistry(scheme) {
  const validation = validateRule(scheme.rules);
  if (!validation.valid) throw new RuleValidationError(validation.errors);

  const checks = [];
  const visit = (node, parentId) => {
    const type = Object.hasOwn(node, 'all') ? 'all' : Object.hasOwn(node, 'any') ? 'any' : null;
    if (type) {
      checks.push({ checkId: node.id, parentId, kind: 'GROUP', type, sourceText: GROUP_TEXT[type] });
      node[type].forEach((child) => visit(child, node.id));
      return;
    }
    checks.push({
      checkId: node.id,
      parentId,
      kind: 'CONDITION',
      field: node.field,
      operator: node.op,
      expected: node.op === 'exists' ? null : Array.isArray(node.value) ? [...node.value] : node.value,
      sourceText: node.source.text,
    });
  };
  visit(scheme.rules, null);

  return deepFreeze({
    schemeCode: scheme.code,
    schemeVersion: scheme.version,
    configHash: computeConfigHash(scheme),
    checks,
  });
}
