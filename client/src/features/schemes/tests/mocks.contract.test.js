// @vitest-environment node
// Guards against drift: the client's mock fixtures must equal what the server
// module actually returns. Regenerate schemeFixtures.json if this fails.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import fixtures from '../mocks/schemeFixtures.json';
import { createSchemesService } from '../../../../../server/src/modules/schemes/schemes.service.js';
import { createFixtureRepository } from '../../../../../server/src/modules/schemes/schemes.repository.fixtures.js';

const examples = JSON.parse(readFileSync(new URL('../../../../../server/src/modules/schemes/fixtures/api-examples.json', import.meta.url), 'utf8'));
const service = createSchemesService({ repository: createFixtureRepository(), now: () => new Date('2026-12-05T10:00:00.000Z') });
const json = (v) => JSON.parse(JSON.stringify(v));

describe('client mock fixtures match the server', () => {
  it('list and details', async () => {
    expect(fixtures.list).toEqual(json(await service.listSchemes()));
    expect(fixtures.details.NFST).toEqual(json(await service.getScheme('NFST')));
    expect(fixtures.details.NOS).toEqual(json(await service.getScheme('NOS')));
  });

  it('evaluations are what the server evaluator returns for the example requests', async () => {
    for (const [name, ex] of Object.entries(fixtures.evaluations)) {
      const actual = await service.evaluateDeclared(ex.request.params.code, ex.request.body);
      expect(ex.data, name).toEqual(json(actual));
    }
  });

  it('error bodies equal the published examples', () => {
    const ev = examples['POST /schemes/:code/evaluate-eligibility'];
    expect(fixtures.errors).toEqual({
      schemeNotFound: examples['GET /schemes/:code'].response404,
      validation: ev.response400,
      cycleNotFound: ev.response404Cycle,
      unauthenticated: ev.response401,
    });
  });
});
