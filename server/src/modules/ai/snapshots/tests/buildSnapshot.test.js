import { beforeAll, describe, expect, it } from 'vitest';
import { buildSnapshot } from '../buildSnapshot.js';
import { fingerprintSnapshot } from '../fingerprint.js';
import { createSchemesService, createFixtureRepository } from '../../../schemes/index.js';
import { analyseSnapshot } from '../../analysis/analyseSnapshot.js';

let scheme;
beforeAll(async () => {
  const schemes = createSchemesService({ repository: createFixtureRepository(), now: () => new Date('2026-12-05T10:00:00Z') });
  const declared = {
    profile: { name: 'Synthetic Applicant B', email: 'b@example.test', category: 'ST', dateOfBirth: '1998-01-20' },
    academics: { qualificationLevel: 'PG', pgPercent: 78 },
    admission: { programLevel: 'PHD', mode: 'FULL_TIME' }
  };
  scheme = {
    declared,
    config: await schemes.getCycleConfiguration('NFST-2026-27'),
    ruleSources: await schemes.getRuleSources('NFST-2026-27'),
    evaluation: await schemes.evaluateForCycle({ cycleId: 'NFST-2026-27', schemeVersion: 'demo-v1', inputs: declared, inputSource: 'DECLARED' })
  };
});

const docs = (overrides = {}) => [
  ['doc-photo', 'PHOTO'], ['doc-dob', 'DOB_PROOF'], ['doc-cat', 'CATEGORY_CERTIFICATE'], ['doc-marksheet', 'MARKSHEET'], ['doc-admission', 'ADMISSION_LETTER']
].map(([id, type]) => ({ id, type, version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW', ...(overrides[id] || {}) }));

const completed = (documentVersion = 1, extractionVersion = 1, value = 72) => ({
  documentId: 'doc-marksheet', documentVersion, extractionVersion, status: 'COMPLETED', source: 'LIVE_OCR',
  rawText: 'Candidate Name: Synthetic Applicant B\nPercentage: 72.00%', meanConfidence: 86,
  candidates: [{ field: 'percentage', status: 'FOUND', value, confidence: 96.4, sourceText: `Percentage: ${value}.00%` }], error: null
});

function input({ audience = 'OFFICER', status = 'UNDER_REVIEW', documents = docs(), extractions = [completed()], deficiencies = [], reviewNotes = [], declared } = {}) {
  return {
    audience,
    caseData: {
      application: { id: 'app-b', ownerId: 'user-b', status, revision: 4, cycleId: 'NFST-2026-27', schemeCode: 'NFST', schemeVersion: 'demo-v1', declared: declared || scheme.declared },
      documents, deficiencies, reviewNotes
    },
    extractions,
    scheme: { config: scheme.config, ruleSources: scheme.ruleSources, evaluation: scheme.evaluation }
  };
}
const byKind = (snapshot, kind) => snapshot.evidence.filter((e) => e.kind === kind);

describe('buildSnapshot: officer audience', () => {
  it('carries scheme context, declared rule fields only, checklist and evaluator outcomes', () => {
    const s = buildSnapshot(input());
    expect(s).toMatchObject({ applicationId: 'app-b', applicationRevision: 4, schemeCode: 'NFST', schemeVersion: 'demo-v1', cycleId: 'NFST-2026-27' });
    expect(byKind(s, 'APPLICATION_FIELD').map((e) => [e.field, e.value])).toEqual(expect.arrayContaining([['academics.pgPercent', 78], ['profile.category', 'ST']]));
    expect(s.checklist).toContainEqual({ documentType: 'MARKSHEET', status: 'PRESENT' });
    expect(s.ruleChecks.find((c) => c.checkId === 'NFST.CATEGORY_ST')).toMatchObject({ outcome: 'PASS', actual: 'ST', sourceText: expect.any(String) });
  });

  it('never includes identity/contact data, raw OCR text or evaluation timestamps', () => {
    const text = JSON.stringify(buildSnapshot(input()));
    expect(text).not.toMatch(/Synthetic Applicant B|example\.test|rawText|evaluatedAt|ownerId|user-b/);
  });

  it('targets only scheme-relevant fields that exist, and current documents', () => {
    const s = buildSnapshot(input());
    expect(s.allowedTargets.fields).toEqual(expect.arrayContaining(['profile.category', 'academics.pgPercent', 'admission.mode']));
    expect(s.allowedTargets.fields).not.toContain('profile.name');
    expect(s.allowedTargets.fields).not.toContain('admission.institutionQsRank'); // NOS-only field
    expect(s.allowedTargets.fields.some((f) => f.startsWith('derived.'))).toBe(false);
    expect(s.allowedTargets.documentIds).toEqual(['doc-photo', 'doc-dob', 'doc-cat', 'doc-marksheet', 'doc-admission']);
  });

  it('adds OCR candidates for the current document version with read-time mismatch flags', () => {
    const [ocr] = byKind(buildSnapshot(input()), 'OCR_FIELD');
    expect(ocr).toMatchObject({ documentId: 'doc-marksheet', documentVersion: 1, extractionVersion: 1, field: 'percentage', value: 72, confidence: 96.4, comparesWith: 'academics.pgPercent', flags: ['VALUE_MISMATCH'] });
  });

  it('ignores extractions of an older document version (no inherited extraction)', () => {
    const s = buildSnapshot(input({ documents: docs({ 'doc-marksheet': { version: 2 } }), extractions: [completed(1)] }));
    expect(byKind(s, 'OCR_FIELD')).toEqual([]);
    expect(byKind(s, 'OCR_STATUS')).toEqual([]);
  });

  it('reports failed/processing extraction as an unknown OCR status, never a value', () => {
    const failed = { ...completed(), status: 'FAILED', candidates: [], error: { code: 'OCR_FAILED', message: 'x', retryable: true } };
    const [status] = byKind(buildSnapshot(input({ extractions: [failed] })), 'OCR_STATUS');
    expect(status).toMatchObject({ documentId: 'doc-marksheet', status: 'FAILED', value: null });
  });

  it('marks a missing required document and does not target it', () => {
    const s = buildSnapshot(input({ documents: docs().filter((d) => d.type !== 'ADMISSION_LETTER') }));
    expect(s.checklist).toContainEqual({ documentType: 'ADMISSION_LETTER', status: 'MISSING' });
    expect(s.allowedTargets.documentIds).not.toContain('doc-admission');
  });

  it('includes internal review notes for officers', () => {
    const s = buildSnapshot(input({ reviewNotes: [{ id: 'n1', text: 'Synthetic internal note' }] }));
    expect(byKind(s, 'REVIEW_NOTE')).toHaveLength(1);
  });
});

describe('buildSnapshot: applicant audience', () => {
  const deficiency = { id: 'def-1', status: 'OPEN', target: { field: 'academics.pgPercent', documentId: 'doc-marksheet' }, reason: 'Percentage differs from marksheet.', expectedAction: 'Correct the value or upload the right marksheet.', sourceDocumentVersion: 1 };

  it('excludes internal review notes', () => {
    const s = buildSnapshot(input({ audience: 'APPLICANT', status: 'DRAFT', reviewNotes: [{ id: 'n1', text: 'Synthetic internal note' }] }));
    expect(byKind(s, 'REVIEW_NOTE')).toEqual([]);
    expect(JSON.stringify(s)).not.toContain('internal note');
  });

  it('limits targets to the open correction scope during NEEDS_CORRECTION', () => {
    const resolved = { ...deficiency, id: 'def-0', status: 'RESOLVED', target: { field: 'profile.category' } };
    const s = buildSnapshot(input({ audience: 'APPLICANT', status: 'NEEDS_CORRECTION', deficiencies: [deficiency, resolved] }));
    expect(s.allowedTargets).toEqual({ fields: ['academics.pgPercent'], documentIds: ['doc-marksheet'] });
    expect(s.correctionScope).toEqual([{ deficiencyId: 'def-1', status: 'OPEN', field: 'academics.pgPercent', documentId: 'doc-marksheet' }]);
    expect(byKind(s, 'DEFICIENCY')[0]).toMatchObject({ deficiencyId: 'def-1', reason: deficiency.reason, expectedAction: deficiency.expectedAction });
  });

  it('is accepted by the lead engine (offline scripted provider)', async () => {
    const s = buildSnapshot(input({ audience: 'APPLICANT', status: 'DRAFT' }));
    const ocrId = byKind(s, 'OCR_FIELD')[0].id;
    const report = { summary: 'Check your percentage.', findings: [{ code: 'VALUE_MISMATCH', priority: 'REVIEW', message: 'Declared 78, marksheet reads 72.', target: { field: 'academics.pgPercent', documentId: 'doc-marksheet' }, evidenceIds: ['field:academics.pgPercent', ocrId] }], correctionDrafts: [], limitations: ['OCR needs officer confirmation.'] };
    const provider = { generate: async () => ({ type: 'final', content: report }) };
    await expect(analyseSnapshot({ snapshot: s, audience: 'APPLICANT', provider, signal: new AbortController().signal })).resolves.toMatchObject({ promptVersion: 'check-v2' });
  });
});

describe('fingerprintSnapshot', () => {
  const fp = (opts) => fingerprintSnapshot(buildSnapshot(input(opts)), opts?.audience || 'OFFICER');

  it('is stable for the same sources', () => {
    expect(fp()).toBe(fp());
    expect(fp()).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('changes with declared values, document version, extraction version and review notes', () => {
    const base = fp();
    expect(fp({ declared: { ...scheme.declared, academics: { ...scheme.declared.academics, pgPercent: 72 } } })).not.toBe(base);
    expect(fp({ documents: docs({ 'doc-marksheet': { version: 2 } }), extractions: [] })).not.toBe(base);
    expect(fp({ extractions: [completed(1, 2)] })).not.toBe(base);
    expect(fp({ reviewNotes: [{ id: 'n1', text: 'x' }] })).not.toBe(base);
  });

  it('applicant fingerprint ignores officer-only notes and differs from the officer fingerprint', () => {
    const applicant = { audience: 'APPLICANT', status: 'DRAFT' };
    expect(fp({ ...applicant, reviewNotes: [{ id: 'n1', text: 'x' }] })).toBe(fp(applicant));
    expect(fp(applicant)).not.toBe(fp({ status: 'DRAFT' }));
  });
});
