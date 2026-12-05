import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { validateRule, isSafeFieldPath } from '../rules/ruleSchema.js';
import { validateSchemeConfig, validateCycleConfig } from '../rules/schemeConfigSchema.js';
import { DEMO_POLICY_LABEL, DOCUMENT_TYPES, ELIGIBILITY_OUTCOMES } from '../schemes.constants.js';

const loadJson = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

const nfst = loadJson('nfst.demo-v1.json');
const nos = loadJson('nos.demo-v1.json');
const cycles = loadJson('cycles.demo.json');
const examples = loadJson('api-examples.json');
const schemes = [nfst, nos];

const leaf = (overrides = {}) => ({
  id: 'T.LEAF',
  field: 'profile.category',
  op: 'equals',
  value: 'ST',
  source: { text: 'test rule' },
  ...overrides,
});

describe('scheme fixtures', () => {
  for (const scheme of schemes) {
    it(`${scheme.code} passes scheme config validation`, () => {
      const result = validateSchemeConfig(scheme);
      assert.deepEqual(result.errors, []);
      assert.equal(result.valid, true);
    });

    it(`${scheme.code} shows the demo policy label`, () => {
      assert.equal(scheme.demoLabel, DEMO_POLICY_LABEL);
    });

    it(`${scheme.code} check ids are unique and prefixed with the scheme code`, () => {
      const { checkIds } = validateRule(scheme.rules);
      assert.equal(new Set(checkIds).size, checkIds.length);
      for (const id of checkIds) assert.ok(id.startsWith(`${scheme.code}.`), id);
    });

    it(`${scheme.code} requires only known document types`, () => {
      for (const req of scheme.documentRequirements) assert.ok(DOCUMENT_TYPES.includes(req.type), req.type);
    });
  }

  it('NFST has no income gate; NOS does', () => {
    const fieldsOf = (s) => JSON.stringify(s.rules);
    assert.ok(!fieldsOf(nfst).includes('profile.familyIncome'));
    assert.ok(fieldsOf(nos).includes('profile.familyIncome'));
    assert.ok(nos.documentRequirements.some((d) => d.type === 'INCOME_CERTIFICATE'));
  });

  it('NOS age limit is Masters <= 32 or PhD <= 35', () => {
    const age = nos.rules.all.find((n) => n.id === 'NOS.AGE_LIMIT');
    assert.equal(age.any.length, 2);
    const [masters, phd] = age.any;
    assert.deepEqual(masters.all.map((n) => [n.op, n.value]), [['equals', 'MASTERS'], ['lte', 32]]);
    assert.deepEqual(phd.all.map((n) => [n.op, n.value]), [['equals', 'PHD'], ['lte', 35]]);
  });
});

describe('cycle fixtures', () => {
  it('each cycle is valid and references an existing scheme version', () => {
    const known = schemes.map((s) => ({ code: s.code, version: s.version }));
    for (const cycle of cycles) {
      const result = validateCycleConfig(cycle, known);
      assert.deepEqual(result.errors, [], cycle.id);
    }
  });

  it('cycle ids are unique and each has a fixed ageAsOfDate', () => {
    assert.equal(new Set(cycles.map((c) => c.id)).size, cycles.length);
    for (const c of cycles) assert.match(c.ageAsOfDate, /^\d{4}-\d{2}-\d{2}$/);
  });

  it('rejects a cycle pointing at an unknown scheme version', () => {
    const result = validateCycleConfig({ ...cycles[0], schemeVersion: 'demo-v9' }, [{ code: 'NFST', version: 'demo-v1' }]);
    assert.equal(result.valid, false);
  });

  it('rejects a cycle that closes before it opens or lacks ageAsOfDate', () => {
    const noAge = { ...cycles[0] };
    delete noAge.ageAsOfDate;
    assert.equal(validateCycleConfig({ ...cycles[0], closesOn: '2026-01-01' }).valid, false);
    assert.equal(validateCycleConfig(noAge).valid, false);
  });
});

describe('rule schema validation', () => {
  it('accepts a nested valid rule', () => {
    const rule = { id: 'T.ROOT', all: [leaf(), { id: 'T.ANY', any: [leaf({ id: 'T.A' }), leaf({ id: 'T.B', op: 'exists', value: undefined })] }] };
    delete rule.all[1].any[1].value;
    assert.deepEqual(validateRule(rule).errors, []);
  });

  it('rejects empty all/any groups', () => {
    assert.equal(validateRule({ id: 'T.ROOT', all: [] }).valid, false);
    assert.equal(validateRule({ id: 'T.ROOT', all: [{ id: 'T.ANY', any: [] }] }).valid, false);
  });

  it('rejects a node with both all and any', () => {
    assert.equal(validateRule({ id: 'T.ROOT', all: [leaf()], any: [leaf({ id: 'T.B' })] }).valid, false);
  });

  it('rejects unsupported operators', () => {
    for (const op of ['regex', 'eval', 'gt', '', undefined]) {
      assert.equal(validateRule(leaf({ op })).valid, false, String(op));
    }
  });

  it('rejects unsafe or non-allowlisted field paths', () => {
    for (const field of ['__proto__', 'profile.__proto__.x', 'constructor.prototype', 'a..b', 'profile[category]', '', 'profile.category ', 'profile.secretNotes']) {
      assert.equal(validateRule(leaf({ field })).valid, false, field);
    }
  });

  it('isSafeFieldPath accepts plain dotted paths only', () => {
    assert.equal(isSafeFieldPath('academics.qualifyingPercent'), true);
    assert.equal(isSafeFieldPath('profile.constructor'), false);
    assert.equal(isSafeFieldPath(42), false);
  });

  it('enforces operator value types', () => {
    assert.equal(validateRule(leaf({ op: 'gte', value: '55' })).valid, false);
    assert.equal(validateRule(leaf({ op: 'lte', value: Number.NaN })).valid, false);
    assert.equal(validateRule(leaf({ op: 'in', value: 'ST' })).valid, false);
    assert.equal(validateRule(leaf({ op: 'in', value: [] })).valid, false);
    assert.equal(validateRule(leaf({ op: 'in', value: [{ x: 1 }] })).valid, false);
    assert.equal(validateRule(leaf({ op: 'equals', value: null })).valid, false);
    assert.equal(validateRule(leaf({ op: 'exists', value: true })).valid, false);
    const noValue = leaf({ op: 'equals' });
    delete noValue.value;
    assert.equal(validateRule(noValue).valid, false);
  });

  it('accepts zero and false as rule values', () => {
    assert.equal(validateRule(leaf({ op: 'gte', value: 0 })).valid, true);
    assert.equal(validateRule(leaf({ op: 'equals', value: false })).valid, true);
  });

  it('requires stable ids, unique ids and source text', () => {
    assert.equal(validateRule(leaf({ id: undefined })).valid, false);
    assert.equal(validateRule(leaf({ id: 'lower.case' })).valid, false);
    assert.equal(validateRule(leaf({ source: { text: ' ' } })).valid, false);
    assert.equal(validateRule({ id: 'T.ROOT', all: [leaf(), leaf()] }).valid, false);
  });

  it('rejects unknown properties and non-object nodes', () => {
    assert.equal(validateRule(leaf({ script: 'x' })).valid, false);
    assert.equal(validateRule({ id: 'T.ROOT', all: [leaf()], extra: 1 }).valid, false);
    for (const bad of [null, 'rule', 42, [], { id: 'T.ROOT', all: 'x' }]) {
      assert.equal(validateRule(bad).valid, false, JSON.stringify(bad));
    }
  });

  it('rejects nesting deeper than the maximum depth', () => {
    let node = leaf();
    for (let i = 0; i < 6; i += 1) node = { id: `T.G${i}`, all: [node] };
    assert.equal(validateRule(node).valid, false);
  });

  it('reports error paths', () => {
    const { errors } = validateRule({ id: 'T.ROOT', all: [leaf(), leaf({ id: 'T.B', op: 'nope' })] });
    assert.equal(errors[0].path, 'rules.all[1]');
  });
});

describe('API examples', () => {
  const evalExamples = examples['POST /schemes/:code/evaluate-eligibility'];
  const schemeByCode = Object.fromEntries(schemes.map((s) => [s.code, s]));

  for (const name of ['examplePass', 'exampleFail', 'exampleUnknown']) {
    it(`${name} references real check ids, cycles and versions`, () => {
      const { request, response200 } = evalExamples[name];
      const { data, meta } = response200;
      assert.ok(meta.requestId);
      const scheme = schemeByCode[request.params.code];
      assert.ok(scheme);
      assert.equal(data.schemeCode, scheme.code);
      assert.equal(data.schemeVersion, scheme.version);
      const cycle = cycles.find((c) => c.id === request.body.cycleId);
      assert.equal(cycle.schemeCode, scheme.code);
      assert.equal(data.ageAsOfDate, cycle.ageAsOfDate);
      assert.ok(Object.values(ELIGIBILITY_OUTCOMES).includes(data.outcome));

      const { checkIds } = validateRule(scheme.rules);
      const reported = [...data.groups, ...data.checks].map((c) => c.checkId);
      assert.deepEqual([...reported].sort(), [...checkIds].sort(), 'every check reported exactly once');
      for (const c of data.checks) {
        for (const key of ['field', 'operator', 'expected', 'actual', 'outcome', 'source']) assert.ok(key in c, `${c.checkId}.${key}`);
      }
      assert.equal(request.body.inputs.derived, undefined, 'clients never send derived values');
    });
  }

  it('examples cover PASS, FAIL and UNKNOWN outcomes', () => {
    assert.equal(evalExamples.examplePass.response200.data.outcome, 'PASS');
    assert.equal(evalExamples.exampleFail.response200.data.outcome, 'FAIL');
    assert.equal(evalExamples.exampleUnknown.response200.data.outcome, 'UNKNOWN');
  });

  it('error examples use the shared error envelope', () => {
    const errors = [
      examples['GET /schemes/:code'].response404,
      evalExamples.response400,
      evalExamples.response404Scheme,
      evalExamples.response404Cycle,
      evalExamples.response401,
    ];
    for (const e of errors) {
      assert.equal(typeof e.error.code, 'string');
      assert.equal(typeof e.error.message, 'string');
      assert.equal(e.data, undefined);
    }
  });
});
