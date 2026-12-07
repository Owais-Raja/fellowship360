// O1 OCR spike (Member 3): run Tesseract.js on the controlled synthetic marksheets and
// record measured confidence, candidates, flags and latency. Synthetic fixtures only.
// Usage: node scripts/ocr-spike.js [--write]   (--write updates the committed results/example)
import { createWorker } from 'tesseract.js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir, cpus, platform, arch } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMarksheet } from '../src/modules/ocr/parseMarksheet.js';
import { computeOcrFlags, ocrExtractionSchema, OCR_SOURCE } from '../src/modules/ocr/contracts.js';
import { OCR_STATUS } from '../src/shared/enums.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, '../src/modules/ocr/fixtures');
const require = (await import('node:module')).createRequire(import.meta.url);
const tesseractVersion = require('tesseract.js/package.json').version;
const lang = process.env.OCR_LANG || 'eng';

// Declared values mirror M2 regression scenarios (NFST uses academics.pgPercent):
// A clean, B declared 78 vs sheet 72, U unreadable.
const cases = [
  { id: 'clean-a', file: 'marksheet-a-clean.png', declared: { 'academics.pgPercent': 74 } },
  { id: 'mismatch-b', file: 'marksheet-b-mismatch.png', declared: { 'academics.pgPercent': 78 } },
  { id: 'unreadable-u', file: 'marksheet-u-unreadable.png', declared: { 'academics.pgPercent': 72 } }
];

const cachePath = path.join(tmpdir(), 'tribalscholar-tesseract-cache');
mkdirSync(cachePath, { recursive: true });

const t0 = performance.now();
const worker = await createWorker(lang, 1, { cachePath });
const workerInitMs = Math.round(performance.now() - t0);
const runs = [];
try {
  for (const c of cases) {
    const image = readFileSync(path.join(fixtures, c.file));
    const requestedAt = new Date();
    const start = performance.now();
    const { data } = await worker.recognize(image);
    const durationMs = Math.round(performance.now() - start);
    const candidates = parseMarksheet(data);
    const extraction = {
      extractionId: `spike-${c.id}`,
      documentId: `doc-${c.id}`,
      documentVersion: 1,
      extractionVersion: 1,
      status: OCR_STATUS.COMPLETED,
      source: OCR_SOURCE.LIVE_OCR,
      engine: { name: 'tesseract.js', version: tesseractVersion, lang },
      requestedAt: requestedAt.toISOString(),
      completedAt: new Date(requestedAt.getTime() + durationMs).toISOString(),
      durationMs,
      meanConfidence: Math.round(data.confidence * 10) / 10,
      rawText: data.text,
      candidates,
      flags: computeOcrFlags(candidates, { schemeCode: 'NFST', declared: c.declared }),
      isCurrentVersion: true,
      error: null
    };
    const valid = ocrExtractionSchema.safeParse(extraction);
    runs.push({ case: c.id, file: c.file, schemeCode: 'NFST', declared: c.declared, bytes: image.length, schemaValid: valid.success, schemaIssues: valid.success ? [] : valid.error.issues, extraction });
    const pct = candidates.find((x) => x.field === 'percentage');
    console.log(`${c.id.padEnd(13)} ${String(durationMs).padStart(5)}ms  meanConf=${extraction.meanConfidence}  percentage=${pct.status}:${pct.value}@${pct.confidence}  flags=${extraction.flags.map((f) => f.code).join(',') || '-'}  schema=${valid.success ? 'ok' : 'INVALID'}`);
  }
} finally {
  await worker.terminate();
}

const summary = {
  ranAt: new Date().toISOString(),
  environment: { node: process.version, platform: `${platform()}-${arch()}`, cpus: cpus().length, tesseractJs: tesseractVersion, lang },
  workerInitMs,
  note: 'Synthetic fixtures only. OCR shows what text was read; it does not establish document authenticity.',
  runs
};
console.log(`worker init ${workerInitMs}ms (includes language data load; first run downloads it to ${cachePath})`);

if (process.argv.includes('--write')) {
  writeFileSync(path.join(fixtures, 'spike-results.json'), `${JSON.stringify(summary, null, 2)}\n`);
  const b = runs.find((r) => r.case === 'mismatch-b').extraction;
  writeFileSync(path.join(fixtures, 'extraction-example.json'), `${JSON.stringify({ data: b, meta: { requestId: 'request-id' } }, null, 2)}\n`);
  console.log('wrote spike-results.json and extraction-example.json');
}
if (runs.some((r) => !r.schemaValid)) process.exitCode = 1;
