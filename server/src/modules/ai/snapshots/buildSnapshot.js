// M4: authorized, audience-filtered, immutable input for the lead's analyseSnapshot engine.
// Pure function: the caller has already authenticated/authorized and loaded the case.
// Snapshots carry no identity/contact data, file binaries, storage keys or OCR raw text.
import { AI_AUDIENCE, APPLICATION_STATUS, DEFICIENCY_STATUS, OCR_STATUS } from '../../../shared/enums.js';
import { RULE_FIELD_PATHS } from '../../schemes/index.js';
import { computeOcrFlags, OCR_DECLARED_FIELD_BY_SCHEME } from '../../ocr/contracts.js';

const DERIVED_SOURCE = Object.freeze({ 'derived.ageYears': 'profile.dateOfBirth' });

const readPath = (object, path) => path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), object);
const isPresent = (value) => value !== undefined && value !== null && value !== '';

/** Fields the scheme actually uses (rules + merit keys), mapped from derived inputs to their declared source. */
function schemeFields(ruleSources, config) {
  const used = new Set([
    ...ruleSources.checks.filter((c) => c.kind === 'CONDITION').map((c) => c.field),
    ...(config.meritStrategy?.sortKeys || []).map((k) => k.field)
  ].map((field) => DERIVED_SOURCE[field] || field));
  return RULE_FIELD_PATHS.filter((field) => used.has(field) && !field.startsWith('derived.'));
}

function latestExtraction(extractions, document) {
  return extractions
    .filter((x) => x.documentId === document.id && x.documentVersion === document.version)
    .sort((a, b) => b.extractionVersion - a.extractionVersion)[0] || null;
}

function ocrEvidence(document, extraction, { schemeCode, declared }) {
  const base = { documentId: document.id, documentVersion: extraction.documentVersion, extractionVersion: extraction.extractionVersion };
  const idBase = `${document.id}:v${extraction.documentVersion}:x${extraction.extractionVersion}`;
  if (extraction.status !== OCR_STATUS.COMPLETED) {
    return [{ id: `ocrstatus:${idBase}`, kind: 'OCR_STATUS', ...base, status: extraction.status, errorCode: extraction.error?.code ?? null, value: null }];
  }
  const fieldMap = OCR_DECLARED_FIELD_BY_SCHEME[schemeCode] || {};
  return extraction.candidates.map((candidate) => {
    const comparesWith = fieldMap[candidate.field] ?? null;
    const flags = computeOcrFlags([candidate], { schemeCode, declared: comparesWith ? { [comparesWith]: readPath(declared, comparesWith) } : {} });
    return {
      id: `ocr:${idBase}:${candidate.field}`,
      kind: 'OCR_FIELD',
      ...base,
      field: candidate.field,
      comparesWith,
      candidateStatus: candidate.status,
      value: candidate.value,
      confidence: candidate.confidence,
      sourceText: candidate.sourceText,
      flags: flags.map((f) => f.code),
      source: extraction.source
    };
  });
}

function ruleChecks(ruleSources, evaluation) {
  const evaluated = new Map([...evaluation.groups, ...evaluation.checks].map((c) => [c.checkId, c]));
  return ruleSources.checks.map((source) => {
    const result = evaluated.get(source.checkId);
    return {
      checkId: source.checkId,
      parentId: source.parentId,
      kind: source.kind,
      ...(source.kind === 'CONDITION'
        ? { field: source.field, operator: source.operator, expected: source.expected, actual: result?.actual ?? null }
        : { type: source.type }),
      outcome: result?.outcome ?? 'UNKNOWN',
      sourceText: source.sourceText
    };
  });
}

/**
 * @param {object} input
 * @param {'APPLICANT'|'OFFICER'} input.audience server-derived, never client-supplied
 * @param {{ application, documents, deficiencies?, reviewNotes? }} input.caseData from M3 (+ M5 review info)
 * @param {object[]} input.extractions M4 OCR extraction records for the case's documents
 * @param {{ config, ruleSources, evaluation }} input.scheme from M2 (getCycleConfiguration, getRuleSources, evaluateForCycle)
 */
export function buildSnapshot({ audience, caseData, extractions = [], scheme }) {
  if (!Object.values(AI_AUDIENCE).includes(audience)) throw new TypeError('Unsupported audience');
  const { application, deficiencies = [], reviewNotes = [] } = caseData;
  const declared = application.declared || {};
  const documents = caseData.documents.filter((d) => d.isCurrent !== false);
  const fields = schemeFields(scheme.ruleSources, scheme.config);

  const evidence = [];
  for (const field of fields) {
    const value = readPath(declared, field);
    if (isPresent(value)) evidence.push({ id: `field:${field}`, kind: 'APPLICATION_FIELD', field, value });
  }
  for (const document of documents) {
    const extraction = latestExtraction(extractions, document);
    evidence.push({
      id: `doc:${document.id}`,
      kind: 'DOCUMENT',
      documentId: document.id,
      documentType: document.type,
      documentVersion: document.version,
      verificationStatus: document.verificationStatus,
      ocrStatus: extraction?.status ?? OCR_STATUS.NOT_STARTED
    });
    if (extraction) evidence.push(...ocrEvidence(document, extraction, { schemeCode: application.schemeCode, declared }));
  }
  for (const d of deficiencies) {
    evidence.push({
      id: `def:${d.id}`,
      kind: 'DEFICIENCY',
      deficiencyId: d.id,
      status: d.status,
      target: d.target,
      reason: d.reason,
      ...(d.expectedAction && { expectedAction: d.expectedAction }),
      ...(d.sourceDocumentVersion && { sourceDocumentVersion: d.sourceDocumentVersion })
    });
  }
  if (audience === AI_AUDIENCE.OFFICER) {
    for (const note of reviewNotes) evidence.push({ id: `note:${note.id}`, kind: 'REVIEW_NOTE', text: note.text });
  }

  const openScope = deficiencies.filter((d) => d.status !== DEFICIENCY_STATUS.RESOLVED);
  const correcting = audience === AI_AUDIENCE.APPLICANT && application.status === APPLICATION_STATUS.NEEDS_CORRECTION;
  const allowedTargets = correcting
    ? {
      fields: [...new Set(openScope.map((d) => d.target?.field).filter(Boolean))],
      documentIds: [...new Set(openScope.map((d) => d.target?.documentId).filter(Boolean))]
    }
    : { fields, documentIds: documents.map((d) => d.id) };

  const present = new Set(documents.map((d) => d.type));
  return {
    applicationId: application.id,
    applicationRevision: application.revision,
    applicationStatus: application.status,
    schemeCode: application.schemeCode,
    schemeVersion: application.schemeVersion,
    cycleId: application.cycleId,
    configHash: scheme.config.configHash,
    demoLabel: scheme.config.demoLabel,
    checklist: scheme.config.documentRequirements.filter((r) => r.required)
      .map((r) => ({ documentType: r.type, status: present.has(r.type) ? 'PRESENT' : 'MISSING' })),
    allowedTargets,
    correctionScope: correcting
      ? openScope.map((d) => ({ deficiencyId: d.id, status: d.status, field: d.target?.field, documentId: d.target?.documentId }))
      : null,
    evidence,
    ruleChecks: ruleChecks(scheme.ruleSources, scheme.evaluation)
  };
}
