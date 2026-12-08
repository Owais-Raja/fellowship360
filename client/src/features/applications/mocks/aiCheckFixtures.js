// Synthetic APPLICANT "Check my application" reports for screens and tests (A5).
// M4's endpoints are not merged yet, so these cannot be recorded from the server
// like applicationFixtures.json. Instead tests/aiCheckFixtures.contract.test.js
// checks every report against the server's own validateReport (schema, plain
// text, evidence references, empty correctionDrafts), the OpenAPI field list and
// the recorded M3 application (same IDs, revisions and document IDs).
// provider 'fixture' makes the panel label them "Fixture — not live AI output".

const APPLICATION_ID = '000000000000000000000002';
const MARKSHEET_ID = '000000000000000000000006';
const NFST_DOCUMENTS = ['PHOTO', 'DOB_PROOF', 'CATEGORY_CERTIFICATE', 'MARKSHEET', 'ADMISSION_LETTER'];

const declaredPg = { id: 'e-declared-pg', kind: 'APPLICATION_FIELD', field: 'academics.pgPercent', value: 78 };
const ocrPg = { id: 'e-ocr-pg', kind: 'OCR_FIELD', documentId: MARKSHEET_ID, documentVersion: 1, extractionVersion: 1, field: 'percentage', value: 72 };
const declaredCategory = { id: 'e-declared-category', kind: 'APPLICATION_FIELD', field: 'profile.category', value: 'ST' };

const mismatch = {
  code: 'VALUE_MISMATCH',
  priority: 'REVIEW',
  message: 'Your saved PG percentage (78) differs from the value read from your marksheet (72). Check the marksheet and correct the field if needed.',
  target: { field: 'academics.pgPercent', documentId: MARKSHEET_ID },
  evidenceIds: [declaredPg.id, ocrPg.id]
};

function report(overrides) {
  return {
    analysisId: 'fixture-analysis-1',
    applicationId: APPLICATION_ID,
    audience: 'APPLICANT',
    status: 'COMPLETED',
    sourceFingerprint: 'fixture-fingerprint-r7',
    applicationRevision: 7,
    schemeVersion: 'demo-v1',
    generatedAt: '2026-12-06T10:05:00.000Z',
    provider: 'fixture',
    model: 'fixture',
    promptVersion: 'check-v2',
    isStale: false,
    cached: false,
    summary: 'One value needs checking before you submit.',
    checklist: NFST_DOCUMENTS.map((documentType) => ({ documentType, status: 'PRESENT' })),
    ruleChecks: [{ checkId: 'nfst-pg-percent', outcome: 'PASS' }],
    findings: [mismatch],
    correctionDrafts: [],
    limitations: ['Values read from documents need human confirmation.'],
    evidence: [declaredPg, ocrPg],
    ...overrides
  };
}

/** `state` names the recorded application example (applicationFixtures.json) each report belongs to. */
export const aiCheckReports = Object.freeze({
  draftMismatch: { state: 'draftComplete', data: report({}) },
  draftClean: {
    state: 'draftComplete',
    data: report({
      analysisId: 'fixture-analysis-2',
      summary: 'Nothing in your saved application needs attention.',
      findings: [],
      evidence: [declaredPg]
    })
  },
  draftStale: { state: 'draftComplete', data: report({ isStale: true, cached: true }) },
  correction: {
    state: 'responded',
    data: report({
      analysisId: 'fixture-analysis-3',
      sourceFingerprint: 'fixture-fingerprint-r11',
      applicationRevision: 11,
      generatedAt: '2026-12-06T10:06:00.000Z',
      summary: 'The requested correction is about your PG percentage and marksheet.',
      findings: [
        mismatch,
        {
          code: 'OTHER_CONCERN',
          priority: 'INFO',
          message: 'Your saved category is ST. This is not part of the correction request.',
          target: { field: 'profile.category' },
          evidenceIds: [declaredCategory.id]
        }
      ],
      evidence: [declaredPg, ocrPg, declaredCategory]
    })
  }
});

export const aiCheckEnvelope = (data) => ({ data, meta: { requestId: 'mock-request-id' } });

/** Error envelopes for each AI error code the screens handle (codes from the M4 handoff and M3 context §8.3). */
export const aiCheckErrors = Object.freeze({
  AI_DISABLED: { status: 503, code: 'AI_DISABLED' },
  AI_UNAVAILABLE: { status: 503, code: 'AI_UNAVAILABLE' },
  AI_INVALID_OUTPUT: { status: 503, code: 'AI_INVALID_OUTPUT' },
  AI_RATE_LIMITED: { status: 429, code: 'AI_RATE_LIMITED' },
  AI_TIMEOUT: { status: 504, code: 'AI_TIMEOUT' },
  AI_SOURCE_CHANGED: { status: 409, code: 'AI_SOURCE_CHANGED' },
  CONFLICT: { status: 409, code: 'CONFLICT' }
});
