// Mongoose model for M5 review records (confirmed inputs, verifications,
// deficiency resolutions, scrutiny decisions, and internal officer notes).
// Application lifecycle state and deficiencies remain owned by M3 (`applications`).

export const REVIEW_MODEL_NAME = 'ReviewRecord';

export function defineReviewModels(db) {
  const existing = db.models ?? {};
  if (existing[REVIEW_MODEL_NAME]) {
    return { ReviewRecord: existing[REVIEW_MODEL_NAME] };
  }
  const { Schema } = db.base ?? db;
  const sub = (definition) => new Schema(definition, { _id: false, strict: 'throw' });

  const actorStampSchema = sub({
    actorId: { type: String, required: true },
    at: { type: String, required: true }
  });

  const confirmedInputSchema = sub({
    field: { type: String, required: true },
    value: { type: Schema.Types.Mixed, required: true },
    sourceDocumentId: { type: String, required: true },
    sourceDocumentVersion: { type: Number, required: true, min: 1 },
    ocrOverrideReason: { type: String, default: null },
    // Declared value when the officer confirmed; a later change makes the confirmation stale.
    // No default on purpose: records confirmed before this field existed must stay without it.
    declaredAtConfirmation: { type: Schema.Types.Mixed },
    confirmed: { type: actorStampSchema, required: true }
  });

  const verificationSchema = sub({
    documentId: { type: String, required: true },
    documentVersion: { type: Number, required: true, min: 1 },
    status: { type: String, required: true },
    method: { type: String, required: true },
    // Empty when the officer verified without a note (a note is required only when flagging).
    reason: { type: String, default: '' },
    evidenceRef: { type: String, default: null },
    actorId: { type: String, required: true },
    at: { type: String, required: true }
  });

  const resolutionSchema = sub({
    deficiencyId: { type: String, required: true },
    status: { type: String, required: true },
    resolutionNote: { type: String, required: true },
    resolved: { type: actorStampSchema, required: true }
  });

  const decisionSchema = sub({
    applicationId: { type: String, required: true },
    expectedRevision: { type: Number, required: true, min: 1 },
    decision: { type: String, enum: ['APPROVED', 'REJECTED'], required: true },
    // Empty for an approval without a note; a rejection always carries one.
    reason: { type: String, default: '' },
    actorId: { type: String, required: true },
    at: { type: String, required: true }
  });

  const reviewNoteSchema = sub({
    id: { type: String, required: true },
    text: { type: String, required: true },
    actorId: String,
    at: String
  });

  const reviewSchema = new Schema({
    _id: { type: String, required: true },
    confirmedInputs: { type: [confirmedInputSchema], default: () => [] },
    eligibility: { type: Schema.Types.Mixed, default: null },
    verifications: { type: [verificationSchema], default: () => [] },
    resolutions: { type: [resolutionSchema], default: () => [] },
    decisions: { type: [decisionSchema], default: () => [] },
    reviewNotes: { type: [reviewNoteSchema], default: () => [] },
    updatedAt: { type: Date, required: true }
  }, { collection: 'reviews', strict: 'throw', minimize: false, versionKey: false, bufferCommands: false });

  return {
    ReviewRecord: existing[REVIEW_MODEL_NAME] ?? db.model(REVIEW_MODEL_NAME, reviewSchema)
  };
}
