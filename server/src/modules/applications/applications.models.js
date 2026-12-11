// Mongoose models for M3: `applications` and `documents`. The caller passes its
// own mongoose instance or Connection (as M2 does), so tests can use a
// throwaway database:
//
//   const { Application, ApplicationDocument } = defineApplicationModels(mongoose);
//
// IDs are server-generated strings. Files are never stored here: a document
// version keeps only its generated storage key.

import {
  APPLICATION_STATUS,
  DEFICIENCY_STATUS,
  DOCUMENT_TYPES,
  DOCUMENT_VERIFICATION_STATUS,
  ROLES
} from '../../shared/enums.js';

export const APPLICATION_MODEL_NAME = 'Application';
export const DOCUMENT_MODEL_NAME = 'ApplicationDocument';

export function defineApplicationModels(db) {
  const existing = db.models ?? {};
  if (existing[APPLICATION_MODEL_NAME] && existing[DOCUMENT_MODEL_NAME]) {
    return { Application: existing[APPLICATION_MODEL_NAME], ApplicationDocument: existing[DOCUMENT_MODEL_NAME] };
  }
  const { Schema } = db.base ?? db;
  const sub = (definition) => new Schema(definition, { _id: false, strict: 'throw' });

  const deficiencySchema = sub({
    id: { type: String, required: true },
    status: { type: String, enum: Object.values(DEFICIENCY_STATUS), required: true },
    target: {
      type: sub({ field: String, documentId: String, documentVersion: Number }),
      required: true
    },
    reason: { type: String, required: true },
    expectedAction: String,
    sourceDocumentVersion: Number,
    response: {
      type: sub({ note: String, documentId: String, documentVersion: Number, respondedAt: Date, revision: Number }),
      default: null
    },
    createdAt: { type: Date, required: true },
    createdBy: { type: String, required: true },
    resolvedAt: Date,
    resolvedBy: String
  });

  const timelineSchema = sub({
    at: { type: Date, required: true },
    from: { type: String, default: null },
    to: { type: String, enum: Object.values(APPLICATION_STATUS), required: true },
    actorRole: { type: String, enum: Object.values(ROLES), required: true },
    revision: { type: Number, required: true },
    reason: String // officer's reason, stored only on a rejection
  });

  const applicationSchema = new Schema({
    _id: { type: String, required: true },
    ownerId: { type: String, required: true },
    schemeCode: { type: String, required: true },
    cycleId: { type: String, required: true },
    schemeVersion: { type: String, required: true },
    configHash: { type: String, required: true },
    status: { type: String, enum: Object.values(APPLICATION_STATUS), required: true },
    revision: { type: Number, required: true, min: 1 },
    declaredData: { type: Schema.Types.Mixed, required: true },
    evaluation: { type: Schema.Types.Mixed, default: null },
    deficiencies: { type: [deficiencySchema], default: [] },
    timeline: { type: [timelineSchema], default: [] },
    submittedAt: { type: Date, default: null },
    // Set when the applicant asks to delete an application an officer has already started on; the officer decides.
    withdrawalRequest: { type: sub({ requestedAt: { type: Date, required: true }, requestedBy: { type: String, required: true } }) },
    // The applicant's profile as it was at (re)submission; what officers see. Never holds bank details.
    profileSnapshot: { type: Schema.Types.Mixed },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true }
  }, { collection: 'applications', strict: 'throw', minimize: false, versionKey: false, bufferCommands: false });
  // One application per applicant per scheme per cycle.
  applicationSchema.index({ ownerId: 1, schemeCode: 1, cycleId: 1 }, { unique: true });
  applicationSchema.index({ schemeCode: 1, status: 1, createdAt: 1 });
  applicationSchema.index({ 'deficiencies.id': 1 });

  const versionSchema = sub({
    version: { type: Number, required: true, min: 1 },
    storageKey: { type: String, required: true },
    mediaType: { type: String, enum: ['image/jpeg', 'image/png', 'application/pdf'], required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    uploadedAt: { type: Date, required: true },
    uploadedBy: { type: String, required: true },
    verificationStatus: { type: String, enum: Object.values(DOCUMENT_VERIFICATION_STATUS), required: true },
    verifiedAt: Date,
    verifiedBy: String,
    targetDeficiencyId: String
  });

  const documentSchema = new Schema({
    _id: { type: String, required: true },
    applicationId: { type: String, required: true },
    ownerId: { type: String, required: true },
    type: { type: String, enum: Object.values(DOCUMENT_TYPES), required: true },
    currentVersion: { type: Number, required: true, min: 1 },
    versions: { type: [versionSchema], required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true }
  }, { collection: 'documents', strict: 'throw', minimize: false, versionKey: false, bufferCommands: false });
  // One stable document ID per application and type; replacements add versions.
  documentSchema.index({ applicationId: 1, type: 1 }, { unique: true });

  return {
    Application: existing[APPLICATION_MODEL_NAME] ?? db.model(APPLICATION_MODEL_NAME, applicationSchema),
    ApplicationDocument: existing[DOCUMENT_MODEL_NAME] ?? db.model(DOCUMENT_MODEL_NAME, documentSchema)
  };
}
