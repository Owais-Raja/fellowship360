// Mongoose and in-memory repositories for M5 review records.
const clone = (value) => (value == null ? null : structuredClone(value));
const opts = (session) => (session && !session.memory ? { session } : {});

export function emptyReviewRecord(applicationId) {
  return {
    applicationId,
    confirmedInputs: [],
    eligibility: null,
    verifications: [],
    resolutions: [],
    decisions: [],
    reviewNotes: []
  };
}

function fromDoc(doc) {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { applicationId: _id, ...rest };
}

export function createMongooseReviewRepository({ ReviewRecord }) {
  return {
    async findByApplicationId(applicationId, { session } = {}) {
      if (typeof applicationId !== 'string') return null;
      return fromDoc(await ReviewRecord.findById(applicationId, null, opts(session)).lean());
    },

    async findByApplicationIds(applicationIds, { session } = {}) {
      const ids = Array.isArray(applicationIds) ? applicationIds.filter((id) => typeof id === 'string') : [];
      if (!ids.length) return [];
      const docs = await ReviewRecord.find({ _id: { $in: ids } }, null, opts(session)).lean();
      return docs.map(fromDoc);
    },

    async deleteByApplicationId(applicationId) {
      if (typeof applicationId === 'string') await ReviewRecord.deleteOne({ _id: applicationId });
    },

    async save(record, { session } = {}) {
      const { applicationId, ...fields } = record;
      const updated = await ReviewRecord.findOneAndUpdate(
        { _id: applicationId },
        { $set: { ...fields, updatedAt: fields.updatedAt ?? new Date() } },
        { upsert: true, new: true, runValidators: true, ...opts(session) }
      ).lean();
      return fromDoc(updated);
    }
  };
}

export function createMemoryReviewRepository({ records = [] } = {}) {
  const store = new Map(records.map((item) => [item.applicationId, clone(item)]));
  return {
    async findByApplicationId(applicationId) {
      if (typeof applicationId !== 'string') return null;
      return clone(store.get(applicationId) ?? null);
    },

    async findByApplicationIds(applicationIds) {
      const ids = Array.isArray(applicationIds) ? applicationIds : [];
      return ids.map((id) => clone(store.get(id))).filter(Boolean);
    },

    async deleteByApplicationId(applicationId) {
      store.delete(applicationId);
    },

    async save(record) {
      const saved = clone({ ...emptyReviewRecord(record.applicationId), ...record });
      store.set(saved.applicationId, saved);
      return clone(saved);
    }
  };
}
