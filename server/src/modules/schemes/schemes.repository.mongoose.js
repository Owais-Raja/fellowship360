// MongoDB repository for schemes and cycles. Same async interface and same
// version rules (schemes.repository.rules.js) as the in-memory repository.
// Returned records are plain, deeply frozen objects in the fixture shape
// (storage metadata such as _id, configHash and timestamps is stripped).

import { deepFreeze } from './utils/deepFreeze.js';
import {
  assertCycleTransition,
  assertCycleValid,
  assertPublishable,
  pickCycleContent,
  pickSchemeContent,
  resolveRecreate,
  resolveRepublish,
  schemeKey,
} from './schemes.repository.rules.js';
import { SchemeError } from './schemes.errors.js';

const DUPLICATE_KEY = 11000;

const toScheme = (doc) => (doc ? deepFreeze(pickSchemeContent(doc)) : null);
const toCycle = (doc) => (doc ? deepFreeze(pickCycleContent({ ...doc, id: doc._id })) : null);

/**
 * @param {{ SchemeVersion: import('mongoose').Model, ApplicationCycle: import('mongoose').Model }} models
 *   from defineSchemeModels(connection)
 */
export function createMongooseRepository({ SchemeVersion, ApplicationCycle }) {
  const findSchemeDoc = (code, version) => SchemeVersion.findOne({ code, version }).lean();
  const findCycleDoc = (id) => ApplicationCycle.findById(id).lean();

  return {
    async listSchemes() {
      return (await SchemeVersion.find({}).sort({ publishedAt: 1, _id: 1 }).lean()).map(toScheme);
    },

    async findScheme(code, version) {
      if (typeof code !== 'string' || typeof version !== 'string') return null;
      return toScheme(await findSchemeDoc(code, version));
    },

    async listCycles({ schemeCode } = {}) {
      const filter = typeof schemeCode === 'string' ? { schemeCode } : {};
      return (await ApplicationCycle.find(filter).sort({ year: 1, _id: 1 }).lean()).map(toCycle);
    },

    async findCycle(id) {
      if (typeof id !== 'string') return null;
      return toCycle(await findCycleDoc(id));
    },

    /** @returns {Promise<{ created: boolean, configHash: string }>} */
    async publishSchemeVersion(scheme) {
      const configHash = assertPublishable(scheme);
      const key = schemeKey(scheme.code, scheme.version);
      const result = resolveRepublish(await findSchemeDoc(scheme.code, scheme.version), configHash, key);
      if (!result.created) return result;
      try {
        await SchemeVersion.create({ ...structuredClone(pickSchemeContent(scheme)), configHash });
        return result;
      } catch (err) {
        // Another process published the same version concurrently: apply the same rules to what it stored.
        if (err?.code === DUPLICATE_KEY) return resolveRepublish(await findSchemeDoc(scheme.code, scheme.version), configHash, key);
        throw err;
      }
    },

    /** @returns {Promise<{ created: boolean }>} */
    async createCycle(cycle) {
      const published = await SchemeVersion.find({}, { code: 1, version: 1, _id: 0 }).lean();
      assertCycleValid(cycle, published);
      const result = resolveRecreate(toCycle(await findCycleDoc(cycle.id)), cycle);
      if (!result.created) return result;
      const { id, ...rest } = structuredClone(pickCycleContent(cycle));
      try {
        await ApplicationCycle.create({ _id: id, ...rest });
        return result;
      } catch (err) {
        if (err?.code === DUPLICATE_KEY) return resolveRecreate(toCycle(await findCycleDoc(cycle.id)), cycle);
        throw err;
      }
    },

    async setCycleStatus(id, status) {
      const current = toCycle(await findCycleDoc(id));
      if (!current) throw new SchemeError(404, 'CYCLE_NOT_FOUND', `No cycle ${id}`);
      if (current.status === status) return current;
      assertCycleTransition(current, status);
      // Conditional on the status we checked, so a concurrent change cannot be overwritten.
      const updated = await ApplicationCycle.findOneAndUpdate(
        { _id: id, status: current.status },
        { $set: { status } },
        { returnDocument: 'after', runValidators: true },
      ).lean();
      if (!updated) throw new SchemeError(409, 'CYCLE_STATUS_CHANGED', `Cycle ${id} changed status; reload and retry`);
      return toCycle(updated);
    },
  };
}
