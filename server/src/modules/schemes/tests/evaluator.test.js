import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { evaluateRule, combineAll, combineAny, isMissing, readFieldValue } from '../rules/evaluateRule.js';
import { ageInYears, parseIsoDate } from '../rules/deriveInputs.js';
import { evaluateEligibility } from '../rules/evaluateEligibility.js';
import { loadDemoFixtures } from '../schemes.repository.fixtures.js';
import { RuleValidationError, SchemeError } from '../schemes.errors.js';

const ALLOWED = { allowedFields: ['a.n', 'a.s', 'a.b', 'a.x', 'derived.ageYears'] };
const cond = (id, field, op, value) => ({
  id, field, op, ...(op === 'exists' ? {} : { value }), source: { text: `${id} rule` },
});
const evalOne = (node, inputs) => evaluateRule(node, inputs, ALLOWED);
const outcomeOf = (node, inputs) => evalOne(node, inputs).outcome;

describe('operators', () => {
  it('gte/lte are inclusive at the boundary', () => {
    assert.equal(outcomeOf(cond('T.GTE', 'a.n', 'gte', 55), { a: { n: 55 } }), 'PASS');
    assert.equal(outcomeOf(cond('T.GTE', 'a.n', 'gte', 55), { a: { n: 54.99 } }), 'FAIL');
    assert.equal(outcomeOf(cond('T.LTE', 'a.n', 'lte', 600000), { a: { n: 600000 } }), 'PASS');
    assert.equal(outcomeOf(cond('T.LTE', 'a.n', 'lte', 600000), { a: { n: 600001 } }), 'FAIL');
  });

  it('equals is strict and case-sensitive', () => {
    assert.equal(outcomeOf(cond('T.EQ', 'a.s', 'equals', 'ST'), { a: { s: 'ST' } }), 'PASS');
    assert.equal(outcomeOf(cond('T.EQ', 'a.s', 'equals', 'ST'), { a: { s: 'st' } }), 'FAIL');
    assert.equal(outcomeOf(cond('T.EQ', 'a.b', 'equals', false), { a: { b: false } }), 'PASS');
    assert.equal(outcomeOf(cond('T.EQ', 'a.n', 'equals', 0), { a: { n: 0 } }), 'PASS');
  });

  it('in matches membership', () => {
    const node = cond('T.IN', 'a.s', 'in', ['ST', 'PVTG']);
    assert.equal(outcomeOf(node, { a: { s: 'PVTG' } }), 'PASS');
    assert.equal(outcomeOf(node, { a: { s: 'SC' } }), 'FAIL');
  });

  it('exists treats zero and false as present', () => {
    const node = cond('T.EX', 'a.x', 'exists');
    for (const x of [0, false, 'text', 12.5]) assert.equal(outcomeOf(node, { a: { x } }), 'PASS', String(x));
    for (const x of [undefined, null, '', '   ', [], {}, Number.NaN]) {
      const r = evalOne(node, { a: { x } });
      assert.equal(r.outcome, 'FAIL', String(x));
      assert.equal(r.checks[0].reason, 'MISSING_INPUT');
    }
    assert.equal(outcomeOf(node, {}), 'FAIL');
  });
});

describe('missing and type-invalid inputs', () => {
  const comparisons = [
    cond('T.EQ', 'a.n', 'equals', 1),
    cond('T.GTE', 'a.n', 'gte', 1),
    cond('T.LTE', 'a.n', 'lte', 1),
    cond('T.IN', 'a.n', 'in', [1, 2]),
  ];

  it('missing comparison input is UNKNOWN with MISSING_INPUT', () => {
    for (const node of comparisons) {
      for (const inputs of [{}, { a: {} }, { a: { n: null } }, { a: { n: '' } }, { a: null }, null, undefined]) {
        const r = evalOne(node, inputs);
        assert.equal(r.outcome, 'UNKNOWN', `${node.id} ${JSON.stringify(inputs)}`);
        assert.equal(r.checks[0].reason, 'MISSING_INPUT');
        // Evidence shows what was supplied: null when absent, the blank string when blank.
        assert.equal(r.checks[0].actual, inputs?.a?.n === '' ? '' : null);
      }
    }
  });

  it('wrong-type input is UNKNOWN with INVALID_TYPE (no string-to-number coercion)', () => {
    for (const node of comparisons) {
      for (const n of ['55', true, [1], { v: 1 }]) {
        const r = evalOne(node, { a: { n } });
        assert.equal(r.outcome, 'UNKNOWN', `${node.id} ${JSON.stringify(n)}`);
        assert.equal(r.checks[0].reason, 'INVALID_TYPE');
      }
    }
    assert.equal(outcomeOf(cond('T.GTE', 'a.n', 'gte', 1), { a: { n: Number.POSITIVE_INFINITY } }), 'UNKNOWN');
  });

  it('never reads inherited or prototype properties', () => {
    const inherited = Object.create({ n: 99 });
    assert.equal(outcomeOf(cond('T.GTE', 'a.n', 'gte', 1), { a: inherited }), 'UNKNOWN');
    assert.equal(readFieldValue({ a: { n: 1 } }, 'a.toString'), undefined);
    assert.equal(readFieldValue({ a: [5] }, 'a.length'), undefined);
  });

  it('isMissing classification', () => {
    assert.equal(isMissing(0), false);
    assert.equal(isMissing(false), false);
    assert.equal(isMissing(' '), true);
  });
});

describe('group semantics', () => {
  const P = cond('T.P', 'a.n', 'gte', 0);       // PASS when n >= 0
  const F = cond('T.F', 'a.n', 'lte', -1);      // FAIL when n >= 0
  const U = cond('T.U', 'a.s', 'equals', 'x');  // UNKNOWN: a.s missing
  const inputs = { a: { n: 1 } };
  const group = (type, ...children) => ({ id: 'T.G', [type]: children.map((c, i) => ({ ...c, id: `${c.id}${i}` })) });

  const table = [
    ['all', [P, P], 'PASS'], ['all', [P, F], 'FAIL'], ['all', [P, U], 'UNKNOWN'], ['all', [U, F], 'FAIL'],
    ['any', [F, F], 'FAIL'], ['any', [F, P], 'PASS'], ['any', [F, U], 'UNKNOWN'], ['any', [U, P], 'PASS'],
  ];
  for (const [type, children, expected] of table) {
    it(`${type}(${children.map((c) => c.id.slice(2)).join(',')}) -> ${expected}`, () => {
      assert.equal(outcomeOf(group(type, ...children), inputs), expected);
    });
  }

  it('combinators match the specification directly', () => {
    assert.equal(combineAll(['PASS', 'UNKNOWN', 'FAIL']), 'FAIL');
    assert.equal(combineAny(['FAIL', 'UNKNOWN', 'PASS']), 'PASS');
  });

  it('evaluates nested groups and reports every node with parent links (no short-circuit)', () => {
    const rule = {
      id: 'T.ROOT',
      all: [
        { ...F, id: 'T.FIRST' },
        { id: 'T.INNER', any: [{ ...U, id: 'T.U1' }, { ...P, id: 'T.P1' }] },
      ],
    };
    const r = evalOne(rule, inputs);
    assert.equal(r.outcome, 'FAIL');
    assert.deepEqual(r.groups.map((g) => [g.checkId, g.parentId, g.outcome]), [
      ['T.ROOT', null, 'FAIL'], ['T.INNER', 'T.ROOT', 'PASS'],
    ]);
    assert.deepEqual(r.checks.map((c) => [c.checkId, c.parentId, c.outcome]), [
      ['T.FIRST', 'T.ROOT', 'FAIL'], ['T.U1', 'T.INNER', 'UNKNOWN'], ['T.P1', 'T.INNER', 'PASS'],
    ]);
  });

  it('throws RuleValidationError for malformed rules instead of evaluating', () => {
    assert.throws(() => evaluateRule({ id: 'T.ROOT', all: [] }, {}), RuleValidationError);
    assert.throws(() => evaluateRule(cond('T.X', '__proto__', 'exists'), {}), RuleValidationError);
    assert.throws(() => evaluateRule({ ...P, op: 'regex' }, {}), RuleValidationError);
  });
});

describe('derived age', () => {
  it('counts completed years at the fixed date, birthday inclusive', () => {
    assert.equal(ageInYears('1994-04-01', '2027-04-01'), 33);
    assert.equal(ageInYears('1994-04-02', '2027-04-01'), 32);
    assert.equal(ageInYears('2000-02-29', '2027-02-28'), 26);
    assert.equal(ageInYears('2000-02-29', '2027-03-01'), 27);
  });

  it('rejects invalid or future dates', () => {
    assert.equal(parseIsoDate('2023-02-30'), null);
    assert.equal(ageInYears('15/03/1999', '2027-04-01'), null);
    assert.equal(ageInYears('2030-01-01', '2027-04-01'), null);
    assert.equal(ageInYears(undefined, '2027-04-01'), null);
  });
});

describe('evaluateEligibility with demo schemes', () => {
  const { schemes, cycles } = loadDemoFixtures();
  const [nfst, nos] = schemes;
  const [nfstCycle, nosCycle] = cycles;
  const fixedNow = () => new Date('2026-12-05T10:00:00.000Z');

  const nosInputs = (overrides = {}) => ({
    profile: { category: 'ST', dateOfBirth: '1994-04-02', familyIncome: 600000, ...overrides.profile },
    academics: { qualifyingPercent: 55, ...overrides.academics },
    admission: { programLevel: 'MASTERS', institutionQsRank: 1000, ...overrides.admission },
  });
  const nosOutcome = (o) =>
    evaluateEligibility({ scheme: nos, cycle: nosCycle, inputs: nosInputs(o), inputSource: 'DECLARED' }).outcome;

  it('NOS passes exactly at every boundary', () => {
    // age 32 on 2027-04-01, income 600000, 55%, rank 1000
    assert.equal(nosOutcome(), 'PASS');
  });

  it('NOS fails just past each boundary', () => {
    assert.equal(nosOutcome({ profile: { familyIncome: 600001 } }), 'FAIL');
    assert.equal(nosOutcome({ academics: { qualifyingPercent: 54.9 } }), 'FAIL');
    assert.equal(nosOutcome({ admission: { institutionQsRank: 1001 } }), 'FAIL');
    assert.equal(nosOutcome({ profile: { dateOfBirth: '1994-04-01' } }), 'FAIL'); // 33, Master's
  });

  it('NOS age limit depends on programme level', () => {
    assert.equal(nosOutcome({ profile: { dateOfBirth: '1991-04-02' }, admission: { programLevel: 'PHD' } }), 'PASS'); // 35
    assert.equal(nosOutcome({ profile: { dateOfBirth: '1991-04-01' }, admission: { programLevel: 'PHD' } }), 'FAIL'); // 36
    assert.equal(nosOutcome({ admission: { programLevel: 'MPHIL' } }), 'FAIL');
  });

  it('NOS missing date of birth leaves age UNKNOWN', () => {
    assert.equal(nosOutcome({ profile: { dateOfBirth: undefined } }), 'UNKNOWN');
  });

  it('ignores any client-supplied derived age', () => {
    const inputs = { ...nosInputs({ profile: { dateOfBirth: '1980-01-01' } }), derived: { ageYears: 20 } };
    const r = evaluateEligibility({ scheme: nos, cycle: nosCycle, inputs, inputSource: 'DECLARED' });
    assert.equal(r.derived.ageYears, 47);
    assert.equal(r.outcome, 'FAIL');
  });

  it('is deterministic: same inputs give identical results apart from evaluatedAt', () => {
    const args = { scheme: nos, cycle: nosCycle, inputs: nosInputs(), inputSource: 'DECLARED' };
    const a = evaluateEligibility({ ...args, now: () => new Date('2026-01-01T00:00:00Z') });
    const b = evaluateEligibility({ ...args, now: () => new Date('2030-06-30T00:00:00Z') });
    const { evaluatedAt: ea, ...restA } = a;
    const { evaluatedAt: eb, ...restB } = b;
    assert.notEqual(ea, eb);
    assert.deepEqual(restA, restB);
  });

  it('uses the same engine for declared and officer-confirmed inputs', () => {
    const args = { scheme: nfst, cycle: nfstCycle, inputs: { profile: { category: 'ST' } }, now: fixedNow };
    const declared = evaluateEligibility({ ...args, inputSource: 'DECLARED' });
    const confirmed = evaluateEligibility({ ...args, inputSource: 'OFFICER_CONFIRMED' });
    assert.equal(confirmed.inputSource, 'OFFICER_CONFIRMED');
    assert.deepEqual({ ...declared, inputSource: null }, { ...confirmed, inputSource: null });
  });

  it('returns a frozen result that cannot be overwritten (e.g. by AI output)', () => {
    const r = evaluateEligibility({ scheme: nfst, cycle: nfstCycle, inputs: {}, inputSource: 'DECLARED' });
    assert.equal(r.outcome, 'UNKNOWN');
    assert.throws(() => { r.outcome = 'PASS'; }, TypeError);
    assert.throws(() => { r.checks[0].outcome = 'PASS'; }, TypeError);
    assert.throws(() => { r.checks.push({ checkId: 'AI.FAKE', outcome: 'PASS' }); }, TypeError);
    assert.equal(r.outcome, 'UNKNOWN');
  });

  it('does not mutate inputs or the scheme configuration', () => {
    const inputs = nosInputs();
    const before = JSON.stringify(inputs);
    const rulesBefore = JSON.stringify(nos.rules);
    evaluateEligibility({ scheme: nos, cycle: nosCycle, inputs, inputSource: 'DECLARED' });
    assert.equal(JSON.stringify(inputs), before);
    assert.equal(Object.isFrozen(inputs), false);
    assert.equal(JSON.stringify(nos.rules), rulesBefore);
  });

  it('rejects an unknown inputSource or mismatched scheme/cycle', () => {
    assert.throws(() => evaluateEligibility({ scheme: nos, cycle: nosCycle, inputs: {}, inputSource: 'AI' }), TypeError);
    assert.throws(() => evaluateEligibility({ scheme: nfst, cycle: nosCycle, inputs: {}, inputSource: 'DECLARED' }), SchemeError);
    assert.throws(
      () => evaluateEligibility({ scheme: nos, cycle: { ...nosCycle, schemeVersion: 'demo-v2' }, inputs: {}, inputSource: 'DECLARED' }),
      SchemeError,
    );
  });
});
