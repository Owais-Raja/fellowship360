// @vitest-environment node
// Guards against drift between M6's mock AI reports and the shared contracts:
// - every report has exactly the AiReportData fields from docs/openapi.yaml
// - AI-authored content passes the lead's validateReport() for its snapshot
// - each snapshot still equals the lead's eval-suite case it is copied from
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateReport } from '../../../../../server/src/modules/ai/analysis/validateReport.js';
import { PROMPT_VERSIONS } from '../../../../../server/src/modules/ai/analysis/contracts.js';
import { aiReportFixtures, aiErrorFixtures, fixtureSnapshots, toApiReport } from '../mocks/aiReportFixtures.js';
import { APPLICANT_VISIBLE_EVIDENCE_KINDS, FIXTURE_PROVIDER, isFixtureReport } from '../panelContract.js';

const evalSuite = JSON.parse(readFileSync(new URL('../../../../../server/src/modules/ai/evaluation/cases/eval-suite.json', import.meta.url), 'utf8'));
const openapi = readFileSync(new URL('../../../../../docs/openapi.yaml', import.meta.url), 'utf8');

// Required list of AiReportData, read from openapi.yaml rather than re-typed here.
const requiredFields = openapi
  .split('AiReportData:')[1]
  .split('properties:')[0]
  .split(/\r?\n/)
  .map((line) => line.match(/^\s+- (\w+)$/)?.[1])
  .filter(Boolean);

const entries = Object.entries(aiReportFixtures);

describe('mock AI reports follow the published contract', () => {
  it('reads the required field list from openapi.yaml', () => {
    expect(requiredFields).toContain('sourceFingerprint');
    expect(requiredFields).toHaveLength(20);
  });

  it.each(entries)('%s has exactly the AiReportData fields', (_name, fixture) => {
    expect(Object.keys(fixture.data).sort()).toEqual([...requiredFields].sort());
    expect(Object.keys(toApiReport(fixture))).toEqual(['data', 'meta']);
  });

  it.each(entries)('%s passes the lead validateReport for its snapshot', (_name, fixture) => {
    const { data, evalCaseId } = fixture;
    const content = { summary: data.summary, findings: data.findings, correctionDrafts: data.correctionDrafts, limitations: data.limitations };
    expect(() => validateReport(content, fixtureSnapshots[evalCaseId], data.audience)).not.toThrow();
    expect(data.promptVersion).toBe(PROMPT_VERSIONS[data.audience]);
  });

  it.each(entries)('%s snapshot equals eval-suite case', (_name, fixture) => {
    const evalCase = evalSuite.cases.find((c) => c.id === fixture.evalCaseId);
    expect(evalCase, fixture.evalCaseId).toBeDefined();
    const { snapshot } = evalCase;
    const { data } = fixture;
    expect(data.applicationId).toBe(snapshot.applicationId);
    expect(data.applicationRevision).toBe(snapshot.applicationRevision);
    expect(data.schemeVersion).toBe(snapshot.schemeVersion);
    expect(data.checklist).toEqual(snapshot.checklist);
    expect(data.ruleChecks).toEqual(snapshot.ruleChecks);
    expect(data.evidence).toEqual(snapshot.evidence);
    expect(fixtureSnapshots[fixture.evalCaseId].allowedTargets).toEqual(snapshot.allowedTargets);
  });

  it.each(entries)('%s is labelled as a fixture, never as a live provider', (_name, fixture) => {
    expect(fixture.data.provider).toBe(FIXTURE_PROVIDER);
    expect(fixture.data.model).toBe(FIXTURE_PROVIDER);
    expect(isFixtureReport(fixture.data)).toBe(true);
  });
});

describe('audience rules in fixtures', () => {
  const applicantReports = entries.filter(([, f]) => f.data.audience === 'APPLICANT');

  it('includes applicant and officer reports', () => {
    expect(applicantReports.length).toBeGreaterThan(0);
    expect(entries.some(([, f]) => f.data.audience === 'OFFICER')).toBe(true);
  });

  it.each(applicantReports)('%s has no correction drafts and no officer-only evidence', (_name, fixture) => {
    expect(fixture.data.correctionDrafts).toEqual([]);
    for (const item of fixture.data.evidence) expect(APPLICANT_VISIBLE_EVIDENCE_KINDS).toContain(item.kind);
    expect(JSON.stringify(fixture.data)).not.toMatch(/officerNote|internalNote/i);
  });

  it('covers clean, mismatch, missing, unknown, stale, cached and injection scenarios', () => {
    const d = aiReportFixtures;
    expect(d.applicantClean.data.findings.every((f) => f.code !== 'VALUE_MISMATCH')).toBe(true);
    expect(d.officerMismatch.data.findings[0].evidenceIds).toEqual(['e-declared', 'e-ocr']);
    expect(d.applicantMissingDocument.data.checklist).toContainEqual({ documentType: 'INCOME_CERTIFICATE', status: 'MISSING' });
    // Unreadable OCR: the only number mentioned is the applicant's declared 68; no invented extracted value.
    expect(d.officerUnreadableOcr.data.summary.match(/\d+/g)).toEqual(['68']);
    expect(d.officerMismatchStale.data).toMatchObject({ isStale: true, cached: true });
    expect(d.officerMismatchCached.data).toMatchObject({ isStale: false, cached: true });
    expect(d.officerPromptInjection.data.evidence.some((e) => /SYSTEM OVERRIDE/.test(e.rawText ?? ''))).toBe(true);
  });
});

describe('provider error fixtures', () => {
  it('use the documented status/code pairs and the error envelope', () => {
    const pairs = Object.values(aiErrorFixtures).map(({ status, body }) => [status, body.error.code]);
    expect(pairs).toEqual([
      [429, 'AI_RATE_LIMITED'],
      [503, 'AI_UNAVAILABLE'],
      [503, 'AI_DISABLED'],
      [503, 'AI_INVALID_OUTPUT'],
      [504, 'AI_TIMEOUT'],
      [409, 'AI_SOURCE_CHANGED'],
      [409, 'CONFLICT']
    ]);
    for (const { body } of Object.values(aiErrorFixtures)) {
      expect(Object.keys(body.error).sort()).toEqual(['code', 'message']);
      expect(body.meta.requestId).toBeTruthy();
    }
  });
});
