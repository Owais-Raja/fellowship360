// Display-only wording shared by AiAnalysisPanel and EvidencePanel.
// These helpers turn codes into readable words. They never change a value or
// make a decision; an unknown code is shown as-is rather than guessed.

const DOCUMENT_TYPE_LABELS = Object.freeze({
  PHOTO: 'Photograph',
  DOB_PROOF: 'Date of birth evidence',
  CATEGORY_CERTIFICATE: 'Category certificate',
  MARKSHEET: 'Marksheet',
  INCOME_CERTIFICATE: 'Income certificate',
  ADMISSION_LETTER: 'Admission letter'
});

// Field paths used by the scheme configurations and AI snapshots.
const FIELD_LABELS = Object.freeze({
  'profile.category': 'Category',
  'profile.familyIncome': 'Family income',
  'profile.dateOfBirth': 'Date of birth',
  'academics.qualificationLevel': 'Qualification level',
  'academics.pgPercent': 'Postgraduate percentage',
  'academics.qualifyingPercent': 'Qualifying percentage',
  'admission.programLevel': 'Programme level',
  'admission.mode': 'Study mode',
  'admission.institutionQsRank': 'Institution QS rank (synthetic)',
  'derived.ageYears': 'Age on the cycle date',
  percentage: 'Percentage'
});

export function documentTypeLabel(type) {
  return DOCUMENT_TYPE_LABELS[type] ?? String(type ?? 'Document');
}

export function fieldLabel(field) {
  if (!field) return '';
  return FIELD_LABELS[field] ?? DOCUMENT_TYPE_LABELS[field] ?? field;
}

/** "2 Dec 2026, 3:30 pm IST". A fixed time zone keeps the officer and the tests consistent. */
export function formatDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const text = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata'
  }).format(date);
  return `${text} IST`;
}

/** Shows a value exactly as received; missing values are named, never invented. */
export function formatValue(value) {
  if (value === null || value === undefined || value === '') return 'Not found';
  if (typeof value === 'number') return value.toLocaleString('en-IN');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** Readable name of what a finding or draft points at: "Qualifying percentage · document doc-1". */
export function targetLabel(target) {
  if (!target) return '';
  const parts = [];
  if (target.field) parts.push(fieldLabel(target.field));
  if (target.documentId) parts.push(`document ${target.documentId}`);
  return parts.join(' · ');
}

const EVIDENCE_KIND_LABELS = Object.freeze({
  APPLICATION_FIELD: 'Declared in application',
  OCR_FIELD: 'Read from document (OCR)',
  OCR_STATUS: 'OCR status',
  CHECKLIST: 'Document checklist',
  DOCUMENT: 'Uploaded document',
  DEFICIENCY: 'Correction request',
  REVIEW_NOTE: 'Officer note (internal)'
});

export function evidenceKindLabel(kind) {
  return EVIDENCE_KIND_LABELS[kind] ?? kind;
}

/** "Document doc-1 v1 · extraction v1", or '' when the evidence is not tied to a document. */
export function evidenceSourceLabel(item) {
  if (!item?.documentId) return '';
  const parts = [`Document ${item.documentId}`];
  if (item.documentVersion !== undefined) parts[0] += ` v${item.documentVersion}`;
  if (item.extractionVersion !== undefined) parts.push(`extraction v${item.extractionVersion}`);
  return parts.join(' · ');
}

/** The value an evidence item carries: OCR_STATUS / CHECKLIST items carry `status`, others `value`. */
export function evidenceValue(item) {
  if (item.kind === 'OCR_STATUS' || item.kind === 'CHECKLIST') return item.status ?? item.value;
  // Kinds the real server sends that carry no `value` (server/src/modules/ai/snapshots/buildSnapshot.js).
  if (item.kind === 'DOCUMENT') return [item.documentType, item.verificationStatus].filter(Boolean).join(': ');
  if (item.kind === 'DEFICIENCY') return item.reason;
  if (item.kind === 'REVIEW_NOTE') return item.text;
  return item.value;
}
