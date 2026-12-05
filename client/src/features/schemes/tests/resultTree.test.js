import { describe, expect, it } from 'vitest';
import { blockingChecks, buildResultTree, countBlocking } from '../resultTree.js';
import fixtures from '../mocks/schemeFixtures.json';

const { exampleFail, exampleUnknown, examplePass } = fixtures.evaluations;
const nosRules = fixtures.details.NOS.rules;
const ids = (node) => (node.kind === 'GROUP' ? [node.checkId, node.children.map(ids)] : node.checkId);

describe('buildResultTree', () => {
  it('follows the configured rule order when rules are given', () => {
    const tree = buildResultTree(exampleUnknown.data, nosRules);
    expect(ids(tree)).toEqual(['NOS.ROOT', [
      'NOS.CATEGORY', 'NOS.INCOME_MAX', 'NOS.QUALIFYING_PERCENT_MIN',
      ['NOS.AGE_LIMIT', [['NOS.AGE_MASTERS', ['NOS.AGE_MASTERS.LEVEL', 'NOS.AGE_MASTERS.MAX']], ['NOS.AGE_PHD', ['NOS.AGE_PHD.LEVEL', 'NOS.AGE_PHD.MAX']]]],
      'NOS.QS_RANK_MAX',
    ]]);
  });

  it('falls back to parent links (conditions before sub-groups) without rules or with mismatched rules', () => {
    const expected = ['NOS.ROOT', [
      'NOS.CATEGORY', 'NOS.INCOME_MAX', 'NOS.QUALIFYING_PERCENT_MIN', 'NOS.QS_RANK_MAX',
      ['NOS.AGE_LIMIT', [['NOS.AGE_MASTERS', ['NOS.AGE_MASTERS.LEVEL', 'NOS.AGE_MASTERS.MAX']], ['NOS.AGE_PHD', ['NOS.AGE_PHD.LEVEL', 'NOS.AGE_PHD.MAX']]]],
    ]];
    expect(ids(buildResultTree(exampleUnknown.data))).toEqual(expected);
    expect(ids(buildResultTree(exampleUnknown.data, fixtures.details.NFST.rules))).toEqual(expected);
  });

  it('copies outcomes unchanged and does not mutate the result', () => {
    const data = structuredClone(exampleUnknown.data);
    const before = JSON.stringify(data);
    const tree = buildResultTree(data, nosRules);
    expect(JSON.stringify(data)).toBe(before);
    expect(tree.outcome).toBe('UNKNOWN');
  });

  it('returns null for an empty or malformed result', () => {
    expect(buildResultTree(null)).toBeNull();
    expect(buildResultTree({ groups: [], checks: [] })).toBeNull();
  });
});

describe('relevance', () => {
  it('UNKNOWN example: only the missing income blocks; the unneeded Ph.D. option is marked', () => {
    const tree = buildResultTree(exampleUnknown.data, nosRules);
    expect(blockingChecks(tree).map((c) => c.checkId)).toEqual(['NOS.INCOME_MAX']);
    expect(countBlocking(tree)).toEqual({ notMet: 0, notChecked: 1 });
    const age = tree.children.find((c) => c.checkId === 'NOS.AGE_LIMIT');
    const [masters, phd] = age.children;
    expect([masters.notNeeded, phd.notNeeded]).toEqual([false, true]);
    expect(phd.children.every((c) => !c.relevant)).toBe(true);
  });

  it('FAIL and PASS examples', () => {
    expect(blockingChecks(buildResultTree(exampleFail.data)).map((c) => c.checkId)).toEqual(['NFST.FULL_TIME']);
    expect(blockingChecks(buildResultTree(examplePass.data))).toEqual([]);
  });

  it('a failed "any" group surfaces the failing part of every option', () => {
    // NOS Master's applicant aged 33: neither age option is met.
    const result = {
      groups: [
        { checkId: 'R', type: 'all', parentId: null, outcome: 'FAIL' },
        { checkId: 'AGE', type: 'any', parentId: 'R', outcome: 'FAIL' },
        { checkId: 'M', type: 'all', parentId: 'AGE', outcome: 'FAIL' },
        { checkId: 'P', type: 'all', parentId: 'AGE', outcome: 'FAIL' },
      ],
      checks: [
        { checkId: 'INC', parentId: 'R', outcome: 'PASS' },
        { checkId: 'M.LEVEL', parentId: 'M', outcome: 'PASS' },
        { checkId: 'M.MAX', parentId: 'M', outcome: 'FAIL' },
        { checkId: 'P.LEVEL', parentId: 'P', outcome: 'FAIL' },
        { checkId: 'P.MAX', parentId: 'P', outcome: 'PASS' },
      ],
    };
    const tree = buildResultTree(result);
    expect(blockingChecks(tree).map((c) => c.checkId)).toEqual(['M.MAX', 'P.LEVEL']);
    expect(countBlocking(tree)).toEqual({ notMet: 2, notChecked: 0 });
  });
});
