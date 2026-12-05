import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { canonicalJson, computeConfigHash } from '../rules/configHash.js';
import { buildRuleSourceRegistry } from '../rules/ruleSources.js';
import { validateRule } from '../rules/ruleSchema.js';
import { createInMemoryRepository } from '../schemes.repository.memory.js';
import { createFixtureRepository, loadDemoFixtures } from '../schemes.repository.fixtures.js';
import { createSchemesService } from '../schemes.service.js';
import { getSchemeSeedData, seedSchemes } from '../seeds/schemes.seed.js';
import { SchemeError } from '../schemes.errors.js';

async function rejectsWith(promise, status, code) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof SchemeError, String(err));
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

// Synthetic demo-v2 of NOS: higher income cap, used only to prove version isolation.
function nosDemoV2() {
  const v2 = structuredClone(loadDemoFixtures().schemes[1]);
  v2.version = 'demo-v2';
  const income = v2.rules.all.find((n) => n.id === 'NOS.INCOME_MAX');
  income.value = 800000;
  income.source.text = 'Total family income must not exceed INR 8,00,000 per year (demo-v2 rule).';
  return v2;
}
const nos2027Cycle = {
  id: 'NOS-2027-28',
  schemeCode: 'NOS',
  schemeVersion: 'demo-v2',
  year: 2027,
  status: 'UPCOMING',
  opensOn: '2027-12-01',
  closesOn: '2028-01-31',
  ageAsOfDate: '2028-04-01',
  quota: { demoOnly: true, seats: 3, note: 'Synthetic demo figure; no automatic quota allocation.' },
};
const nosInputs = (familyIncome) => ({
  profile: { category: 'ST', dateOfBirth: '1999-03-15', familyIncome },
  academics: { qualifyingPercent: 68 },
  admission: { programLevel: 'MASTERS', institutionQsRank: 240 },
});

describe('config hash', () => {
  it('ignores key order and is stable', () => {
    assert.equal(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: undefined } }), '{"a":{"d":[1,{"x":1,"y":2}]},"b":1}');
    const [nfst] = loadDemoFixtures().schemes;
    const reordered = Object.fromEntries(Object.entries(nfst).reverse());
    assert.equal(computeConfigHash(reordered), computeConfigHash(nfst));
    assert.match(computeConfigHash(nfst), /^sha256:[0-9a-f]{64}$/);
  });

  it('changes when any rule value changes', () => {
    const [, nos] = loadDemoFixtures().schemes;
    assert.notEqual(computeConfigHash(nos), computeConfigHash(nosDemoV2()));
    const tweaked = structuredClone(nos);
    tweaked.rules.all[2].value = 56;
    assert.notEqual(computeConfigHash(nos), computeConfigHash(tweaked));
  });
});

describe('immutable scheme versions', () => {
  it('republishing identical content is a no-op', async () => {
    const repo = createFixtureRepository();
    const [nfst] = loadDemoFixtures().schemes;
    const r = await repo.publishSchemeVersion(nfst);
    assert.equal(r.created, false);
    assert.equal(r.configHash, computeConfigHash(nfst));
  });

  it('changing a published version is rejected with 409 and leaves it untouched', async () => {
    const repo = createFixtureRepository();
    const [, nos] = loadDemoFixtures().schemes;
    const before = computeConfigHash(await repo.findScheme('NOS', 'demo-v1'));
    const changed = structuredClone(nos);
    changed.rules.all[1].value = 900000;
    await rejectsWith(repo.publishSchemeVersion(changed), 409, 'SCHEME_VERSION_CONFLICT');
    assert.equal(computeConfigHash(await repo.findScheme('NOS', 'demo-v1')), before);
  });

  it('stored versions are frozen and isolated from the caller\'s object', async () => {
    const repo = createInMemoryRepository();
    const [nfst] = loadDemoFixtures().schemes;
    await repo.publishSchemeVersion(nfst);
    nfst.rules.all[0].value = 'CHANGED';
    const stored = await repo.findScheme('NFST', 'demo-v1');
    assert.equal(stored.rules.all[0].value, 'ST');
    assert.throws(() => { stored.rules.all[0].value = 'X'; }, TypeError);
    assert.throws(() => { stored.version = 'demo-v9'; }, TypeError);
  });

  it('rejects invalid or unpublished configurations', async () => {
    const repo = createInMemoryRepository();
    const [nfst] = loadDemoFixtures().schemes;
    await rejectsWith(repo.publishSchemeVersion({ ...nfst, rules: { id: 'NFST.ROOT', all: [] } }), 400, 'INVALID_SCHEME_CONFIG');
    await rejectsWith(repo.publishSchemeVersion({ ...nfst, status: 'DRAFT' }), 400, 'INVALID_SCHEME_CONFIG');
    assert.deepEqual(await repo.listSchemes(), []);
  });

  it('exposes no update or delete operations', () => {
    const repo = createFixtureRepository();
    for (const name of Object.keys(repo)) assert.doesNotMatch(name, /update|delete|remove|replace|drop/i);
  });
});

describe('cycles', () => {
  it('must reference a published scheme version', async () => {
    const repo = createFixtureRepository();
    await rejectsWith(repo.createCycle(nos2027Cycle), 400, 'INVALID_CYCLE_CONFIG'); // demo-v2 not published yet
    await rejectsWith(createInMemoryRepository().createCycle(loadDemoFixtures().cycles[0]), 400, 'INVALID_CYCLE_CONFIG');
  });

  it('cannot be rebound to another scheme version or changed', async () => {
    const repo = createFixtureRepository();
    await repo.publishSchemeVersion(nosDemoV2());
    const [, nosCycle] = loadDemoFixtures().cycles;
    await rejectsWith(repo.createCycle({ ...nosCycle, schemeVersion: 'demo-v2' }), 409, 'CYCLE_CONFLICT');
    await rejectsWith(repo.createCycle({ ...nosCycle, ageAsOfDate: '2027-01-01' }), 409, 'CYCLE_CONFLICT');
    assert.equal((await repo.findCycle('NOS-2026-27')).schemeVersion, 'demo-v1');
  });

  it('status only moves UPCOMING -> OPEN -> CLOSED', async () => {
    const repo = createFixtureRepository();
    await repo.publishSchemeVersion(nosDemoV2());
    await repo.createCycle(nos2027Cycle);
    await rejectsWith(repo.setCycleStatus('NOS-2027-28', 'CLOSED'), 409, 'INVALID_CYCLE_TRANSITION');
    assert.equal((await repo.setCycleStatus('NOS-2027-28', 'OPEN')).status, 'OPEN');
    assert.equal((await repo.setCycleStatus('NOS-2027-28', 'CLOSED')).status, 'CLOSED');
    await rejectsWith(repo.setCycleStatus('NOS-2027-28', 'OPEN'), 409, 'INVALID_CYCLE_TRANSITION');
    await rejectsWith(repo.setCycleStatus('NOPE', 'OPEN'), 404, 'CYCLE_NOT_FOUND');
  });
});

describe('version reproducibility (demo-v2 regression)', () => {
  it('old cycle keeps demo-v1 while a new cycle uses demo-v2', async () => {
    const repo = createFixtureRepository();
    const service = createSchemesService({ repository: repo });
    const v1Hash = computeConfigHash(await repo.findScheme('NOS', 'demo-v1'));
    const oldBefore = await service.evaluateForCycle({ cycleId: 'NOS-2026-27', inputs: nosInputs(700000), inputSource: 'DECLARED' });

    await repo.publishSchemeVersion(nosDemoV2());
    await repo.createCycle(nos2027Cycle);
    await repo.setCycleStatus('NOS-2027-28', 'OPEN');

    const oldAfter = await service.evaluateForCycle({ cycleId: 'NOS-2026-27', inputs: nosInputs(700000), inputSource: 'DECLARED' });
    const fresh = await service.evaluateForCycle({ cycleId: 'NOS-2027-28', inputs: nosInputs(700000), inputSource: 'DECLARED' });

    assert.equal(oldAfter.schemeVersion, 'demo-v1');
    assert.equal(oldAfter.outcome, 'FAIL');
    const oldBeforeRest = { ...oldBefore };
    const oldAfterRest = { ...oldAfter };
    delete oldBeforeRest.evaluatedAt;
    delete oldAfterRest.evaluatedAt;
    assert.deepEqual(oldAfterRest, oldBeforeRest, 'old cycle result unchanged by the new version');

    assert.equal(fresh.schemeVersion, 'demo-v2');
    assert.equal(fresh.outcome, 'PASS');
    assert.equal(fresh.derived.ageYears, 29, 'age uses the new cycle\'s own ageAsOfDate');
    assert.equal(computeConfigHash(await repo.findScheme('NOS', 'demo-v1')), v1Hash);
  });

  it('scheme listing follows the latest open cycle\'s version', async () => {
    const repo = createFixtureRepository();
    const service = createSchemesService({ repository: repo });
    await repo.publishSchemeVersion(nosDemoV2());
    await repo.createCycle(nos2027Cycle);
    assert.equal((await service.getScheme('NOS')).version, 'demo-v1', 'UPCOMING cycle does not switch version');
    await repo.setCycleStatus('NOS-2027-28', 'OPEN');
    assert.equal((await service.getScheme('NOS')).version, 'demo-v2');
    assert.deepEqual((await service.getScheme('NOS')).cycles.map((c) => [c.id, c.schemeVersion]), [
      ['NOS-2026-27', 'demo-v1'], ['NOS-2027-28', 'demo-v2'],
    ]);
  });

  it('rejects evaluation when the application\'s recorded version differs from the cycle', async () => {
    const service = createSchemesService({ repository: createFixtureRepository() });
    await rejectsWith(
      service.evaluateForCycle({ cycleId: 'NOS-2026-27', schemeVersion: 'demo-v2', inputs: {}, inputSource: 'DECLARED' }),
      409,
      'SCHEME_VERSION_MISMATCH',
    );
    const ok = await service.evaluateForCycle({ cycleId: 'NOS-2026-27', schemeVersion: 'demo-v1', inputs: {}, inputSource: 'DECLARED' });
    assert.equal(ok.schemeVersion, 'demo-v1');
  });

  it('age never depends on the runtime clock', async () => {
    const make = (iso) => createSchemesService({ repository: createFixtureRepository(), now: () => new Date(iso) });
    const args = { cycleId: 'NOS-2026-27', inputs: nosInputs(500000), inputSource: 'DECLARED' };
    const early = await make('2026-12-05T00:00:00Z').evaluateForCycle(args);
    const late = await make('2040-12-05T00:00:00Z').evaluateForCycle(args);
    assert.equal(early.derived.ageYears, 28);
    assert.equal(late.derived.ageYears, 28);
    assert.equal(early.outcome, late.outcome);
  });
});

describe('seeding', () => {
  it('creates everything on an empty repository and is idempotent on rerun', async () => {
    const repo = createInMemoryRepository();
    const first = await seedSchemes(repo);
    assert.ok(first.schemes.every((s) => s.created) && first.cycles.every((c) => c.created));
    assert.deepEqual(first.schemes.map((s) => `${s.code}@${s.version}`), ['NFST@demo-v1', 'NOS@demo-v1']);

    const snapshot = JSON.stringify([await repo.listSchemes(), await repo.listCycles()]);
    const second = await seedSchemes(repo);
    assert.ok(second.schemes.every((s) => !s.created) && second.cycles.every((c) => !c.created));
    assert.deepEqual(second.schemes.map((s) => s.configHash), first.schemes.map((s) => s.configHash));
    assert.equal(JSON.stringify([await repo.listSchemes(), await repo.listCycles()]), snapshot);
  });

  it('reseeding after a cycle has opened/closed is not a conflict', async () => {
    const repo = createInMemoryRepository();
    await seedSchemes(repo);
    await repo.setCycleStatus('NFST-2026-27', 'CLOSED');
    const again = await seedSchemes(repo);
    assert.ok(again.cycles.every((c) => !c.created));
    assert.equal((await repo.findCycle('NFST-2026-27')).status, 'CLOSED');
  });

  it('refuses to overwrite a published version with edited seed data', async () => {
    const repo = createInMemoryRepository();
    await seedSchemes(repo);
    const edited = getSchemeSeedData();
    edited.schemes[0].rules.all[0].value = 'PVTG';
    await rejectsWith(seedSchemes(repo, edited), 409, 'SCHEME_VERSION_CONFLICT');
    assert.equal((await repo.findScheme('NFST', 'demo-v1')).rules.all[0].value, 'ST');
  });
});

describe('integration hand-offs', () => {
  const service = createSchemesService({ repository: createFixtureRepository() });

  it('getCycleConfiguration gives M3 documents and M5 merit strategy for the exact version', async () => {
    const nos = await service.getCycleConfiguration('NOS-2026-27');
    assert.equal(nos.schemeVersion, 'demo-v1');
    assert.equal(nos.configHash, computeConfigHash(loadDemoFixtures().schemes[1]));
    assert.ok(nos.documentRequirements.some((d) => d.type === 'INCOME_CERTIFICATE'));
    assert.deepEqual(nos.meritStrategy.sortKeys.map((k) => [k.field, k.direction]), [
      ['admission.institutionQsRank', 'ASC'], ['academics.qualifyingPercent', 'DESC'],
    ]);
    const nfst = await service.getCycleConfiguration('NFST-2026-27');
    assert.ok(!nfst.documentRequirements.some((d) => d.type === 'INCOME_CERTIFICATE'));
    assert.throws(() => { nos.meritStrategy.sortKeys.pop(); }, TypeError);
    await rejectsWith(service.getCycleConfiguration('NOPE'), 404, 'CYCLE_NOT_FOUND');
  });

  it('getRuleSources gives M4 every stable check id with source text and no outcomes', async () => {
    const sources = await service.getRuleSources('NOS-2026-27');
    const [, nos] = loadDemoFixtures().schemes;
    assert.deepEqual(sources.checks.map((c) => c.checkId), validateRule(nos.rules).checkIds);
    for (const c of sources.checks) {
      assert.ok(c.sourceText.length > 0, c.checkId);
      assert.equal('outcome' in c, false);
    }
    const income = sources.checks.find((c) => c.checkId === 'NOS.INCOME_MAX');
    assert.deepEqual(
      { field: income.field, operator: income.operator, expected: income.expected, kind: income.kind, parentId: income.parentId },
      { field: 'profile.familyIncome', operator: 'lte', expected: 600000, kind: 'CONDITION', parentId: 'NOS.ROOT' },
    );
    assert.equal(sources.checks.find((c) => c.checkId === 'NOS.AGE_LIMIT').type, 'any');
    assert.throws(() => { sources.checks.push({ checkId: 'AI.FAKE' }); }, TypeError);
  });

  it('buildRuleSourceRegistry is deterministic for a version', () => {
    const [nfst] = loadDemoFixtures().schemes;
    assert.deepEqual(buildRuleSourceRegistry(nfst), buildRuleSourceRegistry(structuredClone(nfst)));
  });
});
