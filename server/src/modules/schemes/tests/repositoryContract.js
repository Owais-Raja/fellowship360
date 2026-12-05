// Behaviour every scheme repository must have (in-memory and Mongoose).
// Not a test file itself: repository.*.test.js files call defineRepositoryContract.

import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { computeConfigHash } from '../rules/configHash.js';
import { loadDemoFixtures } from '../schemes.repository.fixtures.js';
import { createSchemesService } from '../schemes.service.js';
import { seedSchemes } from '../seeds/schemes.seed.js';
import { SchemeError } from '../schemes.errors.js';

const golden = JSON.parse(readFileSync(new URL('./regression/golden.json', import.meta.url), 'utf8'));
const examples = JSON.parse(readFileSync(new URL('../fixtures/api-examples.json', import.meta.url), 'utf8'));

async function rejectsWith(promise, status, code) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof SchemeError, String(err));
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

const nosV2 = () => {
  const v2 = structuredClone(loadDemoFixtures().schemes[1]);
  v2.version = 'demo-v2';
  v2.rules.all.find((n) => n.id === 'NOS.INCOME_MAX').value = 800000;
  return v2;
};
const nos2027 = {
  id: 'NOS-2027-28', schemeCode: 'NOS', schemeVersion: 'demo-v2', year: 2027, status: 'UPCOMING',
  opensOn: '2027-12-01', closesOn: '2028-01-31', ageAsOfDate: '2028-04-01',
  quota: { demoOnly: true, seats: 3, note: 'Synthetic demo figure; no automatic quota allocation.' },
};

/**
 * @param {() => Promise<object>} createEmptyRepository returns a fresh, empty repository per test
 */
export function defineRepositoryContract(createEmptyRepository) {
  const seeded = async () => {
    const repo = await createEmptyRepository();
    await seedSchemes(repo);
    return repo;
  };

  it('round-trips fixtures exactly (same content and config hash)', async () => {
    const repo = await seeded();
    const { schemes, cycles } = loadDemoFixtures();
    for (const s of schemes) {
      const stored = await repo.findScheme(s.code, s.version);
      assert.deepEqual(JSON.parse(JSON.stringify(stored)), s);
      assert.equal(computeConfigHash(stored), golden.configHashes[`${s.code}@${s.version}`]);
    }
    for (const c of cycles) assert.deepEqual(JSON.parse(JSON.stringify(await repo.findCycle(c.id))), c);
    assert.deepEqual((await repo.listSchemes()).map((s) => s.code), ['NFST', 'NOS']);
    assert.deepEqual((await repo.listCycles({ schemeCode: 'NOS' })).map((c) => c.id), ['NOS-2026-27']);
    assert.equal(await repo.findScheme('NOS', 'demo-v9'), null);
    assert.equal(await repo.findCycle('NOPE'), null);
  });

  it('returns frozen records', async () => {
    const repo = await seeded();
    const s = await repo.findScheme('NFST', 'demo-v1');
    assert.throws(() => { s.rules.all[0].value = 'X'; }, TypeError);
    const c = await repo.findCycle('NFST-2026-27');
    assert.throws(() => { c.schemeVersion = 'demo-v2'; }, TypeError);
  });

  it('seeding is idempotent', async () => {
    const repo = await seeded();
    const again = await seedSchemes(repo);
    assert.ok(again.schemes.every((s) => !s.created) && again.cycles.every((c) => !c.created));
    assert.equal((await repo.listSchemes()).length, 2);
    assert.equal((await repo.listCycles()).length, 2);
  });

  it('a changed published version is rejected and left untouched', async () => {
    const repo = await seeded();
    const changed = loadDemoFixtures().schemes[1];
    changed.rules.all[1].value = 900000;
    await rejectsWith(repo.publishSchemeVersion(changed), 409, 'SCHEME_VERSION_CONFLICT');
    assert.equal(computeConfigHash(await repo.findScheme('NOS', 'demo-v1')), golden.configHashes['NOS@demo-v1']);
  });

  it('rejects invalid and unpublished configurations', async () => {
    const repo = await createEmptyRepository();
    const [nfst] = loadDemoFixtures().schemes;
    await rejectsWith(repo.publishSchemeVersion({ ...nfst, rules: { id: 'NFST.ROOT', all: [] } }), 400, 'INVALID_SCHEME_CONFIG');
    await rejectsWith(repo.publishSchemeVersion({ ...nfst, status: 'DRAFT' }), 400, 'INVALID_SCHEME_CONFIG');
    assert.deepEqual(await repo.listSchemes(), []);
  });

  it('cycles must reference a published version and cannot be rebound', async () => {
    const repo = await seeded();
    await rejectsWith(repo.createCycle(nos2027), 400, 'INVALID_CYCLE_CONFIG');
    await repo.publishSchemeVersion(nosV2());
    const [, nosCycle] = loadDemoFixtures().cycles;
    await rejectsWith(repo.createCycle({ ...nosCycle, schemeVersion: 'demo-v2' }), 409, 'CYCLE_CONFLICT');
    assert.equal((await repo.createCycle(nos2027)).created, true);
    assert.equal((await repo.findCycle('NOS-2026-27')).schemeVersion, 'demo-v1');
  });

  it('cycle status moves forward only; reseeding after close is not a conflict', async () => {
    const repo = await seeded();
    await rejectsWith(repo.setCycleStatus('NFST-2026-27', 'UPCOMING'), 409, 'INVALID_CYCLE_TRANSITION');
    assert.equal((await repo.setCycleStatus('NFST-2026-27', 'CLOSED')).status, 'CLOSED');
    await rejectsWith(repo.setCycleStatus('NFST-2026-27', 'OPEN'), 409, 'INVALID_CYCLE_TRANSITION');
    await rejectsWith(repo.setCycleStatus('NOPE', 'OPEN'), 404, 'CYCLE_NOT_FOUND');
    const again = await seedSchemes(repo);
    assert.ok(again.cycles.every((c) => !c.created));
    assert.equal((await repo.findCycle('NFST-2026-27')).status, 'CLOSED');
  });

  it('serves the service exactly as the published API examples', async () => {
    const service = createSchemesService({ repository: await seeded(), now: () => new Date('2026-12-05T10:00:00.000Z') });
    const asJson = (v) => JSON.parse(JSON.stringify(v));
    assert.deepEqual(asJson(await service.listSchemes()), examples['GET /schemes'].response200.data);
    const evalExamples = examples['POST /schemes/:code/evaluate-eligibility'];
    for (const name of ['examplePass', 'exampleFail', 'exampleUnknown']) {
      const { request, response200 } = evalExamples[name];
      assert.deepEqual(asJson(await service.evaluateDeclared(request.params.code, request.body)), response200.data, name);
    }
  });

  it('old cycles keep evaluating against their own version', async () => {
    const repo = await seeded();
    await repo.publishSchemeVersion(nosV2());
    await repo.createCycle(nos2027);
    const service = createSchemesService({ repository: repo });
    const inputs = {
      profile: { category: 'ST', dateOfBirth: '1999-03-15', familyIncome: 700000 },
      academics: { qualifyingPercent: 68 },
      admission: { programLevel: 'MASTERS', institutionQsRank: 240 },
    };
    const old = await service.evaluateForCycle({ cycleId: 'NOS-2026-27', inputs, inputSource: 'DECLARED' });
    const fresh = await service.evaluateForCycle({ cycleId: 'NOS-2027-28', inputs, inputSource: 'DECLARED' });
    assert.deepEqual([old.schemeVersion, old.outcome], ['demo-v1', 'FAIL']);
    assert.deepEqual([fresh.schemeVersion, fresh.outcome], ['demo-v2', 'PASS']);
  });

  it('ignores non-string lookups (no query injection)', async () => {
    const repo = await seeded();
    assert.equal(await repo.findCycle({ $ne: null }), null);
    assert.equal(await repo.findScheme({ $ne: null }, 'demo-v1'), null);
  });
}
