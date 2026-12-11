// In-memory aiAnalyses repository: tests and fixture mode only. Same interface as analysis.repository.mongoose.js.
export function createMemoryAnalysisRepository() {
  const records = new Map();
  const copy = (record) => (record ? structuredClone(record) : null);
  return {
    async create(record) {
      records.set(record.analysisId, structuredClone(record));
      return copy(record);
    },
    async deleteByApplication(applicationId) {
      for (const [key, record] of records) if (record.applicationId === applicationId) records.delete(key);
    },
    async findById(analysisId) {
      return copy(records.get(analysisId));
    },
    /** Cache lookup: same case, audience, source fingerprint, provider, model and prompt version. */
    async findCached({ applicationId, audience, sourceFingerprint, provider, model, promptVersion }) {
      return copy([...records.values()]
        .filter((r) => r.applicationId === applicationId && r.audience === audience && r.sourceFingerprint === sourceFingerprint
          && r.provider === provider && r.model === model && r.promptVersion === promptVersion)
        .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt) || b.sequence - a.sequence)[0]);
    },
    async findLatest({ applicationId, audience }) {
      return copy([...records.values()]
        .filter((r) => r.applicationId === applicationId && r.audience === audience)
        .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt) || b.sequence - a.sequence)[0]);
    }
  };
}
