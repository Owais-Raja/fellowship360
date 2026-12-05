// S5 regression suite: hand-derived scenario matrix, golden locks for
// published versions and results, exhaustive/randomised group semantics,
// adversarial inputs and the AI/evaluator integrity boundary.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

import { canonicalJson, computeConfigHash } from '../rules/configHash.js';
import { evaluateRule } from '../rules/evaluateRule.js';
import { evaluateEligibility } from '../rules/evaluateEligibility.js';
import { findRuleCheckDiscrepancies, toRuleCheckSummaries } from '../rules/ruleCheckIntegrity.js';
import { createFixtureRepository, loadDemoFixtures } from '../schemes.repository.fixtures.js';
import { createSchemesService } from '../schemes.service.js';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { scenarios } = readJson('./regression/scenarios.json');
const golden = readJson('./regression/golden.json');

const service = createSchemesService({ repository: createFixtureRepository(), now: () => new Date('2026-12-05T10:00:00.000Z') });
const evaluateScenario = (s, inputSource = 'DECLARED') =>
  service.evaluateForCycle({ cycleId: s.cycleId, inputs: s.inputs, inputSource });
const resultHash = ({ evaluatedAt: _evaluatedAt, ...rest }) => `sha256:${createHash('sha256').update(canonicalJson(rest)).digest('hex')}`;
const outcomesById = (r) => Object.fromEntries([...r.groups, ...r.checks].map((c) => [c.checkId, c.outcome]));

describe('scenario matrix (hand-derived expectations)', () => {
  it('covers both schemes and every outcome', () => {
    const cycles = new Set(scenarios.map((s) => s.cycleId));
    const outcomes = new Set(scenarios.map((s) => s.expectedOutcome));
    assert.deepEqual([...cycles].sort(), ['NFST-2026-27', 'NOS-2026-27']);
    assert.deepEqual([...outcomes].sort(), ['FAIL', 'PASS', 'UNKNOWN']);
    assert.equal(new Set(scenarios.map((s) => s.name)).size, scenarios.length);
  });

  for (const s of scenarios) {
    it(s.name, async () => {
      const r = await evaluateScenario(s);
      assert.equal(r.outcome, s.expectedOutcome);
      assert.deepEqual(outcomesById(r), s.expectedChecks, 'every group and condition outcome');
      if ('expectedAgeYears' in s) assert.equal(r.derived.ageYears, s.expectedAgeYears);
      for (const [checkId, reason] of Object.entries(s.expectedReasons ?? {})) {
        assert.equal(r.checks.find((c) => c.checkId === checkId).reason, reason, checkId);
      }
    });
  }
});

describe('golden locks (version reproducibility)', () => {
  it('published demo-v1 fixtures are byte-for-byte the locked content', () => {
    const { schemes } = loadDemoFixtures();
    const actual = Object.fromEntries(schemes.map((s) => [`${s.code}@${s.version}`, computeConfigHash(s)]));
    assert.deepEqual(
      actual,
      golden.configHashes,
      'A published version changed. Do not edit it: add a new version file and a new cycle instead.',
    );
  });

  it('every scenario has a locked result', () => {
    assert.deepEqual(Object.keys(golden.resultHashes).sort(), scenarios.map((s) => s.name).sort());
  });

  for (const s of scenarios) {
    it(`${s.name} reproduces its locked result`, async () => {
      assert.equal(resultHash(await evaluateScenario(s)), golden.resultHashes[s.name]);
    });
  }

  it('is unaffected by input key order, repetition and clock', async () => {
    const reverse = (v) => (v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reverse(x)]))
      : v);
    for (const s of scenarios) {
      const hashes = new Set();
      for (let i = 0; i < 5; i += 1) {
        const svc = createSchemesService({ repository: createFixtureRepository(), now: () => new Date(Date.UTC(2026 + i * 7, i, 1)) });
        const inputs = i % 2 ? reverse(s.inputs) : s.inputs;
        hashes.add(resultHash(await svc.evaluateForCycle({ cycleId: s.cycleId, inputs, inputSource: 'DECLARED' })));
      }
      assert.equal(hashes.size, 1, s.name);
    }
  });

  it('officer-confirmed evaluation of the same values gives the same outcomes', async () => {
    for (const s of scenarios) {
      const declared = await evaluateScenario(s, 'DECLARED');
      const confirmed = await evaluateScenario(s, 'OFFICER_CONFIRMED');
      assert.deepEqual(outcomesById(confirmed), outcomesById(declared), s.name);
      assert.equal(confirmed.outcome, declared.outcome);
    }
  });
});

describe('group semantics: exhaustive and randomised', () => {
  const OPTIONS = { allowedFields: ['a.n', 'a.s'] };
  const INPUTS = { a: { n: 1 } };
  let counter = 0;
  const leafFor = (outcome) => {
    counter += 1;
    const id = `T.L${counter}`;
    const source = { text: 'test' };
    if (outcome === 'PASS') return { id, field: 'a.n', op: 'gte', value: 0, source };
    if (outcome === 'FAIL') return { id, field: 'a.n', op: 'lte', value: 0, source };
    return { id, field: 'a.s', op: 'equals', value: 'x', source }; // UNKNOWN: a.s is missing
  };
  // Reference semantics written directly from PROJECT-CONTEXT section 9.
  const refAll = (xs) => (xs.includes('FAIL') ? 'FAIL' : xs.includes('UNKNOWN') ? 'UNKNOWN' : 'PASS');
  const refAny = (xs) => (xs.includes('PASS') ? 'PASS' : xs.includes('UNKNOWN') ? 'UNKNOWN' : 'FAIL');
  const OUTCOMES = ['PASS', 'FAIL', 'UNKNOWN'];

  for (const type of ['all', 'any']) {
    it(`${type}: all 27 combinations of three children`, () => {
      for (const a of OUTCOMES) for (const b of OUTCOMES) for (const c of OUTCOMES) {
        const rule = { id: `T.G${(counter += 1)}`, [type]: [a, b, c].map(leafFor) };
        const expected = type === 'all' ? refAll([a, b, c]) : refAny([a, b, c]);
        assert.equal(evaluateRule(rule, INPUTS, OPTIONS).outcome, expected, `${type}(${a},${b},${c})`);
      }
    });
  }

  it('300 random nested trees (depth <= 5) match the reference semantics', () => {
    let seed = 0x5eed;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const build = (depth) => {
      if (depth >= 5 || (depth > 1 && random() < 0.4)) {
        const outcome = OUTCOMES[Math.floor(random() * 3)];
        return { rule: leafFor(outcome), expected: outcome };
      }
      const type = random() < 0.5 ? 'all' : 'any';
      const kids = Array.from({ length: 1 + Math.floor(random() * 4) }, () => build(depth + 1));
      const expected = type === 'all' ? refAll(kids.map((k) => k.expected)) : refAny(kids.map((k) => k.expected));
      return { rule: { id: `T.G${(counter += 1)}`, [type]: kids.map((k) => k.rule) }, expected };
    };
    const seen = new Set();
    for (let i = 0; i < 300; i += 1) {
      const { rule, expected } = build(1);
      const r = evaluateRule(rule, INPUTS, OPTIONS);
      assert.equal(r.outcome, expected, `tree ${i}`);
      seen.add(expected);
    }
    assert.equal(seen.size, 3, 'random trees exercised every overall outcome');
  });
});

describe('adversarial and invalid inputs', () => {
  const nos = (overrides) => ({
    cycleId: 'NOS-2026-27',
    inputSource: 'DECLARED',
    inputs: {
      profile: { category: 'ST', dateOfBirth: '1999-03-15', familyIncome: 500000, ...overrides.profile },
      academics: { qualifyingPercent: 60, ...overrides.academics },
      admission: { programLevel: 'MASTERS', institutionQsRank: 240, ...overrides.admission },
    },
  });

  it('every NOS field with a wrong type is UNKNOWN, never PASS or FAIL', async () => {
    const cases = [
      ['NOS.CATEGORY', { profile: { category: 7 } }],
      ['NOS.CATEGORY', { profile: { category: ['ST'] } }],
      ['NOS.INCOME_MAX', { profile: { familyIncome: '500000' } }],
      ['NOS.INCOME_MAX', { profile: { familyIncome: true } }],
      ['NOS.QUALIFYING_PERCENT_MIN', { academics: { qualifyingPercent: '60%' } }],
      ['NOS.QUALIFYING_PERCENT_MIN', { academics: { qualifyingPercent: { value: 60 } } }],
      ['NOS.QS_RANK_MAX', { admission: { institutionQsRank: '240' } }],
      ['NOS.AGE_MASTERS.LEVEL', { admission: { programLevel: 1 } }],
    ];
    for (const [checkId, overrides] of cases) {
      const r = await service.evaluateForCycle(nos(overrides));
      const check = r.checks.find((c) => c.checkId === checkId);
      assert.equal(check.outcome, 'UNKNOWN', `${checkId} ${JSON.stringify(overrides)}`);
      assert.equal(check.reason, 'INVALID_TYPE');
      assert.notEqual(r.outcome, 'PASS');
    }
  });

  it('a non-string date of birth leaves age UNKNOWN', async () => {
    for (const dateOfBirth of [19990315, '15-03-1999', '1999-3-15', { y: 1999 }]) {
      const r = await service.evaluateForCycle(nos({ profile: { dateOfBirth } }));
      assert.equal(r.derived.ageYears, null, String(dateOfBirth));
      assert.equal(r.outcome, 'UNKNOWN');
    }
  });

  it('__proto__ keys from parsed JSON cannot supply or pollute values', async () => {
    const inputs = JSON.parse('{"profile":{"__proto__":{"category":"ST","familyIncome":1}},"academics":{"qualifyingPercent":60}}');
    const r = await service.evaluateForCycle({ cycleId: 'NOS-2026-27', inputs, inputSource: 'DECLARED' });
    assert.equal(r.checks.find((c) => c.checkId === 'NOS.CATEGORY').outcome, 'UNKNOWN');
    assert.equal(r.checks.find((c) => c.checkId === 'NOS.INCOME_MAX').outcome, 'UNKNOWN');
    assert.equal({}.category, undefined, 'Object.prototype not polluted');

    const body = JSON.parse('{"cycleId":"NOS-2026-27","inputs":{"__proto__":{"profile":{"category":"ST"}}}}');
    await assert.rejects(service.evaluateDeclared('NOS', body), { status: 400, code: 'VALIDATION_ERROR' });
  });

  it('extra unknown fields inside a section are ignored, not evaluated', async () => {
    const r = await service.evaluateForCycle(nos({ profile: { isEligible: true, outcome: 'PASS' } }));
    const plain = await service.evaluateForCycle(nos({}));
    assert.equal(resultHash(r), resultHash(plain));
  });
});

describe('AI cannot overwrite deterministic outcomes', () => {
  const failing = scenarios.find((s) => s.name === 'nos-income-one-over');

  it('toRuleCheckSummaries copies outcomes from the evaluation, frozen', async () => {
    const r = await evaluateScenario(failing);
    const summary = toRuleCheckSummaries(r);
    assert.equal(summary.outcome, 'FAIL');
    assert.deepEqual(Object.fromEntries(summary.ruleChecks.map((c) => [c.checkId, c.outcome])), failing.expectedChecks);
    assert.throws(() => { summary.ruleChecks[0].outcome = 'PASS'; }, TypeError);
    assert.deepEqual(findRuleCheckDiscrepancies(summary.ruleChecks, r), []);
  });

  it('detects a fake AI outcome, invented check, duplicate, omission and malformed list', async () => {
    const r = await evaluateScenario(failing);
    const honest = toRuleCheckSummaries(r).ruleChecks.map((c) => ({ ...c }));

    const flipped = honest.map((c) => (c.checkId === 'NOS.INCOME_MAX' ? { ...c, outcome: 'PASS' } : c));
    assert.deepEqual(findRuleCheckDiscrepancies(flipped, r), [
      { checkId: 'NOS.INCOME_MAX', issue: 'OUTCOME_MISMATCH', claimed: 'PASS', actual: 'FAIL' },
    ]);

    const invented = [...honest, { checkId: 'AI.APPROVE_ME', outcome: 'PASS' }];
    assert.equal(findRuleCheckDiscrepancies(invented, r)[0].issue, 'UNKNOWN_CHECK');

    const duplicated = [...honest, { checkId: 'NOS.ROOT', outcome: 'FAIL' }];
    assert.equal(findRuleCheckDiscrepancies(duplicated, r)[0].issue, 'DUPLICATE_CHECK');

    const omitted = honest.filter((c) => c.checkId !== 'NOS.INCOME_MAX');
    assert.deepEqual(findRuleCheckDiscrepancies(omitted, r), [{ checkId: 'NOS.INCOME_MAX', issue: 'MISSING_CHECK', actual: 'FAIL' }]);
    assert.deepEqual(findRuleCheckDiscrepancies(omitted, r, { requireAll: false }), []);

    assert.equal(findRuleCheckDiscrepancies('all PASS', r)[0].issue, 'MALFORMED');
    assert.equal(findRuleCheckDiscrepancies([null, { outcome: 'PASS' }], r, { requireAll: false }).length, 2);
  });

  it('a report from another scheme version cannot be matched to this evaluation', async () => {
    const nfst = await evaluateScenario(scenarios[0]);
    const nos = await evaluateScenario(failing);
    const issues = findRuleCheckDiscrepancies(toRuleCheckSummaries(nfst).ruleChecks, nos);
    assert.ok(issues.some((i) => i.issue === 'UNKNOWN_CHECK'));
    assert.ok(issues.some((i) => i.issue === 'MISSING_CHECK'));
  });

  it('an evaluation result itself cannot be edited after the fact', async () => {
    const r = await evaluateScenario(failing);
    assert.throws(() => { r.outcome = 'PASS'; }, TypeError);
    assert.throws(() => { r.groups[0].outcome = 'PASS'; }, TypeError);
    assert.throws(() => { r.checks.splice(0, r.checks.length); }, TypeError);
    assert.equal(resultHash(r), golden.resultHashes[failing.name]);
  });
});

describe('applicants cannot mutate rules', () => {
  it('the public service exposes only read and evaluate operations', () => {
    assert.deepEqual(Object.keys(service).sort(), [
      'evaluateDeclared', 'evaluateForCycle', 'getCycleConfiguration', 'getRuleSources', 'getScheme', 'listSchemes',
    ]);
  });

  it('scheme data returned to callers is frozen', async () => {
    const scheme = await service.getScheme('NOS');
    assert.throws(() => { scheme.rules.all[1].value = 99999999; }, TypeError);
    const again = await service.getScheme('NOS');
    assert.equal(again.rules.all[1].value, 600000);
  });

  it('evaluation never changes the stored configuration', async () => {
    const repo = createFixtureRepository();
    const svc = createSchemesService({ repository: repo });
    const before = (await repo.listSchemes()).map(computeConfigHash);
    for (const s of scenarios) await svc.evaluateForCycle({ cycleId: s.cycleId, inputs: s.inputs, inputSource: 'DECLARED' });
    assert.deepEqual((await repo.listSchemes()).map(computeConfigHash), before);
  });

  it('a malformed stored rule fails loudly instead of returning an outcome', () => {
    const { schemes, cycles } = loadDemoFixtures();
    const broken = { ...schemes[0], rules: { id: 'NFST.ROOT', all: [] } };
    assert.throws(() => evaluateEligibility({ scheme: broken, cycle: cycles[0], inputs: {}, inputSource: 'DECLARED' }), {
      name: 'RuleValidationError',
    });
  });
});
