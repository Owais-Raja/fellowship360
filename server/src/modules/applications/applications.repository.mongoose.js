// MongoDB repository for applications and documents. Same interface as the
// in-memory repository. Writes are conditional on the revision (applications)
// or current version (documents) the service read, so a concurrent change is
// never overwritten. withTransaction needs a replica set (Atlas or a local
// replica set), the same requirement as registration and seeding.

import { createConflictError } from '../../shared/errors.js';
import {
  DUPLICATE_APPLICATION_MESSAGE,
  DUPLICATE_DOCUMENT_MESSAGE,
  MUTABLE_APPLICATION_FIELDS,
  MUTABLE_DOCUMENT_FIELDS
} from './applications.repository.rules.js';

const DUPLICATE_KEY = 11000;

function fromDoc(doc) {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
}

function toDoc(record) {
  const { id, ...rest } = record;
  return { _id: id, ...rest };
}

const pick = (record, fields) => Object.fromEntries(fields.filter((field) => field in record).map((field) => [field, record[field]]));
const opts = (session) => (session && !session.memory ? { session } : {});

/**
 * @param {{ Application: import('mongoose').Model, ApplicationDocument: import('mongoose').Model }} models
 * @param {import('mongoose').Connection} connection used to start transactions
 */
export function createMongooseApplicationsRepository({ Application, ApplicationDocument }, connection) {
  if (!connection || typeof connection.startSession !== 'function') {
    throw new TypeError('createMongooseApplicationsRepository needs a mongoose Connection');
  }

  async function insert(Model, record, session, message) {
    try {
      await Model.create([toDoc(record)], opts(session));
      return record;
    } catch (error) {
      if (error?.code === DUPLICATE_KEY) throw createConflictError(message);
      throw error;
    }
  }

  return {
    async withTransaction(work) {
      const session = await connection.startSession();
      try {
        let result;
        await session.withTransaction(async () => {
          result = await work(session);
        });
        return result;
      } finally {
        await session.endSession();
      }
    },

    createApplication: (record, { session } = {}) => insert(Application, record, session, DUPLICATE_APPLICATION_MESSAGE),

    async findApplication(id, { session } = {}) {
      if (typeof id !== 'string') return null;
      return fromDoc(await Application.findById(id, null, opts(session)).lean());
    },

    async findApplicationForOwner({ ownerId, schemeCode, cycleId }, { session } = {}) {
      if ([ownerId, schemeCode, cycleId].some((value) => typeof value !== 'string')) return null;
      return fromDoc(await Application.findOne({ ownerId, schemeCode, cycleId }, null, opts(session)).lean());
    },

    async findApplicationByDeficiency(deficiencyId, { session } = {}) {
      if (typeof deficiencyId !== 'string') return null;
      return fromDoc(await Application.findOne({ 'deficiencies.id': deficiencyId }, null, opts(session)).lean());
    },

    async listApplicationsByOwner(ownerId) {
      if (typeof ownerId !== 'string') return [];
      return (await Application.find({ ownerId }).sort({ createdAt: -1, _id: 1 }).lean()).map(fromDoc);
    },

    async listApplications({ schemeCode, statuses } = {}) {
      const filter = {};
      if (typeof schemeCode === 'string') filter.schemeCode = schemeCode;
      if (Array.isArray(statuses)) filter.status = { $in: statuses.filter((status) => typeof status === 'string') };
      return (await Application.find(filter).sort({ createdAt: 1, _id: 1 }).lean()).map(fromDoc);
    },

    async updateApplication(record, { expectedRevision, session } = {}) {
      const updated = await Application.findOneAndUpdate(
        { _id: record.id, revision: expectedRevision },
        { $set: pick(record, MUTABLE_APPLICATION_FIELDS) },
        { new: true, runValidators: true, ...opts(session) }
      ).lean();
      return fromDoc(updated);
    },

    /** Deletes the application only if its revision still matches. Returns true when a record was removed. */
    async deleteApplication(id, { expectedRevision, session } = {}) {
      const result = await Application.deleteOne({ _id: id, revision: expectedRevision }, opts(session));
      return result.deletedCount === 1;
    },

    /** Removes every document record of an application and returns what was removed (the caller deletes the files). */
    async deleteDocuments(applicationId, { session } = {}) {
      const removed = await ApplicationDocument.find({ applicationId }, null, opts(session)).lean();
      await ApplicationDocument.deleteMany({ applicationId }, opts(session));
      return removed.map(fromDoc);
    },

    createDocument: (record, { session } = {}) => insert(ApplicationDocument, record, session, DUPLICATE_DOCUMENT_MESSAGE),

    async findDocument(id, { session } = {}) {
      if (typeof id !== 'string') return null;
      return fromDoc(await ApplicationDocument.findById(id, null, opts(session)).lean());
    },

    async findDocumentByType(applicationId, type, { session } = {}) {
      if (typeof applicationId !== 'string' || typeof type !== 'string') return null;
      return fromDoc(await ApplicationDocument.findOne({ applicationId, type }, null, opts(session)).lean());
    },

    async listDocuments(applicationId, { session } = {}) {
      if (typeof applicationId !== 'string') return [];
      return (await ApplicationDocument.find({ applicationId }, null, opts(session)).sort({ createdAt: 1, _id: 1 }).lean()).map(fromDoc);
    },

    async updateDocument(record, { expectedVersion, session } = {}) {
      const updated = await ApplicationDocument.findOneAndUpdate(
        { _id: record.id, currentVersion: expectedVersion },
        { $set: pick(record, MUTABLE_DOCUMENT_FIELDS) },
        { new: true, runValidators: true, ...opts(session) }
      ).lean();
      return fromDoc(updated);
    }
  };
}
