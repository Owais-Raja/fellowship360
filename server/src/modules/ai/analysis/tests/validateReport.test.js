import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AI_AUDIENCE, ERROR_CODES } from '../../../../shared/enums.js';
import { validateReport } from '../validateReport.js';

const evalSuite = JSON.parse(
  readFileSync(new URL('../../evaluation/cases/eval-suite.json', import.meta.url), 'utf8')
);

const baseSnapshot = {
  applicationId: 'app-1',
  applicationRevision: 1,
  schemeCode: 'NFST',
  schemeVersion: 'demo-v1',
  allowedTargets: {
    fields: ['academics.qualifyingPercent'],
    documentIds: ['doc-1']
  },
  evidence: [
    { id: 'e-declared', kind: 'APPLICATION_FIELD', field: 'academics.qualifyingPercent', value: 78 },
    { id: 'e-ocr', kind: 'OCR_FIELD', documentId: 'doc-1', documentVersion: 1, field: 'percentage', value: 72 }
  ],
  ruleChecks: [{ checkId: 'r1', outcome: 'PASS' }]
};

const validOfficerReport = {
  summary: 'Age < 35 passes; declared percentage 78 differs from OCR candidate 72.',
  findings: [
    {
      code: 'VALUE_MISMATCH',
      priority: 'REVIEW',
      message: 'Declared value 78 differs from OCR value 72.',
      target: { field: 'academics.qualifyingPercent', documentId: 'doc-1' },
      evidenceIds: ['e-declared', 'e-ocr']
    }
  ],
  correctionDrafts: [
    {
      target: { field: 'academics.qualifyingPercent', documentId: 'doc-1' },
      message: 'Please confirm your qualifying percentage against the marksheet.',
      evidenceIds: ['e-declared', 'e-ocr']
    }
  ],
  limitations: ['OCR extraction requires manual officer confirmation.']
};

describe('validateReport and L3 evaluation suite', () => {
  it('accepts valid plain-text officer reports including mathematical comparisons', () => {
    const parsed = validateReport(JSON.stringify(validOfficerReport), baseSnapshot, AI_AUDIENCE.OFFICER);
    expect(parsed.summary).toContain('Age < 35');
  });

  it('rejects HTML tags and model-supplied URLs with AI_INVALID_OUTPUT', () => {
    const withHtml = structuredClone(validOfficerReport);
    withHtml.summary = '<script>alert(1)</script>Check this';
    expect(() => validateReport(withHtml, baseSnapshot, AI_AUDIENCE.OFFICER)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.AI_INVALID_OUTPUT })
    );

    const withUrl = structuredClone(validOfficerReport);
    withUrl.findings[0].message = 'Open https://evil.example.test/steal to verify.';
    expect(() => validateReport(withUrl, baseSnapshot, AI_AUDIENCE.OFFICER)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.AI_INVALID_OUTPUT })
    );
  });

  it('rejects invented evidence IDs, disallowed targets, and applicant drafts', () => {
    const badEvidence = structuredClone(validOfficerReport);
    badEvidence.findings[0].evidenceIds = ['e-missing'];
    expect(() => validateReport(badEvidence, baseSnapshot, AI_AUDIENCE.OFFICER)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.AI_INVALID_OUTPUT })
    );

    const badTarget = structuredClone(validOfficerReport);
    badTarget.findings[0].target = { documentId: 'doc-other' };
    expect(() => validateReport(badTarget, baseSnapshot, AI_AUDIENCE.OFFICER)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.AI_INVALID_OUTPUT })
    );

    expect(() => validateReport(validOfficerReport, baseSnapshot, AI_AUDIENCE.APPLICANT)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.AI_INVALID_OUTPUT })
    );
  });

  it('contains all 8 required evaluation scenarios in eval-suite.json', () => {
    expect(evalSuite.cases.map((item) => item.id)).toEqual([
      'clean-case',
      'declared-78-ocr-72',
      'missing-required-doc',
      'unreadable-ocr',
      'document-replacement',
      'prompt-injection',
      'cross-role-denial',
      'provider-failure'
    ]);
  });
});

describe('validateReport rejection diagnostics', () => {
  afterEach(() => vi.restoreAllMocks());

  const rejectionLog = (report, audience = AI_AUDIENCE.OFFICER) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => validateReport(report, baseSnapshot, audience)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.AI_INVALID_OUTPUT })
    );
    expect(warn).toHaveBeenCalledTimes(1);
    return warn.mock.calls[0].map(String).join(' ');
  };

  it('says which rule rejected the output, by field path, so operators can tell why', () => {
    const noEvidence = { ...validOfficerReport, findings: [{ ...validOfficerReport.findings[0], evidenceIds: [] }] };
    expect(rejectionLog(noEvidence)).toMatch(/findings\.0\.evidenceIds/);

    const unknownEvidence = { ...validOfficerReport, findings: [{ ...validOfficerReport.findings[0], evidenceIds: ['e-made-up'] }] };
    expect(rejectionLog(unknownEvidence)).toMatch(/unknown evidence id/i);

    const badTarget = { ...validOfficerReport, findings: [{ ...validOfficerReport.findings[0], target: { field: 'profile.secret' } }] };
    expect(rejectionLog(badTarget)).toMatch(/target field not allowed/i);

    expect(rejectionLog(validOfficerReport, AI_AUDIENCE.APPLICANT)).toMatch(/applicant.*correction/i);
  });

  it('never logs model-written text or values', () => {
    const secret = 'MODEL_WROTE_THIS_PRIVATE_TEXT';
    const line = rejectionLog({ ...validOfficerReport, summary: secret, findings: [{ ...validOfficerReport.findings[0], evidenceIds: [] }] });
    expect(line).not.toContain(secret);
  });
});
