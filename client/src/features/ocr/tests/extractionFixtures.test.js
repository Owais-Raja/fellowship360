import { describe, expect, it } from 'vitest';
import { extractionFixtures, NFST_PERCENT_FIELD, OCR_FLAG } from '../mocks/extractionFixtures.js';
import { DOCUMENT_TYPES, DOCUMENT_VERIFICATION_STATUS, OCR_STATUS } from '../../../types/enums.js';

// Copied from Member 3's ocrExtractionSchema (server/src/modules/ocr/contracts.js on
// feature/m4-ocr-worker-ai-endpoints). Not merged to dev yet: once it is, replace these
// lists with `ocrExtractionSchema.parse(extraction)`.
const EXTRACTION_KEYS = [
  'extractionId', 'documentId', 'documentVersion', 'extractionVersion', 'status', 'source', 'engine',
  'requestedAt', 'completedAt', 'durationMs', 'meanConfidence', 'rawText', 'candidates', 'flags',
  'isCurrentVersion', 'error'
];
const CANDIDATE_KEYS = ['field', 'status', 'value', 'confidence', 'sourceText'];
const FLAG_KEYS = ['code', 'field', 'declaredField', 'declaredValue', 'extractedValue', 'difference', 'confidence'];
const CANDIDATE_STATUS = ['FOUND', 'NOT_FOUND', 'AMBIGUOUS'];
const SOURCES = ['LIVE_OCR', 'PREPROCESSED_SYNTHETIC'];
const ERROR_CODES = ['OCR_FAILED', 'OCR_TIMEOUT', 'OCR_UNSUPPORTED_TYPE', 'OCR_INTERRUPTED'];

// Same rules as Member 3's computeOcrFlags: the panel is never built against
// flags the real server could not produce.
function expectedFlags(candidates, declared = {}) {
  const flags = [];
  for (const c of candidates) {
    if (c.status !== 'FOUND') continue;
    if (c.confidence !== null && c.confidence < 70) flags.push({ code: OCR_FLAG.LOW_CONFIDENCE, field: c.field, confidence: c.confidence });
    const declaredValue = declared[c.field];
    if (typeof declaredValue !== 'number') continue;
    const difference = Math.round(Math.abs(declaredValue - c.value) * 100) / 100;
    if (difference > 1) {
      flags.push({ code: OCR_FLAG.VALUE_MISMATCH, field: c.field, declaredField: NFST_PERCENT_FIELD, declaredValue, extractedValue: c.value, difference });
    }
  }
  return flags;
}

const entries = Object.entries(extractionFixtures);
const withExtraction = entries.filter(([, f]) => f.extraction);

describe('EvidencePanel extraction fixtures (Member 3 DTO)', () => {
  it.each(entries)('%s uses shared enums and matches its document', (_name, { document, extraction }) => {
    expect(Object.values(DOCUMENT_TYPES)).toContain(document.type);
    expect(Object.values(DOCUMENT_VERIFICATION_STATUS)).toContain(document.verificationStatus);
    if (extraction) {
      expect(Object.values(OCR_STATUS)).toContain(extraction.status);
      expect(extraction.documentId).toBe(document.id);
      expect(extraction.documentVersion).toBe(document.version);
    }
  });

  it.each(withExtraction)('%s has exactly the DTO fields', (_name, { extraction }) => {
    expect(Object.keys(extraction).sort()).toEqual([...EXTRACTION_KEYS].sort());
    expect(SOURCES).toContain(extraction.source);
    expect(extraction.engine).toEqual({ name: 'tesseract.js', version: expect.any(String), lang: expect.any(String) });
    for (const c of extraction.candidates) {
      expect(Object.keys(c).sort()).toEqual([...CANDIDATE_KEYS].sort());
      expect(CANDIDATE_STATUS).toContain(c.status);
      // Member 3's rule: a value is present exactly when status is FOUND.
      expect(c.status === 'FOUND').toBe(c.value !== null);
    }
    for (const flag of extraction.flags) {
      for (const key of Object.keys(flag)) expect(FLAG_KEYS).toContain(key);
    }
    if (extraction.error) expect(ERROR_CODES).toContain(extraction.error.code);
  });

  it.each(withExtraction)('%s flags follow the confidence/mismatch thresholds', (_name, { extraction, declared }) => {
    const expected = extraction.status === 'COMPLETED' ? expectedFlags(extraction.candidates, declared) : [];
    expect(extraction.flags).toEqual(expected);
  });

  it('a difference of exactly 1 point is not a mismatch', () => {
    const { extraction, declared } = extractionFixtures.boundaryExactlyOne;
    expect(Math.abs(declared.percentage - extraction.candidates[0].value)).toBe(1);
    expect(extraction.flags).toEqual([]);
  });

  it('mismatch fixture carries the values of Member 3\'s extraction-example.json', () => {
    const { extraction } = extractionFixtures.mismatch;
    expect(extraction.candidates).toEqual([{ field: 'percentage', status: 'FOUND', value: 72, confidence: 96.4, sourceText: 'Percentage: 72.00%' }]);
    expect(extraction.flags).toEqual([{ code: 'VALUE_MISMATCH', field: 'percentage', declaredField: 'academics.pgPercent', declaredValue: 78, extractedValue: 72, difference: 6 }]);
    expect(extraction).toMatchObject({ meanConfidence: 86, durationMs: 306, engine: { version: '5.1.1', lang: 'eng' } });
  });

  it('only COMPLETED extractions carry candidates; failures carry an error', () => {
    for (const [, { extraction }] of withExtraction) {
      if (extraction.status !== OCR_STATUS.COMPLETED) expect(extraction.candidates).toEqual([]);
      if (extraction.status === OCR_STATUS.FAILED) expect(extraction.error).toMatchObject({ code: expect.any(String), retryable: expect.any(Boolean) });
      else expect(extraction.error).toBeNull();
    }
  });

  it('a replacement version has no inherited extraction', () => {
    expect(extractionFixtures.replacementPending).toMatchObject({ document: { version: 2, verificationStatus: 'PENDING_REVIEW' }, extraction: null });
  });

  it('only the labelled fallback is synthetic', () => {
    const synthetic = withExtraction.filter(([, { extraction }]) => extraction.source === 'PREPROCESSED_SYNTHETIC').map(([name]) => name);
    expect(synthetic).toEqual(['syntheticFallback']);
  });
});
