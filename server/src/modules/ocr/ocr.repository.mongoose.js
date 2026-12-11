// Mongoose `ocrExtractions` repository. The caller passes its mongoose instance or Connection
// (same pattern as M2's defineSchemeModels), so tests can use a throwaway database.
// Raw text, candidates and errors are stored; declared applicant values never are.
import mongoose from 'mongoose';

export const OCR_EXTRACTION_MODEL_NAME = 'OcrExtraction';
const { Mixed } = mongoose.Schema.Types;

export function defineOcrModels(db) {
  if (db.models[OCR_EXTRACTION_MODEL_NAME]) return { OcrExtraction: db.models[OCR_EXTRACTION_MODEL_NAME] };
  const schema = new mongoose.Schema({
    extractionId: { type: String, required: true, unique: true },
    documentId: { type: String, required: true },
    applicationId: { type: String, required: true },
    documentVersion: { type: Number, required: true, min: 1 },
    extractionVersion: { type: Number, required: true, min: 1 },
    status: { type: String, required: true, enum: ['NOT_STARTED', 'PROCESSING', 'COMPLETED', 'FAILED'] },
    source: { type: String, required: true, enum: ['LIVE_OCR', 'PREPROCESSED_SYNTHETIC'] },
    engine: { type: Mixed, required: true },
    requestedAt: { type: String, required: true },
    requestedBy: { type: String, required: true },
    completedAt: { type: String, default: null },
    durationMs: { type: Number, default: null },
    meanConfidence: { type: Number, default: null },
    rawText: { type: String, default: null },
    candidates: { type: Mixed, default: () => [] },
    error: { type: Mixed, default: null }
  }, { collection: 'ocrExtractions', versionKey: false, minimize: false, bufferCommands: false });
  // One record per extraction attempt of an exact document version; also the concurrency guard.
  schema.index({ documentId: 1, documentVersion: 1, extractionVersion: 1 }, { unique: true });
  schema.index({ status: 1 });
  return { OcrExtraction: db.model(OCR_EXTRACTION_MODEL_NAME, schema) };
}

const toRecord = (doc) => {
  if (!doc) return null;
  const record = { ...doc };
  delete record._id;
  return record;
};

export function createMongooseOcrRepository({ OcrExtraction }) {
  return {
    async create(record) {
      return toRecord((await OcrExtraction.create(record)).toObject());
    },
    async findLatest({ documentId, documentVersion }) {
      return toRecord(await OcrExtraction.findOne({ documentId, documentVersion }).sort({ extractionVersion: -1 }).lean());
    },
    async finishIfProcessing(extractionId, patch) {
      return toRecord(await OcrExtraction.findOneAndUpdate({ extractionId, status: 'PROCESSING' }, { $set: patch }, { new: true }).lean());
    },
    async deleteByApplication(applicationId) {
      if (typeof applicationId === 'string') await OcrExtraction.deleteMany({ applicationId });
    },
    async failAllProcessing(patch) {
      const result = await OcrExtraction.updateMany({ status: 'PROCESSING' }, { $set: patch });
      return result.modifiedCount;
    }
  };
}
