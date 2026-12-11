// Field definitions and pure form logic for the applicant screens. Paths match
// M2's rule field paths (schemes/RULE-SCHEMA.md §2). Which fields a scheme needs
// always comes from the API (`requirements.fields`), never from this file.

import { formatDateTime } from '../../lib/format.js';
import { DOCUMENT_LABELS } from '../../lib/labels.js';

export const FIELDS = Object.freeze({
  'profile.category': { label: 'Category', kind: 'select', options: [['ST', 'Scheduled Tribe (ST)'], ['PVTG', 'Particularly Vulnerable Tribal Group (PVTG)'], ['SC', 'Scheduled Caste (SC)'], ['OBC', 'Other Backward Class (OBC)'], ['GENERAL', 'General']] },
  'profile.dateOfBirth': { label: 'Date of birth', kind: 'date' },
  'profile.familyIncome': { label: 'Annual family income (INR)', kind: 'number', min: 0, step: 1 },
  'academics.qualificationLevel': { label: 'Highest qualification', kind: 'select', options: [['UG', 'Undergraduate'], ['PG', 'Postgraduate']] },
  'academics.qualifyingPercent': { label: 'Qualifying examination percentage', kind: 'number', min: 0, max: 100, step: 0.01, suffix: '%' },
  'academics.pgPercent': { label: 'Postgraduate percentage', kind: 'number', min: 0, max: 100, step: 0.01, suffix: '%' },
  'admission.programLevel': { label: 'Programme level', kind: 'select', options: [['UG', "Undergraduate / Bachelor's"], ['MASTERS', "Master's"], ['MPHIL', 'M.Phil.'], ['PHD', 'Ph.D.']] },
  'admission.mode': { label: 'Study mode', kind: 'select', options: [['FULL_TIME', 'Full-time'], ['PART_TIME', 'Part-time']] },
  'admission.institutionQsRank': { label: 'Institution QS rank (synthetic demo value)', kind: 'number', min: 1, step: 1, integer: true }
});

export const FIELD_ORDER = Object.freeze(Object.keys(FIELDS));
export const SECTION_LABELS = Object.freeze({ profile: 'Personal details', academics: 'Academic record', admission: 'Admission' });

export { DOCUMENT_LABELS };

export const STATUS_INFO = Object.freeze({
  DRAFT: { label: 'Draft', tone: 'gray', help: 'Only you can see this application. Save your details, upload documents, then submit.' },
  SUBMITTED: { label: 'Submitted', tone: 'blue', help: 'Your application is waiting for an officer to start the review.' },
  UNDER_REVIEW: { label: 'Under review', tone: 'blue', help: 'An officer is reviewing your application and documents.' },
  NEEDS_CORRECTION: { label: 'Correction needed', tone: 'amber', help: 'An officer asked you to correct the items below. Only those items can be changed.' },
  RESUBMITTED: { label: 'Resubmitted', tone: 'blue', help: 'Your corrections were sent. An officer will review them.' },
  APPROVED: { label: 'Scrutiny approved', tone: 'green', help: 'Review is complete. This is not a scholarship award; any ranking is a separate preview.' },
  REJECTED: { label: 'Rejected', tone: 'red', help: 'Review is complete and the application was not approved. The officer’s reason is shown on the application.' }
});

export const VERIFICATION_LABELS = Object.freeze({
  PENDING_REVIEW: 'Waiting for officer review', VERIFIED_BY_OFFICER: 'Verified by an officer', NEEDS_CORRECTION: 'Needs correction'
});

export const DEFICIENCY_LABELS = Object.freeze({ OPEN: 'Waiting for your response', RESPONDED: 'Response sent', RESOLVED: 'Resolved by officer' });

export const ACCEPTED_FILE_TYPES = Object.freeze(['image/jpeg', 'image/png', 'application/pdf']);
export const ACCEPT_ATTRIBUTE = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';
/** Initial cap agreed for the demo (MAX_UPLOAD_MB). The server checks size and real content again. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export const fieldLabel = (path) => FIELDS[path]?.label ?? path;
export const documentLabel = (type) => DOCUMENT_LABELS[type] ?? type;

/** Adapts a scheme's marksheet label when the applicant selected Undergraduate so the UI doesn't demand a postgraduate marksheet. */
export function effectiveDocumentLabel(requirement, application, edits = {}) {
  const level = edits?.['academics.qualificationLevel'] ?? getPath(application?.declaredData, 'academics.qualificationLevel');
  if (level === 'UG' && requirement?.type === 'MARKSHEET' && /postgraduate/i.test(requirement.label ?? '')) {
    return 'Undergraduate / qualifying marksheet';
  }
  return requirement?.label;
}

export function getPath(source, path) {
  return path.split('.').reduce((value, key) => (value != null && Object.hasOwn(value, key) ? value[key] : undefined), source);
}

/** Saved value as the string shown in an input ('' when empty). */
export function toInputValue(value) {
  return value === undefined || value === null ? '' : String(value);
}

/** True when one of the server's `requirements.notRequiredWhen` conditions holds for the saved data plus any unsaved edits. */
function conditionHolds(rule, application, edits) {
  const current = edits[rule.when.field] ?? toInputValue(getPath(application.declaredData, rule.when.field));
  return current === String(rule.when.equals);
}

/**
 * Required fields for the answers given so far. The server sends the scheme's full field list plus the conditions under which a
 * field is not needed (an undergraduate has no postgraduate percentage). Applying them here keeps the form in step with the
 * answer being typed; the server applies the same rule when the application is submitted.
 */
export function requiredFieldPaths(application, edits = {}) {
  const skipped = new Set((application.requirements?.notRequiredWhen ?? [])
    .filter((rule) => conditionHolds(rule, application, edits)).map((rule) => rule.field));
  return (application.requirements?.fields ?? []).filter((path) => !skipped.has(path));
}

/** Fields to show: those still required, those already saved and those named by a correction, in a stable order. */
export function visibleFields(application, edits = {}) {
  const wanted = new Set([
    ...requiredFieldPaths(application, edits),
    ...FIELD_ORDER.filter((path) => getPath(application.declaredData, path) !== undefined),
    ...application.deficiencies.map((item) => item.target?.field).filter(Boolean)
  ]);
  return FIELD_ORDER.filter((path) => wanted.has(path));
}

/** Fields left out because of an answer, for a short explanation next to them. */
export function fieldsHiddenByAnswers(application, edits = {}) {
  const shown = new Set(visibleFields(application, edits));
  return (application.requirements?.notRequiredWhen ?? [])
    .filter((rule) => conditionHolds(rule, application, edits) && !shown.has(rule.field))
    .map((rule) => rule.field);
}

/** Paths whose edited input differs from the saved value. */
export function dirtyPaths(edits, declaredData) {
  return Object.keys(edits).filter((path) => edits[path] !== toInputValue(getPath(declaredData, path)));
}

/**
 * Converts edited inputs to the PATCH body's declaredData. Numbers are sent as numbers
 * (M2 never coerces "78" to 78); an emptied input clears the saved value with null.
 * @returns {{ declaredData: object, errors: Record<string, string> }}
 */
export function buildDeclaredPatch(edits, declaredData) {
  const out = {};
  const errors = {};
  for (const path of dirtyPaths(edits, declaredData)) {
    const raw = edits[path].trim();
    const field = FIELDS[path];
    let value = raw === '' ? null : raw;
    if (value !== null && field?.kind === 'number') {
      value = Number(raw);
      if (!Number.isFinite(value)) errors[path] = 'Enter a number';
      else if (field.integer && !Number.isInteger(value)) errors[path] = 'Enter a whole number';
      else if (field.min !== undefined && value < field.min) errors[path] = `Must be at least ${field.min}`;
      else if (field.max !== undefined && value > field.max) errors[path] = `Must be at most ${field.max}`;
    }
    const [section, key] = path.split('.');
    out[section] ??= {};
    out[section][key] = value;
  }
  return { declaredData: out, errors };
}

/** Maps server `fields` (e.g. "declaredData.academics.pgPercent") to form field paths. */
export function fieldErrorsFromServer(fields) {
  const result = {};
  for (const [key, message] of Object.entries(fields ?? {})) {
    if (key.startsWith('declaredData.')) result[key.slice('declaredData.'.length)] = message;
  }
  return result;
}

/** Human-readable list of the server's submit/resubmit blockers. */
export function describeBlockers(fields, application) {
  return Object.entries(fields ?? {}).map(([key, message]) => {
    if (key.startsWith('declaredData.')) return { key, text: `${fieldLabel(key.slice(13))}: ${message}` };
    if (key.startsWith('documents.')) return { key, text: `${documentLabel(key.slice(10))}: ${message}` };
    if (key.startsWith('deficiencies.')) {
      const item = application?.deficiencies.find((candidate) => candidate.id === key.slice(13));
      return { key, text: `${item ? describeTarget(item.target, application) : 'Correction request'}: ${message}` };
    }
    return { key, text: message };
  });
}

/** Client-side checklist before submitting. The server repeats every check; this only helps the applicant. */
export function missingItems(application) {
  const fields = requiredFieldPaths(application)
    .filter((path) => toInputValue(getPath(application.declaredData, path)) === '')
    .map((path) => ({ key: `field:${path}`, text: fieldLabel(path), href: `#field-${path}` }));
  const documents = (application.requirements?.documents ?? [])
    .filter((item) => item.required && !item.documentId)
    .map((item) => ({ key: `document:${item.type}`, text: effectiveDocumentLabel(item, application), href: `#document-${item.type}` }));
  return [...fields, ...documents];
}

export function describeTarget(target, application) {
  const parts = [];
  if (target?.field) parts.push(fieldLabel(target.field));
  if (target?.documentId) {
    const doc = application?.documents.find((candidate) => candidate.id === target.documentId);
    parts.push(doc ? documentLabel(doc.type) : 'Document');
  }
  return parts.join(' and ') || 'Application';
}

const ACTIVE = new Set(['OPEN', 'RESPONDED']);

/** The active correction asking for a document, if any (needed as targetDeficiencyId). */
export function correctionForDocument(application, documentId) {
  if (!documentId) return null;
  return application.deficiencies.find((item) => ACTIVE.has(item.status) && item.target?.documentId === documentId) ?? null;
}

export function openDeficiencies(application) {
  return application.deficiencies.filter((item) => item.status === 'OPEN');
}

/** Client pre-check for uploads; the server still checks the real bytes and size. */
export function checkFile(file) {
  if (!file) return 'Choose a file first.';
  if (!ACCEPTED_FILE_TYPES.includes(file.type) && !/\.(jpe?g|png|pdf)$/i.test(file.name ?? '')) return 'Choose a JPG, PNG or PDF file.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) return 'This file is larger than 5 MB.';
  return null;
}

export { formatDateTime };
