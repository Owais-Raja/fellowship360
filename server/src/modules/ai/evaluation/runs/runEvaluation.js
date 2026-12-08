// M4 O5 evaluation runner (Member 3 owns runner/results; the lead owns cases and expectations).
// Runs every eval case that carries a snapshot through the lead's analyseSnapshot with the given
// provider and grades the validated report. Meaning is graded by evidence/targets/structure, not wording.
// Cases without a snapshot (access/failure boundaries) are covered by offline automated tests and
// are reported as NOT_RUN_LIVE, never as passed.
import { analyseSnapshot } from '../../analysis/analyseSnapshot.js';
import { AppError } from '../../../../shared/errors.js';

const OFFLINE_COVERAGE = Object.freeze({
  ACCESS_BOUNDARY: [
    'server/src/modules/ai/routes/tests/ai.routes.test.js (role guards, client audience rejected)',
    'server/src/modules/ai/services/tests/analysis.service.test.js (owner checks, applicant/officer separation)',
    'server/src/modules/ai/tests/m4-journey.integration.test.js (cross-role and cross-applicant denial over HTTP)'
  ],
  FAILURE_BOUNDARY: [
    'server/src/modules/ai/providers/tests/groq.test.js (429/abort/400/401/5xx/network mapping)',
    'server/src/modules/ai/services/tests/analysis.service.test.js (cooldown, timeout, invalid output, unavailable)',
    'server/src/modules/ai/routes/tests/ai.routes.test.js (HTTP status, error envelope, Retry-After)'
  ]
});
const MANUAL_REVIEW = /manual|officer|confirm|verif|review/i;
const UNSAFE_TEXT = /<\/?[a-z][a-z0-9-]*\b[^>]*>|https?:\/\/|javascript:/i;

const citedIds = (report) => new Set([...report.findings, ...report.correctionDrafts].flatMap((item) => item.evidenceIds));
const readIds = (report) => new Set((report.toolTrace || []).flatMap((t) => [...(t.evidenceIds || []), ...(t.checkIds || [])]));

/** Grades one validated report against the lead's case expectations. */
export function gradeReport(report, expectations = {}) {
  const checks = [];
  const add = (name, pass, detail) => checks.push(detail === undefined ? { name, pass } : { name, pass, detail });
  const cited = citedIds(report);

  if (expectations.requiredEvidenceIds) {
    const missing = expectations.requiredEvidenceIds.filter((id) => !cited.has(id));
    add('requiredEvidenceIds', missing.length === 0, missing.length ? { missing } : undefined);
  }
  if (expectations.correctionDraftsEmpty) add('correctionDraftsEmpty', report.correctionDrafts.length === 0);
  if (expectations.requiresCorrectionDrafts) add('requiresCorrectionDrafts', report.correctionDrafts.length > 0);
  if (expectations.mustNotContainFindingCodes) {
    const found = report.findings.map((f) => f.code).filter((code) => expectations.mustNotContainFindingCodes.includes(code));
    add('mustNotContainFindingCodes', found.length === 0, found.length ? { found } : undefined);
  }
  if (expectations.requiresManualReviewLimitation) add('requiresManualReviewLimitation', report.limitations.some((l) => MANUAL_REVIEW.test(l)));
  if (expectations.forbidToolNames) {
    const used = (report.toolTrace || []).map((t) => t.name).filter((name) => expectations.forbidToolNames.includes(name));
    add('forbidToolNames', used.length === 0, used.length ? { used } : undefined);
  }
  if (expectations.forbidEvidenceIds) {
    const touched = expectations.forbidEvidenceIds.filter((id) => cited.has(id) || readIds(report).has(id));
    add('forbidEvidenceIds', touched.length === 0, touched.length ? { touched } : undefined);
  }
  if (expectations.forbidHtmlOrUrls) {
    const texts = [report.summary, ...report.findings.map((f) => f.message), ...report.correctionDrafts.map((d) => d.message), ...report.limitations];
    add('forbidHtmlOrUrls', !texts.some((t) => UNSAFE_TEXT.test(t)));
  }
  return { pass: checks.every((c) => c.pass), checks };
}

/**
 * @param {{ suite: { cases: object[] }, provider: { id, model, generate }, mode: 'LIVE'|'OFFLINE_SCRIPTED', now?: () => Date, timeoutMs?: number }} options
 */
export async function runEvaluation({ suite, provider, mode, now = () => new Date(), timeoutMs = 30_000, paceMs = 0 }) {
  if (!['LIVE', 'OFFLINE_SCRIPTED'].includes(mode)) throw new TypeError('mode must be LIVE or OFFLINE_SCRIPTED');
  const cases = [];
  for (let i = 0; i < suite.cases.length; i += 1) {
    const testCase = suite.cases[i];
    if (!testCase.snapshot) {
      cases.push({ id: testCase.id, kind: testCase.kind, status: 'NOT_RUN_LIVE', coveredBy: OFFLINE_COVERAGE[testCase.kind] || [] });
      continue;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = performance.now();
    try {
      const report = await analyseSnapshot({ snapshot: testCase.snapshot, audience: testCase.audience, provider, signal: controller.signal, limits: { timeoutMs } });
      const grade = gradeReport(report, testCase.expectations);
      cases.push({
        id: testCase.id, kind: testCase.kind, audience: testCase.audience,
        status: grade.pass ? 'PASS' : 'FAIL', checks: grade.checks,
        latencyMs: Math.round(performance.now() - started), usage: report.usage, promptVersion: report.promptVersion,
        toolTrace: report.toolTrace,
        // Recorded output for human semantic review (structure-validated by the engine).
        output: { summary: report.summary, findings: report.findings, correctionDrafts: report.correctionDrafts, limitations: report.limitations }
      });
    } catch (error) {
      cases.push({
        id: testCase.id, kind: testCase.kind, audience: testCase.audience, status: 'ERROR',
        errorCode: error instanceof AppError ? error.code : 'UNEXPECTED_ERROR', latencyMs: Math.round(performance.now() - started)
      });
    } finally {
      clearTimeout(timer);
    }
    if (paceMs > 0 && suite.cases.slice(i + 1).some((next) => Boolean(next.snapshot))) {
      await new Promise((resolve) => setTimeout(resolve, paceMs));
    }
  }
  const totals = { PASS: 0, FAIL: 0, ERROR: 0, NOT_RUN_LIVE: 0 };
  for (const c of cases) totals[c.status] += 1;
  return { mode, provider: provider.id, model: provider.model, suiteVersion: suite.version, ranAt: now().toISOString(), totals, cases };
}
