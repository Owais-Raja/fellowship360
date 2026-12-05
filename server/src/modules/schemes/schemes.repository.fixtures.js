// Demo fixtures loaded into the in-memory repository. Used by tests and as a
// stand-in until the Mongoose repository exists.

import { readFileSync } from 'node:fs';
import { createInMemoryRepository } from './schemes.repository.memory.js';

const loadFixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

/** Fresh, mutable copies of the demo scheme versions and cycles. */
export function loadDemoFixtures() {
  return {
    schemes: [loadFixture('nfst.demo-v1.json'), loadFixture('nos.demo-v1.json')],
    cycles: loadFixture('cycles.demo.json'),
  };
}

/**
 * @param {{ schemes: object[], cycles: object[] }} [data]
 */
export function createFixtureRepository(data = loadDemoFixtures()) {
  return createInMemoryRepository(data);
}
