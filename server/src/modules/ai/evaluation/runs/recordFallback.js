// Records the Day 7 demo fallback: one REAL live run of both AI buttons on the synthetic NFST Applicant B case
// (declares 78, marksheet reads 72), saved with labels so it can never be mistaken for live output.
//
//   BASE_URL=http://localhost:5055/api/v1 \
//   RECORD_APPLICANT_EMAIL=... RECORD_APPLICANT_PASSWORD=... RECORD_OFFICER_EMAIL=... RECORD_OFFICER_PASSWORD=... \
//   node src/modules/ai/evaluation/runs/recordFallback.js --write
//
// The server must be running with AI_ENABLED=true and a seeded DRAFT case for the applicant. Credentials come from the
// environment only and are never written to the output. Without --write it prints a summary and saves nothing.
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.env.BASE_URL || 'http://localhost:5000/api/v1';
const need = (name) => {
  const value = process.env[name];
  if (!value) { console.error(`Missing ${name}`); process.exit(2); }
  return value;
};
const creds = {
  applicant: { email: need('RECORD_APPLICANT_EMAIL'), password: need('RECORD_APPLICANT_PASSWORD') },
  officer: { email: need('RECORD_OFFICER_EMAIL'), password: need('RECORD_OFFICER_PASSWORD') }
};
const write = process.argv.includes('--write');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(method, path, { token, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body)
  });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, headers: response.headers, body: json };
}
async function login({ email, password }) {
  const r = await call('POST', '/auth/login', { body: { email, password } });
  if (r.status !== 200) throw new Error(`login failed (${r.status})`);
  return r.body.data.accessToken;
}
/**
 * The free Groq tier allows about 8,000 tokens per minute and one officer analysis uses nearly all of that, so a failed
 * attempt must be followed by a full idle minute, not a quick retry (a quick retry burns the budget again).
 */
const COOLDOWN_MS = Number(process.env.RECORD_COOLDOWN_MS ?? 65_000);
async function runLive(label, send) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const started = Date.now();
    const r = await send();
    const code = r.body?.error?.code;
    if (r.status === 429 || ['AI_INVALID_OUTPUT', 'AI_UNAVAILABLE', 'AI_TIMEOUT'].includes(code)) {
      console.log(`${label}: ${code ?? r.status} on attempt ${attempt}; waiting ${COOLDOWN_MS / 1000}s before the next try`);
      await sleep(COOLDOWN_MS);
      continue;
    }
    if (r.status !== 200) throw new Error(`${label} failed: ${r.status} ${code ?? ''}`);
    return { report: r.body.data, latencyMs: Date.now() - started, attempts: attempt };
  }
  throw new Error(`${label}: no valid report after 3 attempts`);
}

const applicantToken = await login(creds.applicant);
const officerToken = await login(creds.officer);
const mine = (await call('GET', '/applications/my', { token: applicantToken })).body.data;
const draft = mine.find((a) => a.status === 'DRAFT' && a.schemeCode === 'NFST');
if (!draft) throw new Error('No NFST DRAFT application for this applicant');
const detail = (await call('GET', `/applications/${draft.id}`, { token: applicantToken })).body.data;
const marksheet = detail.documents.find((d) => d.type === 'MARKSHEET');

// 1. Real OCR on the synthetic marksheet.
const accepted = await call('POST', `/documents/${marksheet.id}/extract`, { token: applicantToken, body: {} });
if (accepted.status !== 202) throw new Error(`extract failed: ${accepted.status}`);
let extraction;
for (let i = 0; i < 60; i += 1) {
  await sleep(1000);
  extraction = (await call('GET', `/documents/${marksheet.id}/extraction`, { token: applicantToken })).body.data;
  if (extraction.status !== 'PROCESSING') break;
}
if (extraction.status !== 'COMPLETED') throw new Error(`OCR ended ${extraction.status}`);
const candidate = extraction.candidates.find((c) => c.field === 'percentage');

// 2. Applicant button, live.
const applicant = await runLive('ai-check', () => call('POST', `/applications/${draft.id}/ai-check`, { token: applicantToken, body: { expectedRevision: detail.revision } }));

// 3. Submit, then officer review. Idle for one token window first so the officer call starts with a full budget.
console.log(`waiting ${COOLDOWN_MS / 1000}s so the next live call has a full token budget`);
await sleep(COOLDOWN_MS);
const submitted = await call('POST', `/applications/${draft.id}/submit`, { token: applicantToken, body: { expectedRevision: detail.revision } });
if (submitted.status !== 200) throw new Error(`submit failed: ${submitted.status}`);
const started = await call('POST', `/officer/applications/${draft.id}/start-review`, { token: officerToken, body: { expectedRevision: submitted.body.data.revision } });
if (started.status !== 200) throw new Error(`start-review failed: ${started.status}`);
const review = (await call('GET', `/officer/applications/${draft.id}/review`, { token: officerToken })).body.data;

// 4. Officer button, live.
const officer = await runLive('ai-analysis', () => call('POST', `/officer/applications/${draft.id}/ai-analysis`, { token: officerToken, body: { expectedRevision: review.revision } }));

const output = {
  label: 'RECORDED FALLBACK — not live output',
  notice: 'This is a recording of a real live run, saved earlier. It is not live output. Say "recorded fallback" out loud when you show it.',
  live: false,
  synthetic: true,
  recordedAt: new Date().toISOString(),
  provider: applicant.report.provider,
  model: applicant.report.model,
  promptVersions: { applicant: applicant.report.promptVersion, officer: officer.report.promptVersion },
  scenario: 'NFST Applicant B: declares academics.pgPercent 78; the synthetic marksheet reads 72',
  ocr: {
    engine: extraction.engine,
    declared: detail.declaredData.academics.pgPercent,
    extracted: candidate.value,
    confidence: candidate.confidence,
    flags: extraction.flags.map((f) => f.code),
    durationMs: extraction.durationMs
  },
  reports: {
    applicant: { latencyMs: applicant.latencyMs, attempts: applicant.attempts, report: applicant.report },
    officer: { latencyMs: officer.latencyMs, attempts: officer.attempts, report: officer.report }
  }
};

console.log(`Recorded with ${output.provider}/${output.model}: ocr ${output.ocr.declared} vs ${output.ocr.extracted}; applicant ${applicant.latencyMs} ms, officer ${officer.latencyMs} ms`);
if (write) {
  const dir = new URL('./fallback/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('recorded-demo-fallback.json', dir), `${JSON.stringify(output, null, 2)}\n`);
  console.log('Wrote fallback/recorded-demo-fallback.json');
} else {
  console.log('Dry run: nothing saved. Add --write to save.');
}
