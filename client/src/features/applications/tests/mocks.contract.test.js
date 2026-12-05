// @vitest-environment node
// Guards against drift: the client's application fixtures must equal what the
// real M3 server code returns. If this fails, regenerate them with
//   node client/src/features/applications/mocks/writeFixtures.mjs
import { describe, expect, it } from 'vitest';
import fixtures from '../mocks/applicationFixtures.json';
import { buildApplicationFixtures } from '../mocks/buildFixtures.js';

describe('client application fixtures match the server', () => {
  it('every recorded response equals the server output', async () => {
    expect(fixtures).toEqual(JSON.parse(JSON.stringify(await buildApplicationFixtures())));
  });
});
