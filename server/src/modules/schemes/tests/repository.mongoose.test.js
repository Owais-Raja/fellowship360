// Runs the repository contract against a real MongoDB (mongodb-memory-server,
// a throwaway local server; never a configured or shared database), plus the
// database-level immutability guards. Skips, and says so, when mongoose or
// mongodb-memory-server are not installed (before the lead's scaffold).

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { defineSchemeModels, ImmutableRecordError } from '../schemes.models.js';
import { createMongooseRepository } from '../schemes.repository.mongoose.js';
import { seedSchemes } from '../seeds/schemes.seed.js';
import { loadDemoFixtures } from '../schemes.repository.fixtures.js';
import { defineRepositoryContract } from './repositoryContract.js';

let mongoose;
let MongoMemoryServer;
try {
  mongoose = (await import('mongoose')).default;
  ({ MongoMemoryServer } = await import('mongodb-memory-server'));
} catch {
  mongoose = null;
}
const skip = mongoose && MongoMemoryServer ? false : 'mongoose and mongodb-memory-server are not installed yet';

describe('mongoose repository', { skip }, () => {
  let server;
  let base;
  let dbCounter = 0;

  // Each test gets its own empty database on the throwaway server: nothing is ever dropped.
  const freshModels = async () => {
    const conn = base.useDb(`schemes_test_${(dbCounter += 1)}`, { useCache: false });
    const models = defineSchemeModels(conn);
    await Promise.all([models.SchemeVersion.init(), models.ApplicationCycle.init()]);
    return models;
  };

  before(async () => {
    server = await MongoMemoryServer.create();
    base = await mongoose.createConnection(server.getUri()).asPromise();
  });
  after(async () => {
    await base?.close();
    await server?.stop();
  });

  describe('contract', () => {
    defineRepositoryContract(async () => createMongooseRepository(await freshModels()));
  });

  describe('database-level guards', () => {
    it('published versions cannot be updated, replaced or deleted directly', async () => {
      const models = await freshModels();
      await seedSchemes(createMongooseRepository(models));
      const { SchemeVersion } = models;
      await assert.rejects(SchemeVersion.updateOne({ code: 'NOS' }, { $set: { 'rules.all.1.value': 1 } }), ImmutableRecordError);
      await assert.rejects(SchemeVersion.findOneAndUpdate({ code: 'NOS' }, { $set: { name: 'x' } }), ImmutableRecordError);
      await assert.rejects(SchemeVersion.replaceOne({ code: 'NOS' }, {}), ImmutableRecordError);
      await assert.rejects(SchemeVersion.deleteMany({}), ImmutableRecordError);
      const doc = await SchemeVersion.findOne({ code: 'NFST' });
      doc.name = 'changed';
      await assert.rejects(doc.save(), ImmutableRecordError);
      await assert.rejects(doc.deleteOne(), ImmutableRecordError);
      assert.equal(await SchemeVersion.countDocuments(), 2);
    });

    it('cycles allow status-only updates and nothing else', async () => {
      const models = await freshModels();
      await seedSchemes(createMongooseRepository(models));
      const { ApplicationCycle } = models;
      await assert.rejects(ApplicationCycle.updateOne({ _id: 'NOS-2026-27' }, { $set: { schemeVersion: 'demo-v2' } }), ImmutableRecordError);
      await assert.rejects(ApplicationCycle.updateOne({ _id: 'NOS-2026-27' }, { $set: { status: 'CLOSED', ageAsOfDate: '2020-01-01' } }), ImmutableRecordError);
      await assert.rejects(ApplicationCycle.deleteOne({ _id: 'NOS-2026-27' }), ImmutableRecordError);
      await assert.rejects(ApplicationCycle.updateOne({ _id: 'missing-cycle' }, { $set: { status: 'CLOSED' } }, { upsert: true }), ImmutableRecordError);
      await ApplicationCycle.updateOne({ _id: 'NOS-2026-27' }, { $set: { status: 'CLOSED' } });
      assert.equal((await ApplicationCycle.findById('NOS-2026-27').lean()).status, 'CLOSED');
    });

    it('enforces the unique code+version index and rejects unknown fields', async () => {
      const { SchemeVersion } = await freshModels();
      const [nfst] = loadDemoFixtures().schemes;
      const hash = `sha256:${'a'.repeat(64)}`;
      await SchemeVersion.create({ ...nfst, configHash: hash });
      await assert.rejects(SchemeVersion.create({ ...nfst, configHash: hash }), (err) => err.code === 11000);
      await assert.rejects(SchemeVersion.create({ ...nfst, version: 'demo-v3', configHash: hash, secret: 1 }));
    });

    it('rejects an invalid rule tree at the schema level too', async () => {
      const { SchemeVersion } = await freshModels();
      const [nfst] = loadDemoFixtures().schemes;
      await assert.rejects(
        SchemeVersion.create({ ...nfst, rules: { id: 'NFST.ROOT', all: [] }, configHash: `sha256:${'b'.repeat(64)}` }),
        (err) => err.name === 'ValidationError',
      );
    });
  });
});
