/* global console, URL */
// Regenerates applicationFixtures.json from the real server code (synthetic data).
// Run from the repository root: node client/src/features/applications/mocks/writeFixtures.mjs
import { writeFile } from 'node:fs/promises';
import { buildApplicationFixtures } from './buildFixtures.js';

const fixtures = await buildApplicationFixtures();
await writeFile(new URL('./applicationFixtures.json', import.meta.url), `${JSON.stringify(fixtures, null, 2)}\n`);
console.log('Wrote applicationFixtures.json');
