// Mongoose `aiAnalyses` repository: validated reports plus safe run metadata.
// Never authoritative for eligibility, documents, deficiencies or decisions.
import mongoose from 'mongoose';

export const AI_ANALYSIS_MODEL_NAME = 'AiAnalysis';
const { Mixed } = mongoose.Schema.Types;

export function defineAnalysisModels(db) {
  if (db.models[AI_ANALYSIS_MODEL_NAME]) return { AiAnalysis: db.models[AI_ANALYSIS_MODEL_NAME] };
  const schema = new mongoose.Schema({
    analysisId: { type: String, required: true, unique: true },
    sequence: { type: Number, default: 0 },
    applicationId: { type: String, required: true },
    audience: { type: String, required: true, enum: ['APPLICANT', 'OFFICER'] },
    status: { type: String, required: true, enum: ['COMPLETED', 'FAILED'] },
    sourceFingerprint: { type: String, required: true },
    applicationRevision: { type: Number, required: true },
    schemeVersion: { type: String, required: true },
    generatedAt: { type: String, required: true },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    promptVersion: { type: String, required: true },
    requestedBy: { type: String, required: true },
    summary: { type: String, required: true },
    findings: { type: Mixed, default: () => [] },
    correctionDrafts: { type: Mixed, default: () => [] },
    limitations: { type: Mixed, default: () => [] },
    checklist: { type: Mixed, default: () => [] },
    ruleChecks: { type: Mixed, default: () => [] },
    evidence: { type: Mixed, default: () => [] },
    usage: { type: Mixed, default: null },
    toolTrace: { type: Mixed, default: () => [] }
  }, { collection: 'aiAnalyses', versionKey: false, minimize: false, bufferCommands: false });
  schema.index({ applicationId: 1, audience: 1, sourceFingerprint: 1, provider: 1, model: 1, promptVersion: 1 });
  schema.index({ applicationId: 1, audience: 1, generatedAt: -1 });
  return { AiAnalysis: db.model(AI_ANALYSIS_MODEL_NAME, schema) };
}

const toRecord = (doc) => {
  if (!doc) return null;
  const record = { ...doc };
  delete record._id;
  return record;
};

export function createMongooseAnalysisRepository({ AiAnalysis }) {
  return {
    async create(record) {
      return toRecord((await AiAnalysis.create(record)).toObject());
    },
    async deleteByApplication(applicationId) {
      if (typeof applicationId === 'string') await AiAnalysis.deleteMany({ applicationId });
    },
    async findById(analysisId) {
      return toRecord(await AiAnalysis.findOne({ analysisId }).lean());
    },
    async findCached({ applicationId, audience, sourceFingerprint, provider, model, promptVersion }) {
      return toRecord(await AiAnalysis.findOne({ applicationId, audience, sourceFingerprint, provider, model, promptVersion }).sort({ generatedAt: -1 }).lean());
    },
    async findLatest({ applicationId, audience }) {
      return toRecord(await AiAnalysis.findOne({ applicationId, audience }).sort({ generatedAt: -1, _id: -1 }).lean());
    }
  };
}
