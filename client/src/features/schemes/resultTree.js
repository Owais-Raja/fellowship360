// Rebuilds the rule tree from an evaluation result (groups[] and checks[]
// linked by parentId) and marks which checks matter for the outcome.
// Display-only: outcomes are copied from the result, never recalculated.

const OUTCOME_ORDER = ['PASS', 'FAIL', 'UNKNOWN'];

function ruleChildren(node) {
  if (Array.isArray(node?.all)) return node.all;
  if (Array.isArray(node?.any)) return node.any;
  return null;
}

/**
 * @param {object} result evaluation result
 * @param {object} [rules] the scheme's rule tree; when given, children follow
 *   the configured rule order exactly. Without it, conditions come before
 *   sub-groups within each group.
 * @returns {object|null} root node: groups { kind: 'GROUP', checkId, type, outcome, children },
 *   conditions { kind: 'CONDITION', ...check }; each node has `relevant` and `notNeeded`.
 */
export function buildResultTree(result, rules) {
  const groups = result?.groups ?? [];
  const checks = result?.checks ?? [];
  const nodes = new Map();
  for (const g of groups) nodes.set(g.checkId, { kind: 'GROUP', checkId: g.checkId, type: g.type, outcome: g.outcome, parentId: g.parentId, children: [] });
  for (const c of checks) nodes.set(c.checkId, { kind: 'CONDITION', ...c });

  const root = groups.find((g) => g.parentId === null);
  if (!root) return null;

  const fromRules = (ruleNode) => {
    const node = nodes.get(ruleNode?.id);
    if (!node) return null;
    const kids = ruleChildren(ruleNode);
    if (node.kind === 'GROUP' && kids) {
      node.children = kids.map(fromRules);
      if (node.children.some((c) => c === null)) return null;
    }
    return node;
  };

  let tree = rules ? fromRules(rules) : null;
  if (!tree || tree.checkId !== root.checkId) {
    // Fallback (or rules from a different version): link by parentId.
    for (const node of nodes.values()) if (node.kind === 'GROUP') node.children = [];
    for (const c of checks) nodes.get(c.parentId)?.children.push(nodes.get(c.checkId));
    for (const g of groups) if (g.parentId !== null) nodes.get(g.parentId)?.children.push(nodes.get(g.checkId));
    tree = nodes.get(root.checkId);
  }

  const mark = (node, parent) => {
    const parentRelevant = parent ? parent.relevant : true;
    node.relevant = parentRelevant && node.outcome !== 'PASS';
    // An option inside an "any" group that already passed does not affect the outcome.
    node.notNeeded = Boolean(parent && parent.type === 'any' && parent.outcome === 'PASS' && node.outcome !== 'PASS');
    if (node.kind === 'GROUP') node.children.forEach((child) => mark(child, node));
  };
  mark(tree, null);
  return tree;
}

/** Conditions whose outcome affects the overall result (not met / not checked), in tree order. */
export function blockingChecks(tree) {
  const out = [];
  const walk = (node) => {
    if (!node) return;
    if (node.kind === 'CONDITION') {
      if (node.relevant) out.push(node);
      return;
    }
    node.children.forEach(walk);
  };
  walk(tree);
  return out;
}

export function countBlocking(tree) {
  const blocking = blockingChecks(tree);
  return {
    notMet: blocking.filter((c) => c.outcome === 'FAIL').length,
    notChecked: blocking.filter((c) => c.outcome === 'UNKNOWN').length,
  };
}

export const isKnownOutcome = (outcome) => OUTCOME_ORDER.includes(outcome);
