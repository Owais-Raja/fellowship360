// M6 D1 — EvidencePanel fixtures.
//
// PROPOSED DTO, NOT YET AGREED. openapi.yaml documents GET /documents/:id/extraction
// only as a generic SuccessEnvelope. Member 3 owns that contract; this shape is
// M6's proposal for EvidencePanel and must be replaced by the agreed one.
//
// `document` follows the review workspace document shape already used by M5
// (server/src/modules/review/fixtures/api-examples.json on feature/m5-review-contracts):
//   { id, type, version, isCurrent, verificationStatus }
//
// Flag rules (§10): confidence < 70 → LOW_CONFIDENCE; |declared − extracted| > 1
// → VALUE_MISMATCH (exactly 1 is not a mismatch). The server computes flags; the
// panel only displays them. tests/extractionFixtures.test.js checks these examples
// follow the rules so the UI is not built against impossible data.

export const OCR_FLAG = Object.freeze({
  LOW_CONFIDENCE: 'LOW_CONFIDENCE',
  VALUE_MISMATCH: 'VALUE_MISMATCH'
});

const marksheetV1 = { id: 'doc-1', type: 'MARKSHEET', version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW' };

function extraction(overrides) {
  return {
    documentId: 'doc-1',
    documentVersion: 1,
    extractionVersion: 1,
    status: 'COMPLETED', // OCR_STATUS
    engine: 'tesseract.js',
    isSyntheticFallback: false, // true only for the preprocessed, labelled demo fallback
    startedAt: '2026-12-02T09:58:00.000Z',
    completedAt: '2026-12-02T09:58:06.000Z',
    error: null, // { code, message, retryable } when FAILED
    rawTextAvailable: true,
    fields: [],
    ...overrides
  };
}

function field(declaredValue, extractedValue, confidence, flags) {
  return { field: 'percentage', targetField: 'academics.qualifyingPercent', declaredValue, extractedValue, confidence, flags };
}

/** `{ document, extraction }` pairs, keyed by scenario. */
export const extractionFixtures = Object.freeze({
  clean: {
    document: marksheetV1,
    extraction: extraction({ fields: [field(76, 76, 91, [])] })
  },
  mismatch: {
    document: marksheetV1,
    extraction: extraction({ fields: [field(78, 72, 88, [OCR_FLAG.VALUE_MISMATCH])] })
  },
  /** Boundary: a difference of exactly 1 point is not above the threshold. */
  boundaryExactlyOne: {
    document: marksheetV1,
    extraction: extraction({ fields: [field(73, 72, 90, [])] })
  },
  lowConfidence: {
    document: marksheetV1,
    extraction: extraction({ fields: [field(68, 66, 52, [OCR_FLAG.LOW_CONFIDENCE, OCR_FLAG.VALUE_MISMATCH])] })
  },
  /** Text read but no percentage found: value is null, never invented. */
  valueNotFound: {
    document: marksheetV1,
    extraction: extraction({ fields: [field(68, null, null, [])] })
  },
  processing: {
    document: marksheetV1,
    extraction: extraction({ status: 'PROCESSING', extractionVersion: 1, completedAt: null, rawTextAvailable: false })
  },
  failed: {
    document: { ...marksheetV1, id: 'doc-blur' },
    extraction: extraction({
      documentId: 'doc-blur',
      status: 'FAILED',
      completedAt: null,
      rawTextAvailable: false,
      error: { code: 'OCR_FAILED', message: 'Text could not be read from this image. Review the document manually.', retryable: true }
    })
  },
  notStarted: {
    document: marksheetV1,
    extraction: null // GET returns data: null before any extraction; panel offers Extract via onRetry
  },
  /** Replacement uploaded: new version is PENDING_REVIEW with no inherited extraction. */
  replacementPending: {
    document: { ...marksheetV1, version: 2 },
    extraction: null
  },
  /** Labelled preprocessed fallback for the demo; must display a "synthetic fallback" label. */
  syntheticFallback: {
    document: marksheetV1,
    extraction: extraction({ isSyntheticFallback: true, engine: 'preprocessed-fixture', fields: [field(78, 72, 95, [OCR_FLAG.VALUE_MISMATCH])] })
  }
});
