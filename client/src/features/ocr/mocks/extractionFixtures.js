// M6 — EvidencePanel fixtures, in Member 3's extraction DTO.
//
// Source of the shape: server/src/modules/ocr/contracts.js (ocrExtractionSchema) and
// server/src/modules/ocr/fixtures/extraction-example.json on Member 3's branches
// feature/m4-ocr-ai-spike and feature/m4-ocr-worker-ai-endpoints. NOT YET MERGED to dev.
// When it is merged, tests/extractionFixtures.test.js should validate these
// fixtures with Member 3's real `ocrExtractionSchema` instead of the copied key lists.
//
// `document` follows the review workspace document shape used by M5:
//   { id, type, version, isCurrent, verificationStatus }
// `declared` is the optional EvidencePanel prop: the application's current
// declared values, keyed by candidate field (e.g. { percentage: 78 }).
//
// Flag rules (§10), computed by the server (Member 3's computeOcrFlags):
// confidence < 70 → LOW_CONFIDENCE; |declared − extracted| > 1 → VALUE_MISMATCH
// (exactly 1 is not a mismatch). The panel only displays flags.

export const OCR_FLAG = Object.freeze({
  LOW_CONFIDENCE: 'LOW_CONFIDENCE',
  VALUE_MISMATCH: 'VALUE_MISMATCH'
});

// NFST compares the marksheet percentage with the postgraduate percentage
// (Member 3's OCR_DECLARED_FIELD_BY_SCHEME; lead still to align the AI eval cases).
export const NFST_PERCENT_FIELD = 'academics.pgPercent';

const marksheetV1 = { id: 'doc-1', type: 'MARKSHEET', version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW' };

/** Synthetic marksheet text, as Tesseract would return it. Never a real person. */
const marksheetText = (percentLine) =>
  `Demo State University\n\nStatement of Marks - Master of Science (Final)\nCandidate Name: Synthetic Applicant\nRoll Number: DEMO-0001\n${percentLine}\nResult: PASS\n`;

function extraction(overrides) {
  return {
    extractionId: 'ext-doc-1-v1-1',
    documentId: 'doc-1',
    documentVersion: 1,
    extractionVersion: 1,
    status: 'COMPLETED', // OCR_STATUS
    source: 'LIVE_OCR', // or PREPROCESSED_SYNTHETIC (labelled demo fallback)
    engine: { name: 'tesseract.js', version: '5.1.1', lang: 'eng' },
    requestedAt: '2026-12-02T09:58:00.000Z',
    completedAt: '2026-12-02T09:58:06.000Z',
    durationMs: 6000,
    meanConfidence: 88,
    rawText: null,
    candidates: [],
    flags: [],
    isCurrentVersion: true,
    error: null, // { code, message, retryable } when FAILED
    ...overrides
  };
}

const found = (value, confidence) => ({
  field: 'percentage', status: 'FOUND', value, confidence, sourceText: `Percentage: ${value.toFixed(2)}%`
});

const mismatchFlag = (declaredValue, extractedValue) => ({
  code: OCR_FLAG.VALUE_MISMATCH,
  field: 'percentage',
  declaredField: NFST_PERCENT_FIELD,
  declaredValue,
  extractedValue,
  difference: Math.round(Math.abs(declaredValue - extractedValue) * 100) / 100
});

const lowConfidenceFlag = (confidence) => ({ code: OCR_FLAG.LOW_CONFIDENCE, field: 'percentage', confidence });

const completed = (candidate, flags = [], overrides = {}) => extraction({
  rawText: marksheetText(candidate.sourceText ?? 'Percentage: ##.##'),
  candidates: [candidate],
  flags,
  ...overrides
});

/** `{ document, extraction, declared }` sets, keyed by scenario. */
export const extractionFixtures = Object.freeze({
  clean: {
    document: marksheetV1,
    declared: { percentage: 76 },
    extraction: completed(found(76, 91))
  },
  /** Values copied from Member 3's extraction-example.json (Applicant B: declared 78, read 72). */
  mismatch: {
    document: marksheetV1,
    declared: { percentage: 78 },
    extraction: completed(found(72, 96.4), [mismatchFlag(78, 72)], {
      requestedAt: '2026-12-05T18:05:22.541Z',
      completedAt: '2026-12-05T18:05:22.847Z',
      durationMs: 306,
      meanConfidence: 86
    })
  },
  /** Boundary: a difference of exactly 1 point is not above the threshold. */
  boundaryExactlyOne: {
    document: marksheetV1,
    declared: { percentage: 73 },
    extraction: completed(found(72, 90))
  },
  lowConfidence: {
    document: marksheetV1,
    declared: { percentage: 68 },
    extraction: completed(found(66, 52), [lowConfidenceFlag(52), mismatchFlag(68, 66)], { meanConfidence: 55 })
  },
  /** Text read but no percentage found: value is null, never invented, and no comparison flag. */
  valueNotFound: {
    document: marksheetV1,
    declared: { percentage: 68 },
    extraction: extraction({
      meanConfidence: 61,
      rawText: marksheetText('Total: ---'),
      candidates: [{ field: 'percentage', status: 'NOT_FOUND', value: null, confidence: null, sourceText: null }]
    })
  },
  /** More than one plausible value: no value is picked. */
  ambiguousValue: {
    document: marksheetV1,
    declared: { percentage: 68 },
    extraction: extraction({
      meanConfidence: 74,
      rawText: marksheetText('Percentage: 68.00%  Percentage (revised): 86.00%'),
      candidates: [{ field: 'percentage', status: 'AMBIGUOUS', value: null, confidence: null, sourceText: 'Percentage: 68.00%  Percentage (revised): 86.00%' }]
    })
  },
  processing: {
    document: marksheetV1,
    declared: { percentage: 76 },
    extraction: extraction({ status: 'PROCESSING', completedAt: null, durationMs: null, meanConfidence: null })
  },
  failed: {
    document: { ...marksheetV1, id: 'doc-blur' },
    extraction: extraction({
      extractionId: 'ext-doc-blur-v1-1',
      documentId: 'doc-blur',
      status: 'FAILED',
      meanConfidence: null,
      error: { code: 'OCR_FAILED', message: 'Text could not be read from this image. Retry, or continue with manual review.', retryable: true }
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
    declared: { percentage: 78 },
    extraction: completed(found(72, 95), [mismatchFlag(78, 72)], { source: 'PREPROCESSED_SYNTHETIC' })
  }
});
