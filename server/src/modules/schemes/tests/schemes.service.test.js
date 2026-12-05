import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createSchemesService } from '../schemes.service.js';
import { createFixtureRepository, loadDemoFixtures } from '../schemes.repository.fixtures.js';
import { SchemeError } from '../schemes.errors.js';

const examples = JSON.parse(readFileSync(new URL('../fixtures/api-examples.json', import.meta.url), 'utf8'));
const evalExamples = examples['POST /schemes/:code/evaluate-eligibility'];
const fixedNow = () => new Date('2026-12-05T10:00:00.000Z');
const service = createSchemesService({ repository: createFixtureRepository(), now: fixedNow });

// The service returns plain data; JSON round-trip compares it as the HTTP body would serialise.
const asJson = (v) => JSON.parse(JSON.stringify(v));

async function rejectsWith(promise, status, code) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof SchemeError);
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

describe('GET /schemes', () => {
  it('matches the published example', async () => {
    assert.deepEqual(asJson(await service.listSchemes()), examples['GET /schemes'].response200.data);
  });

  it('returns an empty list when nothing is published', async () => {
    // The repository only stores PUBLISHED versions, so "nothing published" is an empty repository.
    const repo = createFixtureRepository({ schemes: [], cycles: [] });
    assert.deepEqual(await createSchemesService({ repository: repo }).listSchemes(), []);
    await assert.rejects(createSchemesService({ repository: repo }).getScheme('NFST'), { code: 'SCHEME_NOT_FOUND' });
  });
});

describe('GET /schemes/:code', () => {
  it('matches the published example (rules from the fixture)', async () => {
    const { schemes } = loadDemoFixtures();
    const expected = structuredClone(examples['GET /schemes/:code'].response200.data);
    expected.rules = schemes[0].rules;
    assert.deepEqual(asJson(await service.getScheme('NFST')), expected);
  });

  it('accepts lower-case codes', async () => {
    assert.equal((await service.getScheme('nos')).code, 'NOS');
  });

  it('404s for unknown, malformed or unpublished codes', async () => {
    await rejectsWith(service.getScheme('UNKNOWN'), 404, 'SCHEME_NOT_FOUND');
    await rejectsWith(service.getScheme('../etc'), 404, 'SCHEME_NOT_FOUND');
    await rejectsWith(service.getScheme(undefined), 404, 'SCHEME_NOT_FOUND');
  });

  it('produces the example 404 body', async () => {
    const err = await service.getScheme('UNKNOWN').catch((e) => e);
    assert.deepEqual(err.toResponse(), examples['GET /schemes/:code'].response404);
  });
});

describe('POST /schemes/:code/evaluate-eligibility', () => {
  for (const name of ['examplePass', 'exampleFail', 'exampleUnknown']) {
    it(`${name}: evaluator output equals the published example exactly`, async () => {
      const { request, response200 } = evalExamples[name];
      const result = await service.evaluateDeclared(request.params.code, request.body);
      assert.deepEqual(asJson(result), response200.data);
    });
  }

  it('400 example: missing cycleId and client-supplied derived values', async () => {
    const err = await service.evaluateDeclared('NFST', { inputs: { derived: { ageYears: 20 } } }).catch((e) => e);
    assert.deepEqual(err.toResponse(), evalExamples.response400);
    assert.equal(err.status, 400);
  });

  it('400 for malformed bodies and unsupported sections', async () => {
    for (const body of [null, [], 'x', { cycleId: 'NFST-2026-27' }, { cycleId: 'NFST-2026-27', inputs: { notes: {} } },
      { cycleId: 'NFST-2026-27', inputs: { profile: 'ST' } }, { cycleId: '  ', inputs: {} }]) {
      await rejectsWith(service.evaluateDeclared('NFST', body), 400, 'VALIDATION_ERROR');
    }
  });

  it('404 for unknown scheme and for a cycle of another scheme', async () => {
    await rejectsWith(service.evaluateDeclared('UNKNOWN', { cycleId: 'NFST-2026-27', inputs: {} }), 404, 'SCHEME_NOT_FOUND');
    const err = await service.evaluateDeclared('NFST', { cycleId: 'NOS-2026-27', inputs: {} }).catch((e) => e);
    assert.deepEqual(err.toResponse(), evalExamples.response404Cycle);
    await rejectsWith(service.evaluateDeclared('NFST', { cycleId: 'NOPE', inputs: {} }), 404, 'CYCLE_NOT_FOUND');
  });

  it('cannot be told to evaluate as officer-confirmed', async () => {
    const body = { cycleId: 'NFST-2026-27', inputs: {}, inputSource: 'OFFICER_CONFIRMED' };
    assert.equal((await service.evaluateDeclared('NFST', body)).inputSource, 'DECLARED');
  });
});

describe('evaluateForCycle (internal, for M3/M5)', () => {
  it('evaluates officer-confirmed inputs against the cycle version', async () => {
    const r = await service.evaluateForCycle({
      cycleId: 'NFST-2026-27',
      inputs: evalExamples.examplePass.request.body.inputs,
      inputSource: 'OFFICER_CONFIRMED',
    });
    assert.equal(r.outcome, 'PASS');
    assert.equal(r.inputSource, 'OFFICER_CONFIRMED');
    assert.equal(r.schemeVersion, 'demo-v1');
  });

  it('404s for an unknown cycle', async () => {
    await rejectsWith(service.evaluateForCycle({ cycleId: 'NOPE', inputs: {}, inputSource: 'DECLARED' }), 404, 'CYCLE_NOT_FOUND');
  });
});
