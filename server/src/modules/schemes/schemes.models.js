// Mongoose models for M2: `schemes` (immutable published versions) and
// `applicationCycles`. The caller passes its own mongoose instance or
// Connection, so this module does not import mongoose itself:
//
//   import mongoose from 'mongoose';
//   const { SchemeVersion, ApplicationCycle } = defineSchemeModels(mongoose);
//
// Immutability is enforced here as a second line of defence behind the
// repository: published scheme versions cannot be updated, replaced or
// deleted, and a cycle can only have its `status` changed.

import {
  CYCLE_STATUSES,
  DOCUMENT_TYPES,
  MERIT_INPUT_SOURCES,
  MERIT_SORT_DIRECTIONS,
  MERIT_TIE_METHODS,
  RULE_FIELD_PATHS,
  SCHEME_STATUSES,
} from './schemes.constants.js';
import { validateRule } from './rules/ruleSchema.js';

export const SCHEME_MODEL_NAME = 'SchemeVersion';
export const CYCLE_MODEL_NAME = 'ApplicationCycle';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UPDATE_OPS = ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'];
const DELETE_OPS = ['deleteOne', 'deleteMany', 'findOneAndDelete'];

export class ImmutableRecordError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ImmutableRecordError';
  }
}

// Mongoose's `timestamps` option adds `updatedAt` to every update's $set.
const CYCLE_MUTABLE_FIELDS = new Set(['status', 'updatedAt']);

/** True when a query update only sets `status` (the one mutable cycle field), plus the automatic updatedAt. */
export function isStatusOnlyUpdate(update) {
  if (!update || typeof update !== 'object' || Array.isArray(update)) return false;
  const keys = Object.keys(update);
  if (!keys.includes('$set') || keys.some((key) => !['$set', '$setOnInsert'].includes(key))) return false;
  // Mongoose adds createdAt on updates even when upsert is disabled.
  if (update.$setOnInsert !== undefined && (!update.$setOnInsert ||
      typeof update.$setOnInsert !== 'object' || Array.isArray(update.$setOnInsert) ||
      Object.keys(update.$setOnInsert).some((key) => key !== 'createdAt'))) return false;
  const set = update.$set;
  if (set === null || typeof set !== 'object' || !Object.hasOwn(set, 'status')) return false;
  return Object.keys(set).every((k) => CYCLE_MUTABLE_FIELDS.has(k));
}

/**
 * @param {import('mongoose').Mongoose | import('mongoose').Connection} db
 * @returns {{ SchemeVersion: import('mongoose').Model, ApplicationCycle: import('mongoose').Model }}
 */
export function defineSchemeModels(db) {
  const existing = db.models ?? {};
  if (existing[SCHEME_MODEL_NAME] && existing[CYCLE_MODEL_NAME]) {
    return { SchemeVersion: existing[SCHEME_MODEL_NAME], ApplicationCycle: existing[CYCLE_MODEL_NAME] };
  }
  const { Schema } = db.base ?? db;

  const documentRequirementSchema = new Schema(
    {
      // `type` is a field name here, so it needs the nested { type: String } form.
      type: { type: String, enum: DOCUMENT_TYPES, required: true },
      label: { type: String, required: true, trim: true },
      required: { type: Boolean, required: true },
    },
    { _id: false, strict: 'throw' },
  );

  const meritSortKeySchema = new Schema(
    {
      field: { type: String, enum: RULE_FIELD_PATHS, required: true },
      direction: { type: String, enum: MERIT_SORT_DIRECTIONS, required: true },
    },
    { _id: false, strict: 'throw' },
  );

  const meritStrategySchema = new Schema(
    {
      id: { type: String, required: true },
      description: { type: String },
      inputSource: { type: String, enum: MERIT_INPUT_SOURCES, required: true },
      tieMethod: { type: String, enum: MERIT_TIE_METHODS, required: true },
      sortKeys: {
        type: [meritSortKeySchema],
        validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'at least one sort key is required' },
      },
    },
    { _id: false, strict: 'throw' },
  );

  const schemeVersionSchema = new Schema(
    {
      code: { type: String, required: true, match: /^[A-Z][A-Z0-9_]{1,19}$/ },
      name: { type: String, required: true, trim: true },
      version: { type: String, required: true, match: /^[a-z0-9][a-z0-9.-]{0,31}$/ },
      status: { type: String, enum: Object.values(SCHEME_STATUSES), required: true },
      demoLabel: { type: String, required: true },
      description: { type: String },
      rules: {
        type: Schema.Types.Mixed,
        required: true,
        validate: { validator: (v) => validateRule(v).valid, message: 'rules failed rule-schema validation' },
      },
      documentRequirements: {
        type: [documentRequirementSchema],
        validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'at least one document requirement is required' },
      },
      meritStrategy: { type: meritStrategySchema, required: true },
      configHash: { type: String, required: true, match: /^sha256:[0-9a-f]{64}$/ },
    },
    {
      collection: 'schemes',
      timestamps: { createdAt: 'publishedAt', updatedAt: false },
      strict: 'throw',
      minimize: false,
      versionKey: false,
    },
  );
  schemeVersionSchema.index({ code: 1, version: 1 }, { unique: true });

  schemeVersionSchema.pre('save', async function blockSchemeResave() {
    if (!this.isNew) throw new ImmutableRecordError('Published scheme versions cannot be modified');
  });
  schemeVersionSchema.pre(UPDATE_OPS, async function blockSchemeUpdate() {
    throw new ImmutableRecordError('Published scheme versions cannot be modified');
  });
  schemeVersionSchema.pre(DELETE_OPS, { document: false, query: true }, async function blockSchemeDelete() {
    throw new ImmutableRecordError('Published scheme versions cannot be deleted');
  });
  schemeVersionSchema.pre('deleteOne', { document: true, query: false }, async function blockSchemeDocDelete() {
    throw new ImmutableRecordError('Published scheme versions cannot be deleted');
  });

  const applicationCycleSchema = new Schema(
    {
      _id: { type: String, required: true }, // the cycle id, e.g. "NFST-2026-27"
      schemeCode: { type: String, required: true, match: /^[A-Z][A-Z0-9_]{1,19}$/ },
      schemeVersion: { type: String, required: true, match: /^[a-z0-9][a-z0-9.-]{0,31}$/ },
      year: { type: Number, required: true, validate: { validator: Number.isInteger, message: 'year must be an integer' } },
      status: { type: String, enum: Object.values(CYCLE_STATUSES), required: true },
      // Stored as ISO date strings so ageAsOfDate never shifts with server time zones.
      opensOn: { type: String, required: true, match: ISO_DATE },
      closesOn: { type: String, required: true, match: ISO_DATE },
      ageAsOfDate: { type: String, required: true, match: ISO_DATE },
      quota: {
        type: new Schema(
          { demoOnly: { type: Boolean }, seats: { type: Number }, note: { type: String } },
          { _id: false, strict: 'throw' },
        ),
      },
    },
    { collection: 'applicationCycles', timestamps: true, strict: 'throw', minimize: false, versionKey: false },
  );
  applicationCycleSchema.index({ schemeCode: 1, year: 1 });

  applicationCycleSchema.pre('save', async function blockCycleResave() {
    if (!this.isNew) throw new ImmutableRecordError('Cycles can only change status, through setCycleStatus');
  });
  applicationCycleSchema.pre(UPDATE_OPS, async function allowStatusOnly() {
    if (this.getOptions().upsert || !isStatusOnlyUpdate(this.getUpdate())) {
      throw new ImmutableRecordError('Cycles can only change status; the scheme version and dates are fixed');
    }
  });
  applicationCycleSchema.pre(DELETE_OPS, { document: false, query: true }, async function blockCycleDelete() {
    throw new ImmutableRecordError('Cycles cannot be deleted');
  });
  applicationCycleSchema.pre('deleteOne', { document: true, query: false }, async function blockCycleDocDelete() {
    throw new ImmutableRecordError('Cycles cannot be deleted');
  });

  return {
    SchemeVersion: existing[SCHEME_MODEL_NAME] ?? db.model(SCHEME_MODEL_NAME, schemeVersionSchema),
    ApplicationCycle: existing[CYCLE_MODEL_NAME] ?? db.model(CYCLE_MODEL_NAME, applicationCycleSchema),
  };
}
