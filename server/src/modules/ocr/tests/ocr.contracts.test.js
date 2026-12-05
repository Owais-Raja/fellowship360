import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseMarksheet } from '../parseMarksheet.js';
import { computeOcrFlags, ocrExtractionSchema, ocrExtractAcceptedSchema, OCR_CANDIDATE_STATUS } from '../contracts.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const line = (text, confidence = 90, words) => ({ text, confidence, words: words ?? text.split(/\s+/).map((w) => ({ text: w, confidence })) });
const found = (value, confidence = 95) => ({ field: 'percentage', status: OCR_CANDIDATE_STATUS.FOUND, value, confidence, sourceText: `Percentage: ${value}%` });
const DECLARED = 'academics.pgPercent';
const nfst = (value) => ({ schemeCode: 'NFST', declared: value === undefined ? {} : { [DECLARED]: value } });

describe('parseMarksheet', () => {
  it('reads the percentage line with the numeric word confidence', () => {
    const [pct] = parseMarksheet({ lines: [line('Candidate Name: Synthetic B'), line('Percentage: 72.00%', 91, [{ text: 'Percentage:', confidence: 95 }, { text: '72.00%', confidence: 88.25 }])] });
    expect(pct).toEqual({ field: 'percentage', status: 'FOUND', value: 72, confidence: 88.3, sourceText: 'Percentage: 72.00%' });
  });

  it('falls back to plain text lines without confidence', () => {
    expect(parseMarksheet({ text: 'Result: PASS\nPercentage 74%\n' })[0]).toMatchObject({ status: 'FOUND', value: 74, confidence: null });
  });

  it('returns NOT_FOUND, never a manufactured value, when no plausible percentage is read', () => {
    // Real spike output from the blurred fixture read "Percentage 200%".
    for (const text of ['', 'Resa Pass', 'Percentage 200%', 'Percentage: abc']) {
      expect(parseMarksheet({ text })[0]).toEqual({ field: 'percentage', status: 'NOT_FOUND', value: null, confidence: null, sourceText: null });
    }
  });

  it('does not truncate longer OCR numbers into a plausible percentage', () => {
    // "1000" must not become 100, "72.005" must not become 72.00, "7234" must not become 72.
    for (const text of ['Percentage: 1000%', 'Percentage: 72.005%', 'Percentage 7234', 'Percentage: 72.0.1%']) {
      expect(parseMarksheet({ text })[0]).toMatchObject({ status: 'NOT_FOUND', value: null });
    }
    expect(parseMarksheet({ text: 'Percentage: 100%' })[0]).toMatchObject({ status: 'FOUND', value: 100 });
    expect(parseMarksheet({ text: 'Percentage: 0.5 %' })[0]).toMatchObject({ status: 'FOUND', value: 0.5 });
  });

  it('returns AMBIGUOUS with no value when conflicting percentages are read', () => {
    const [pct] = parseMarksheet({ lines: [line('Percentage: 72.00%'), line('Percentage: 78.00%')] });
    expect(pct).toMatchObject({ status: 'AMBIGUOUS', value: null, confidence: null });
    expect(pct.sourceText).toContain('72.00%');
  });

  it('keeps one value and reports the weakest confidence when repeated readings agree', () => {
    const [pct] = parseMarksheet({ lines: [line('Percentage: 72%', 95), line('Percentage 72.00 %', 60)] });
    expect(pct).toMatchObject({ status: 'FOUND', value: 72, confidence: 60 });
  });
});

describe('computeOcrFlags', () => {
  it('flags a difference above 1 point but not exactly 1', () => {
    expect(computeOcrFlags([found(77)], nfst(78))).toEqual([]);
    expect(computeOcrFlags([found(76.99)], nfst(78))).toEqual([
      { code: 'VALUE_MISMATCH', field: 'percentage', declaredField: DECLARED, declaredValue: 78, extractedValue: 76.99, difference: 1.01 }
    ]);
    expect(computeOcrFlags([found(72)], nfst(78))[0]).toMatchObject({ code: 'VALUE_MISMATCH', difference: 6 });
  });

  it('flags confidence below 70 but not exactly 70', () => {
    expect(computeOcrFlags([found(72, 70)], nfst())).toEqual([]);
    expect(computeOcrFlags([found(72, 69.9)], nfst())).toEqual([{ code: 'LOW_CONFIDENCE', field: 'percentage', confidence: 69.9 }]);
  });

  it('raises both flags together when applicable', () => {
    expect(computeOcrFlags([found(72, 40)], nfst(78)).map((f) => f.code)).toEqual(['LOW_CONFIDENCE', 'VALUE_MISMATCH']);
  });

  it('compares NOS marksheets with the qualifying percentage, and never guesses a field for an unknown scheme', () => {
    expect(computeOcrFlags([found(60)], { schemeCode: 'NOS', declared: { 'academics.qualifyingPercent': 65, [DECLARED]: 60 } })[0])
      .toMatchObject({ code: 'VALUE_MISMATCH', declaredField: 'academics.qualifyingPercent', difference: 5 });
    expect(computeOcrFlags([found(60)], { schemeCode: 'NFST', declared: { 'academics.qualifyingPercent': 65 } })).toEqual([]);
    expect(computeOcrFlags([found(60, 50)], { declared: { [DECLARED]: 99 } })).toEqual([{ code: 'LOW_CONFIDENCE', field: 'percentage', confidence: 50 }]);
  });

  it('does not compare missing/ambiguous candidates or missing declared values', () => {
    const unknown = { field: 'percentage', status: 'NOT_FOUND', value: null, confidence: null, sourceText: null };
    expect(computeOcrFlags([unknown], nfst(78))).toEqual([]);
    expect(computeOcrFlags([found(72)], nfst())).toEqual([]);
    expect(computeOcrFlags([found(72)], nfst(null))).toEqual([]);
  });
});

describe('published extraction contract fixtures', () => {
  it('the committed extraction example validates against the DTO schema', () => {
    const example = fixture('extraction-example.json');
    expect(ocrExtractionSchema.parse(example.data)).toBeTruthy();
    expect(example.data.flags.map((f) => f.code)).toEqual(['VALUE_MISMATCH']);
  });

  it('every recorded spike run validates and the unreadable run stays unknown', () => {
    const { runs } = fixture('spike-results.json');
    runs.forEach((run) => expect(ocrExtractionSchema.safeParse(run.extraction).success).toBe(true));
    const unreadable = runs.find((run) => run.case === 'unreadable-u').extraction;
    expect(unreadable.candidates[0]).toMatchObject({ status: 'NOT_FOUND', value: null });
  });

  it('rejects a FOUND candidate without a value and a value without FOUND', () => {
    const base = fixture('extraction-example.json').data;
    const bad = (candidate) => ocrExtractionSchema.safeParse({ ...base, candidates: [{ ...base.candidates[0], ...candidate }] }).success;
    expect(bad({ status: 'FOUND', value: null })).toBe(false);
    expect(bad({ status: 'NOT_FOUND', value: 72 })).toBe(false);
  });

  it('defines the 202 accepted response', () => {
    expect(ocrExtractAcceptedSchema.parse({ extractionId: 'ext-1', documentId: 'doc-1', documentVersion: 1, extractionVersion: 1, status: 'PROCESSING', pollAfterMs: 1500 })).toBeTruthy();
  });
});
