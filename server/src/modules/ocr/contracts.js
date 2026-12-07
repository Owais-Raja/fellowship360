import { z } from 'zod';
import { OCR_FLAGS, OCR_STATUS, SCHEME_CODES } from '../../shared/enums.js';

/**
 * M4 (Member 3) OCR extraction contract — Day 1 (O1) proposal for joint review with the lead.
 *
 * Storage rule: raw text, extracted candidates and applicant-declared values are kept apart.
 * An extraction record never stores or overwrites declared values; flags that compare a
 * candidate with a declared value are computed when the extraction is read, so they always
 * reflect the application's current declared revision.
 */

export const OCR_LOW_CONFIDENCE_THRESHOLD = 70; // confidence < 70 => LOW_CONFIDENCE
export const OCR_MISMATCH_THRESHOLD_POINTS = 1; // |declared - extracted| > 1 => VALUE_MISMATCH (exactly 1 is not flagged)

export const OCR_CANDIDATE_STATUS = Object.freeze({
  FOUND: 'FOUND',
  NOT_FOUND: 'NOT_FOUND',
  AMBIGUOUS: 'AMBIGUOUS'
});

/** Where the extraction came from. Preprocessed demo fallback output must always be labelled. */
export const OCR_SOURCE = Object.freeze({
  LIVE_OCR: 'LIVE_OCR',
  PREPROCESSED_SYNTHETIC: 'PREPROCESSED_SYNTHETIC'
});

/**
 * Marksheet percentage -> declared field it is compared against, per scheme (M2 RULE-SCHEMA §2):
 * NFST merit uses the postgraduate percentage; NOS rules/merit use the qualifying percentage.
 * OPEN with lead: PROJECT-CONTEXT and ai/evaluation/cases/day1-examples.json use
 * academics.qualifyingPercent for NFST Applicant B, while M2 scenarios use academics.pgPercent.
 */
export const OCR_DECLARED_FIELD_BY_SCHEME = Object.freeze({
  [SCHEME_CODES.NFST]: Object.freeze({ percentage: 'academics.pgPercent' }),
  [SCHEME_CODES.NOS]: Object.freeze({ percentage: 'academics.qualifyingPercent' })
});

export const ocrCandidateSchema = z.object({
  field: z.enum(['percentage']),
  status: z.nativeEnum(OCR_CANDIDATE_STATUS),
  // Never manufactured: null unless exactly one plausible value was read.
  value: z.number().nullable(),
  confidence: z.number().min(0).max(100).nullable(),
  sourceText: z.string().nullable()
}).strict()
  .refine((c) => (c.status === OCR_CANDIDATE_STATUS.FOUND) === (c.value !== null), {
    message: 'value must be present exactly when status is FOUND'
  });

export const ocrFlagSchema = z.object({
  code: z.nativeEnum(OCR_FLAGS),
  field: z.string().min(1),
  declaredField: z.string().min(1).optional(),
  declaredValue: z.number().optional(),
  extractedValue: z.number().optional(),
  difference: z.number().optional(),
  confidence: z.number().optional()
}).strict();

export const ocrErrorSchema = z.object({
  code: z.enum(['OCR_FAILED', 'OCR_TIMEOUT', 'OCR_UNSUPPORTED_TYPE', 'OCR_INTERRUPTED']),
  message: z.string().min(1),
  retryable: z.boolean()
}).strict();

/** GET /documents/:id/extraction -> { data: OcrExtraction | null, meta }. */
export const ocrExtractionSchema = z.object({
  extractionId: z.string().min(1),
  documentId: z.string().min(1),
  documentVersion: z.number().int().positive(),
  extractionVersion: z.number().int().positive(),
  status: z.nativeEnum(OCR_STATUS),
  source: z.nativeEnum(OCR_SOURCE),
  engine: z.object({ name: z.literal('tesseract.js'), version: z.string(), lang: z.string() }).strict(),
  requestedAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  meanConfidence: z.number().min(0).max(100).nullable(),
  rawText: z.string().nullable(),
  candidates: z.array(ocrCandidateSchema),
  // Read-time comparison with the application's current declared values.
  flags: z.array(ocrFlagSchema),
  // GET only serves the current document version's extraction (a replacement inherits nothing),
  // so this is true on fresh reads; a client compares it after the document changes.
  isCurrentVersion: z.boolean(),
  error: ocrErrorSchema.nullable()
}).strict();

/** POST /documents/:id/extract -> 202 { data: OcrExtractAccepted, meta }. */
export const ocrExtractAcceptedSchema = z.object({
  extractionId: z.string().min(1),
  documentId: z.string().min(1),
  documentVersion: z.number().int().positive(),
  extractionVersion: z.number().int().positive(),
  status: z.enum([OCR_STATUS.PROCESSING]),
  pollAfterMs: z.number().int().positive()
}).strict();

/**
 * Pure flag rules. `declared` maps declared field paths to the application's current values.
 * Missing/ambiguous candidates produce no comparison flag; they remain unknown for manual review.
 * Without a known schemeCode only LOW_CONFIDENCE can be raised.
 */
export function computeOcrFlags(candidates, { schemeCode, declared = {} } = {}) {
  const fieldMap = OCR_DECLARED_FIELD_BY_SCHEME[schemeCode] || {};
  const flags = [];
  for (const candidate of candidates) {
    if (candidate.status !== OCR_CANDIDATE_STATUS.FOUND) continue;
    if (candidate.confidence !== null && candidate.confidence < OCR_LOW_CONFIDENCE_THRESHOLD) {
      flags.push({ code: OCR_FLAGS.LOW_CONFIDENCE, field: candidate.field, confidence: candidate.confidence });
    }
    const declaredField = fieldMap[candidate.field];
    const declaredValue = declaredField ? declared[declaredField] : undefined;
    if (typeof declaredValue !== 'number' || !Number.isFinite(declaredValue)) continue;
    // Round to avoid floating-point noise (e.g. 78 - 76.99999 vs exactly 1).
    const difference = Math.round(Math.abs(declaredValue - candidate.value) * 100) / 100;
    if (difference > OCR_MISMATCH_THRESHOLD_POINTS) {
      flags.push({ code: OCR_FLAGS.VALUE_MISMATCH, field: candidate.field, declaredField, declaredValue, extractedValue: candidate.value, difference });
    }
  }
  return flags;
}
