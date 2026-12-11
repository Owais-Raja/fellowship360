// In-memory repository with the same interface and rules as the Mongoose one.
// withTransaction restores every record if the callback throws, so tests see
// the same all-or-nothing behaviour as a MongoDB transaction.

import { createConflictError } from '../../shared/errors.js';
import {
  DUPLICATE_APPLICATION_MESSAGE,
  DUPLICATE_DOCUMENT_MESSAGE
} from './applications.repository.rules.js';

const clone = (value) => (value == null ? null : structuredClone(value));

export function createMemoryApplicationsRepository({ applications = [], documents = [] } = {}) {
  let apps = new Map(applications.map((record) => [record.id, clone(record)]));
  let docs = new Map(documents.map((record) => [record.id, clone(record)]));

  const findAppBy = (predicate) => clone([...apps.values()].find(predicate) ?? null);
  // Transactions run one at a time, so a rollback can never undo another request's committed writes.
  let queue = Promise.resolve();

  return {
    withTransaction(work) {
      const run = queue.then(async () => {
        const snapshot = { apps: clone(apps), docs: clone(docs) };
        try {
          return await work({ memory: true });
        } catch (error) {
          apps = snapshot.apps;
          docs = snapshot.docs;
          throw error;
        }
      });
      queue = run.catch(() => {});
      return run;
    },

    async createApplication(record) {
      if (apps.has(record.id)) throw createConflictError(DUPLICATE_APPLICATION_MESSAGE);
      const duplicate = [...apps.values()].some((app) => app.ownerId === record.ownerId
        && app.schemeCode === record.schemeCode && app.cycleId === record.cycleId);
      if (duplicate) throw createConflictError(DUPLICATE_APPLICATION_MESSAGE);
      apps.set(record.id, clone(record));
      return clone(record);
    },

    async findApplication(id) {
      return typeof id === 'string' ? clone(apps.get(id) ?? null) : null;
    },

    async findApplicationForOwner({ ownerId, schemeCode, cycleId }) {
      if ([ownerId, schemeCode, cycleId].some((value) => typeof value !== 'string')) return null;
      return findAppBy((app) => app.ownerId === ownerId && app.schemeCode === schemeCode && app.cycleId === cycleId);
    },

    async findApplicationByDeficiency(deficiencyId) {
      if (typeof deficiencyId !== 'string') return null;
      return findAppBy((app) => app.deficiencies.some((item) => item.id === deficiencyId));
    },

    async listApplicationsByOwner(ownerId) {
      if (typeof ownerId !== 'string') return [];
      return [...apps.values()].filter((app) => app.ownerId === ownerId)
        .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id)).map(clone);
    },

    async listApplications({ schemeCode, statuses } = {}) {
      return [...apps.values()]
        .filter((app) => (typeof schemeCode !== 'string' || app.schemeCode === schemeCode)
          && (!Array.isArray(statuses) || statuses.includes(app.status)))
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).map(clone);
    },

    /** Saves only if the stored revision still equals expectedRevision; otherwise returns null. */
    async updateApplication(record, { expectedRevision }) {
      const current = apps.get(record.id);
      if (!current || current.revision !== expectedRevision) return null;
      const next = { ...clone(record), ownerId: current.ownerId, schemeCode: current.schemeCode, cycleId: current.cycleId,
        schemeVersion: current.schemeVersion, configHash: current.configHash, createdAt: current.createdAt };
      apps.set(record.id, next);
      return clone(next);
    },

    async deleteApplication(id, { expectedRevision } = {}) {
      const current = apps.get(id);
      if (!current || current.revision !== expectedRevision) return false;
      apps.delete(id);
      return true;
    },

    async deleteDocuments(applicationId) {
      const removed = [...docs.values()].filter((doc) => doc.applicationId === applicationId);
      for (const doc of removed) docs.delete(doc.id);
      return removed.map(clone);
    },

    async createDocument(record) {
      const duplicate = docs.has(record.id) || [...docs.values()].some((doc) => doc.applicationId === record.applicationId && doc.type === record.type);
      if (duplicate) throw createConflictError(DUPLICATE_DOCUMENT_MESSAGE);
      docs.set(record.id, clone(record));
      return clone(record);
    },

    async findDocument(id) {
      return typeof id === 'string' ? clone(docs.get(id) ?? null) : null;
    },

    async findDocumentByType(applicationId, type) {
      if (typeof applicationId !== 'string' || typeof type !== 'string') return null;
      return clone([...docs.values()].find((doc) => doc.applicationId === applicationId && doc.type === type) ?? null);
    },

    async listDocuments(applicationId) {
      if (typeof applicationId !== 'string') return [];
      return [...docs.values()].filter((doc) => doc.applicationId === applicationId)
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).map(clone);
    },

    /** Saves only if the stored currentVersion still equals expectedVersion; otherwise returns null. */
    async updateDocument(record, { expectedVersion }) {
      const current = docs.get(record.id);
      if (!current || current.currentVersion !== expectedVersion) return null;
      const next = { ...clone(record), applicationId: current.applicationId, ownerId: current.ownerId,
        type: current.type, createdAt: current.createdAt };
      docs.set(record.id, next);
      return clone(next);
    }
  };
}
