// In-memory OCR extraction repository: tests and fixture mode only, never the integration/demo store.
// Same interface as ocr.repository.mongoose.js.
import { OCR_STATUS } from '../../shared/enums.js';

export function createMemoryOcrRepository() {
  const records = new Map();
  const copy = (record) => (record ? structuredClone(record) : null);
  return {
    async create(record) {
      const clash = [...records.values()].some((r) => r.documentId === record.documentId && r.documentVersion === record.documentVersion && r.extractionVersion === record.extractionVersion);
      if (clash) throw Object.assign(new Error('duplicate extraction version'), { code: 11000 });
      records.set(record.extractionId, structuredClone(record));
      return copy(record);
    },
    async findLatest({ documentId, documentVersion }) {
      return copy([...records.values()]
        .filter((r) => r.documentId === documentId && r.documentVersion === documentVersion)
        .sort((a, b) => b.extractionVersion - a.extractionVersion)[0]);
    },
    /** Compare-and-set: only a PROCESSING record can be finished. Returns the updated record or null. */
    async finishIfProcessing(extractionId, patch) {
      const record = records.get(extractionId);
      if (!record || record.status !== OCR_STATUS.PROCESSING) return null;
      Object.assign(record, structuredClone(patch));
      return copy(record);
    },
    async deleteByApplication(applicationId) {
      for (const [key, record] of records) if (record.applicationId === applicationId) records.delete(key);
    },
    async failAllProcessing(patch) {
      let count = 0;
      for (const record of records.values()) {
        if (record.status === OCR_STATUS.PROCESSING) { Object.assign(record, structuredClone(patch)); count += 1; }
      }
      return count;
    }
  };
}
