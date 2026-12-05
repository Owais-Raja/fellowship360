import { OCR_CANDIDATE_STATUS } from './contracts.js';

/**
 * Extract candidate values from Tesseract output for the controlled synthetic marksheet layout.
 * Never invents a value: anything missing, out of range or conflicting is returned as unknown.
 *
 * @param {{ text: string, lines?: Array<{ text: string, confidence: number, words?: Array<{ text: string, confidence: number }> }> }} ocr
 */
export function parseMarksheet(ocr) {
  const lines = normaliseLines(ocr);
  // Only the percentage line is parsed. Spike result: Tesseract does not read the bordered
  // marks table reliably, so total/max candidates were cut rather than reported as unknown noise.
  return [
    findCandidate(lines, 'percentage', /\bpercentage\b\s*[:\-=]?\s*(\d{1,3}(?:\.\d{1,2})?)(?![\d.])\s*%?/i, (v) => v >= 0 && v <= 100)
  ];
}

function normaliseLines(ocr) {
  if (Array.isArray(ocr.lines) && ocr.lines.length) {
    return ocr.lines.map((line) => ({ text: line.text.trim(), confidence: line.confidence, words: line.words || [] }));
  }
  return (ocr.text || '').split('\n').map((text) => ({ text: text.trim(), confidence: null, words: [] }));
}

// Confidence of the numeric word itself when available; otherwise the line confidence.
function numberConfidence(line, raw) {
  const word = line.words.find((w) => w.text.replace(/[%:]/g, '') === raw);
  const value = word?.confidence ?? line.confidence;
  return typeof value === 'number' ? Math.round(value * 10) / 10 : null;
}

function result(field, matches) {
  const distinct = [...new Set(matches.map((m) => m.value))];
  if (distinct.length === 0) return { field, status: OCR_CANDIDATE_STATUS.NOT_FOUND, value: null, confidence: null, sourceText: null };
  if (distinct.length > 1) {
    return { field, status: OCR_CANDIDATE_STATUS.AMBIGUOUS, value: null, confidence: null, sourceText: matches.map((m) => m.line.text).join(' | ') };
  }
  const best = matches.reduce((a, b) => ((b.confidence ?? -1) < (a.confidence ?? -1) ? b : a)); // report the weakest reading
  return { field, status: OCR_CANDIDATE_STATUS.FOUND, value: distinct[0], confidence: best.confidence, sourceText: best.line.text };
}

function findCandidate(lines, field, pattern, plausible) {
  const matches = [];
  for (const line of lines) {
    const m = line.text.match(pattern);
    if (!m) continue;
    const value = Number(m[1]);
    if (!Number.isFinite(value) || !plausible(value)) continue;
    matches.push({ value, line, confidence: numberConfidence(line, m[1]) });
  }
  return result(field, matches);
}
