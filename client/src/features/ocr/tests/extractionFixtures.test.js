import { describe, expect, it } from 'vitest';
import { extractionFixtures, OCR_FLAG } from '../mocks/extractionFixtures.js';
import { DOCUMENT_TYPES, DOCUMENT_VERIFICATION_STATUS, OCR_STATUS } from '../../../types/enums.js';

// The server computes flags; this only checks the examples obey §10 so the
// panel is never built against data the real API could not return.
function expectedFlags({ declaredValue, extractedValue, confidence }) {
  const flags = [];
  if (confidence !== null && confidence < 70) flags.push(OCR_FLAG.LOW_CONFIDENCE);
  if (declaredValue !== null && extractedValue !== null && Math.abs(declaredValue - extractedValue) > 1) flags.push(OCR_FLAG.VALUE_MISMATCH);
  return flags;
}

const entries = Object.entries(extractionFixtures);

describe('EvidencePanel extraction fixtures', () => {
  it.each(entries)('%s uses shared enums', (_name, { document, extraction }) => {
    expect(Object.values(DOCUMENT_TYPES)).toContain(document.type);
    expect(Object.values(DOCUMENT_VERIFICATION_STATUS)).toContain(document.verificationStatus);
    if (extraction) {
      expect(Object.values(OCR_STATUS)).toContain(extraction.status);
      expect(extraction.documentId).toBe(document.id);
      expect(extraction.documentVersion).toBe(document.version);
    }
  });

  it.each(entries)('%s flags follow the confidence/mismatch thresholds', (_name, { extraction }) => {
    for (const field of extraction?.fields ?? []) expect(field.flags).toEqual(expectedFlags(field));
  });

  it('a difference of exactly 1 point is not a mismatch', () => {
    const [field] = extractionFixtures.boundaryExactlyOne.extraction.fields;
    expect(Math.abs(field.declaredValue - field.extractedValue)).toBe(1);
    expect(field.flags).toEqual([]);
  });

  it('only COMPLETED extractions carry candidate values; failures carry an error', () => {
    for (const [, { extraction }] of entries) {
      if (!extraction) continue;
      if (extraction.status !== OCR_STATUS.COMPLETED) expect(extraction.fields).toEqual([]);
      if (extraction.status === OCR_STATUS.FAILED) expect(extraction.error).toMatchObject({ code: expect.any(String), retryable: expect.any(Boolean) });
    }
  });

  it('a replacement version has no inherited extraction', () => {
    expect(extractionFixtures.replacementPending).toMatchObject({ document: { version: 2, verificationStatus: 'PENDING_REVIEW' }, extraction: null });
  });

  it('only the labelled fallback is synthetic', () => {
    const synthetic = entries.filter(([, { extraction }]) => extraction?.isSyntheticFallback).map(([name]) => name);
    expect(synthetic).toEqual(['syntheticFallback']);
  });
});
