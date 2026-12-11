// Strict request schemas for M3. Unknown keys are rejected, so a client cannot
// set status, revision, ownerId, schemeVersion or derived.* values.
// Declared data uses exactly M2's rule field paths (schemes/RULE-SCHEMA.md §2).

import { z } from 'zod';
import { DOCUMENT_TYPES } from '../../shared/enums.js';

export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const id = z.string().regex(ID_PATTERN, 'Invalid identifier');

const isRealDate = (value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

// null clears a saved value; an omitted key leaves it unchanged.
const clearable = (schema) => schema.nullable().optional();
const percent = z.number().finite().min(0).max(100);

const profileSchema = z.object({
  category: clearable(z.string().trim().regex(/^[A-Z][A-Z_]{0,31}$/, 'Use an upper-case category code such as ST')),
  dateOfBirth: clearable(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine(isRealDate, 'Not a real date')),
  familyIncome: clearable(z.number().finite().nonnegative().max(1_000_000_000))
}).strict();

const academicsSchema = z.object({
  qualificationLevel: clearable(z.enum(['UG', 'PG'])),
  qualifyingPercent: clearable(percent),
  pgPercent: clearable(percent)
}).strict();

const admissionSchema = z.object({
  programLevel: clearable(z.enum(['UG', 'MASTERS', 'MPHIL', 'PHD'])),
  mode: clearable(z.enum(['FULL_TIME', 'PART_TIME'])),
  institutionQsRank: clearable(z.number().int().positive().max(100_000))
}).strict();

export const DECLARED_SECTIONS = Object.freeze(['profile', 'academics', 'admission']);

/** Every declared field path an applicant can save (and an officer can target in a correction). */
export const DECLARED_FIELD_PATHS = Object.freeze([
  ...Object.keys(profileSchema.shape).map((key) => `profile.${key}`),
  ...Object.keys(academicsSchema.shape).map((key) => `academics.${key}`),
  ...Object.keys(admissionSchema.shape).map((key) => `admission.${key}`)
]);

export const declaredDataSchema = z.object({
  profile: profileSchema.optional(),
  academics: academicsSchema.optional(),
  admission: admissionSchema.optional()
}).strict();

export const createApplicationSchema = z.object({
  schemeCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,19}$/, 'Unknown scheme code'),
  cycleId: id
}).strict();

const expectedRevision = z.number().int().positive();

export const revisionSchema = z.object({ expectedRevision }).strict();

export const patchApplicationSchema = z.object({
  expectedRevision,
  declaredData: declaredDataSchema.optional(),
  deficiencyResponses: z.array(z.object({
    deficiencyId: id,
    responseNote: z.string().trim().min(1).max(1000)
  }).strict()).min(1).max(20).optional()
}).strict().refine((body) => body.declaredData !== undefined || body.deficiencyResponses !== undefined, {
  message: 'Send declaredData or deficiencyResponses',
  path: ['declaredData']
});

export const uploadFieldsSchema = z.object({
  documentType: z.enum(Object.values(DOCUMENT_TYPES)),
  targetDeficiencyId: id.optional()
}).strict();

// Other query parameters (e.g. a cache-buster) are ignored; only `version` is read.
export const contentQuerySchema = z.object({
  version: z.string().regex(/^[1-9]\d{0,5}$/, 'Use a positive document version').transform(Number).optional()
}).strip();

// ---- Officer-side inputs to the transition service (called by M5, not HTTP) ----

export const deficiencyInputSchema = z.object({
  target: z.object({
    field: z.enum(DECLARED_FIELD_PATHS).optional(),
    documentId: id.optional(),
    documentVersion: z.number().int().positive().optional()
  }).strict()
    .refine((target) => target.field || target.documentId, 'A deficiency must target a field or a document')
    .refine((target) => target.documentVersion === undefined || target.documentId, { message: 'documentVersion needs a documentId', path: ['documentVersion'] }),
  reason: z.string().trim().min(1).max(1000),
  expectedAction: z.string().trim().min(1).max(1000).optional()
}).strict();
