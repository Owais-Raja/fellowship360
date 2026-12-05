// M4 (Member 3) O1: generate authorized, audience-filtered AI snapshot fixtures for the lead's
// analyseSnapshot engine and Member 5's panels. Synthetic data only.
// Rule checks come from M2's real evaluator + rule-source registry; OCR evidence comes from the
// recorded Tesseract spike. Regenerate: node src/modules/ai/snapshots/fixtures/generate-snapshot-fixtures.js
import { readFileSync, writeFileSync } from 'node:fs';
import { evaluateEligibility, buildRuleSourceRegistry, loadDemoFixtures } from '../../../schemes/index.js';
import { AI_AUDIENCE } from '../../../../shared/enums.js';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const spike = read('../../../ocr/fixtures/spike-results.json');
const { schemes, cycles } = loadDemoFixtures();
const nfst = schemes.find((s) => s.code === 'NFST');
const nfstCycle = cycles.find((c) => c.id === 'NFST-2026-27');
const ruleSources = buildRuleSourceRegistry(nfst);

// Inputs match M2 regression scenario "applicant-b-nfst-declared-78" (NFST uses academics.pgPercent).
const inputsB = {
  profile: { category: 'ST', dateOfBirth: '1998-01-20' },
  academics: { qualificationLevel: 'PG', pgPercent: 78 },
  admission: { programLevel: 'PHD', mode: 'FULL_TIME' }
};

/** Merge evaluator outcomes with configured rule text; outcomes are never authored here. */
function ruleChecksFor(inputs) {
  const evaluation = evaluateEligibility({ scheme: nfst, cycle: nfstCycle, inputs, inputSource: 'DECLARED', now: () => new Date('2026-12-05T10:00:00.000Z') });
  const outcomes = new Map([...evaluation.groups, ...evaluation.checks].map((c) => [c.checkId, c]));
  return ruleSources.checks.map((source) => {
    const evaluated = outcomes.get(source.checkId);
    return {
      checkId: source.checkId,
      parentId: source.parentId,
      kind: source.kind,
      ...(source.kind === 'CONDITION' ? { field: source.field, operator: source.operator, expected: source.expected, actual: evaluated.actual ?? null } : { type: source.type }),
      outcome: evaluated.outcome,
      sourceText: source.sourceText
    };
  });
}

const fieldEvidence = (inputs) => [
  ['e-category', 'profile.category', inputs.profile.category],
  ['e-dob', 'profile.dateOfBirth', inputs.profile.dateOfBirth],
  ['e-qualification', 'academics.qualificationLevel', inputs.academics.qualificationLevel],
  ['e-pg-percent', 'academics.pgPercent', inputs.academics.pgPercent],
  ['e-program', 'admission.programLevel', inputs.admission.programLevel],
  ['e-mode', 'admission.mode', inputs.admission.mode]
].map(([id, field, value]) => ({ id, kind: 'APPLICATION_FIELD', field, value }));

const DOCS = [
  ['doc-photo', 'PHOTO'], ['doc-dob', 'DOB_PROOF'], ['doc-category', 'CATEGORY_CERTIFICATE'],
  ['doc-marksheet', 'MARKSHEET'], ['doc-admission', 'ADMISSION_LETTER']
];

function documentEvidence(present, { marksheetVersion = 1, ocrStatus = 'COMPLETED', verification = {} } = {}) {
  return DOCS.filter(([, type]) => present.includes(type)).map(([documentId, documentType]) => ({
    id: `e-${documentId}`,
    kind: 'DOCUMENT',
    documentId,
    documentType,
    documentVersion: documentType === 'MARKSHEET' ? marksheetVersion : 1,
    verificationStatus: verification[documentType] || 'PENDING_REVIEW',
    ocrStatus: documentType === 'MARKSHEET' ? ocrStatus : 'NOT_STARTED'
  }));
}

/** OCR candidate as evidence. Unknown readings stay value:null; rawText is never sent to the model. */
function ocrEvidence(spikeCase, { documentVersion = 1, extractionVersion = 1 } = {}) {
  const extraction = spike.runs.find((r) => r.case === spikeCase).extraction;
  const pct = extraction.candidates.find((c) => c.field === 'percentage');
  return {
    id: 'e-ocr-percentage',
    kind: 'OCR_FIELD',
    documentId: 'doc-marksheet',
    documentVersion,
    extractionVersion,
    field: 'percentage',
    comparesWith: 'academics.pgPercent',
    candidateStatus: pct.status,
    value: pct.value,
    confidence: pct.confidence,
    sourceText: pct.sourceText,
    flags: extraction.flags.map((f) => f.code),
    source: extraction.source
  };
}

const checklist = (present) => nfst.documentRequirements.filter((r) => r.required)
  .map((r) => ({ documentType: r.type, status: present.includes(r.type) ? 'PRESENT' : 'MISSING' }));

const ALL_DOCS = DOCS.map(([, t]) => t);
const allFields = fieldEvidence(inputsB).map((e) => e.field);
const base = (applicationId, applicationRevision, present) => ({
  applicationId,
  applicationRevision,
  schemeCode: 'NFST',
  schemeVersion: nfst.version,
  cycleId: nfstCycle.id,
  demoLabel: nfst.demoLabel,
  checklist: checklist(present)
});

const reviewNote = { id: 'e-review-note-1', kind: 'REVIEW_NOTE', text: 'Synthetic internal note: compare marksheet with original at verification counter.' };
const deficiency = {
  id: 'e-deficiency-1',
  kind: 'DEFICIENCY',
  deficiencyId: 'def-1',
  status: 'OPEN',
  target: { field: 'academics.pgPercent', documentId: 'doc-marksheet' },
  sourceDocumentVersion: 1,
  reason: 'Declared percentage 78 differs from the marksheet. Upload the correct marksheet or correct the declared value.'
};

const scenarios = {
  officerMismatch: {
    description: 'Applicant B (NFST) UNDER_REVIEW: declared pgPercent 78, real OCR of synthetic marksheet reads 72.',
    audience: AI_AUDIENCE.OFFICER,
    applicationStatus: 'UNDER_REVIEW',
    snapshot: {
      ...base('app-b-nfst', 4, ALL_DOCS),
      allowedTargets: { fields: allFields, documentIds: DOCS.map(([id]) => id) },
      correctionScope: null,
      evidence: [...fieldEvidence(inputsB), ...documentEvidence(ALL_DOCS), ocrEvidence('mismatch-b'), reviewNote],
      ruleChecks: ruleChecksFor(inputsB)
    }
  },
  applicantDraft: {
    description: 'Applicant B (NFST) DRAFT preflight: same data, applicant audience, no officer-only evidence.',
    audience: AI_AUDIENCE.APPLICANT,
    applicationStatus: 'DRAFT',
    snapshot: {
      ...base('app-b-nfst', 3, ALL_DOCS),
      allowedTargets: { fields: allFields, documentIds: DOCS.map(([id]) => id) },
      correctionScope: null,
      evidence: [...fieldEvidence(inputsB), ...documentEvidence(ALL_DOCS), ocrEvidence('mismatch-b')],
      ruleChecks: ruleChecksFor(inputsB)
    }
  },
  applicantCorrection: {
    description: 'Applicant B NEEDS_CORRECTION: allowed targets narrowed to the officer-requested scope; deficiency reason visible, internal notes absent.',
    audience: AI_AUDIENCE.APPLICANT,
    applicationStatus: 'NEEDS_CORRECTION',
    snapshot: {
      ...base('app-b-nfst', 5, ALL_DOCS),
      allowedTargets: { fields: ['academics.pgPercent'], documentIds: ['doc-marksheet'] },
      correctionScope: [{ deficiencyId: 'def-1', field: 'academics.pgPercent', documentId: 'doc-marksheet', status: 'OPEN' }],
      evidence: [...fieldEvidence(inputsB), ...documentEvidence(ALL_DOCS, { verification: { PHOTO: 'VERIFIED_BY_OFFICER', DOB_PROOF: 'VERIFIED_BY_OFFICER', CATEGORY_CERTIFICATE: 'VERIFIED_BY_OFFICER', MARKSHEET: 'NEEDS_CORRECTION', ADMISSION_LETTER: 'VERIFIED_BY_OFFICER' } }), ocrEvidence('mismatch-b'), deficiency],
      ruleChecks: ruleChecksFor(inputsB)
    }
  },
  officerUnreadable: {
    description: 'Unreadable OCR: real blurred-fixture run returned NOT_FOUND (it read an implausible "200%"); value stays null.',
    audience: AI_AUDIENCE.OFFICER,
    applicationStatus: 'UNDER_REVIEW',
    snapshot: {
      ...base('app-u-nfst', 2, ALL_DOCS),
      allowedTargets: { fields: allFields, documentIds: DOCS.map(([id]) => id) },
      correctionScope: null,
      evidence: [...fieldEvidence({ ...inputsB, academics: { ...inputsB.academics, pgPercent: 72 } }), ...documentEvidence(ALL_DOCS), ocrEvidence('unreadable-u')],
      ruleChecks: ruleChecksFor({ ...inputsB, academics: { ...inputsB.academics, pgPercent: 72 } })
    }
  },
  officerMissingDocument: {
    description: 'Admission letter missing: backend checklist says MISSING; the model must explain it, not invent its existence.',
    audience: AI_AUDIENCE.OFFICER,
    applicationStatus: 'UNDER_REVIEW',
    snapshot: {
      ...base('app-m-nfst', 2, ALL_DOCS.filter((t) => t !== 'ADMISSION_LETTER')),
      allowedTargets: { fields: allFields, documentIds: DOCS.filter(([, t]) => t !== 'ADMISSION_LETTER').map(([id]) => id) },
      correctionScope: null,
      evidence: [...fieldEvidence({ ...inputsB, academics: { ...inputsB.academics, pgPercent: 72 } }), ...documentEvidence(ALL_DOCS.filter((t) => t !== 'ADMISSION_LETTER')), ocrEvidence('mismatch-b')],
      ruleChecks: ruleChecksFor({ ...inputsB, academics: { ...inputsB.academics, pgPercent: 72 } })
    }
  }
};

const output = {
  contract: 'M4 authorized snapshot for analyseSnapshot({ snapshot, audience, provider, signal, limits }) — O1 proposal',
  generatedFrom: { scheme: `${nfst.code}@${nfst.version}`, cycle: nfstCycle.id, ocrSpikeRanAt: spike.ranAt },
  notes: [
    'Synthetic data only. OCR evidence shows what text was read, not authenticity.',
    'Snapshots carry no names, contact details, file binaries, storage keys or OCR raw text.',
    'Applicant snapshots exclude REVIEW_NOTE evidence; during NEEDS_CORRECTION allowedTargets equal the open deficiency scope.',
    'ruleChecks come from M2 evaluateEligibility + buildRuleSourceRegistry; outcomes are never model- or fixture-authored.'
  ],
  scenarios
};
writeFileSync(new URL('./snapshot-examples.json', import.meta.url), `${JSON.stringify(output, null, 2)}\n`);
console.log(`wrote ${Object.keys(scenarios).length} snapshot scenarios`);
