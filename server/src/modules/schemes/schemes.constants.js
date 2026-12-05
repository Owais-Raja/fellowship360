// Module-local constants for M2 (schemes, rules). Proposed for promotion to
// the lead-owned shared constants once the scaffold exists; until then other
// modules should import from here rather than redefine these values.

export const DEMO_POLICY_LABEL = 'Demo configuration — official notification prevails.';

export const ELIGIBILITY_OUTCOMES = Object.freeze({
  PASS: 'PASS',
  FAIL: 'FAIL',
  UNKNOWN: 'UNKNOWN',
});

// Why a check is UNKNOWN (or why an `exists` check FAILed); null otherwise.
export const CHECK_REASONS = Object.freeze({
  MISSING_INPUT: 'MISSING_INPUT',
  INVALID_TYPE: 'INVALID_TYPE',
});

// Which values were evaluated. The HTTP endpoint only ever evaluates
// DECLARED inputs; OFFICER_CONFIRMED is passed by M5's scrutiny service.
export const EVALUATION_INPUT_SOURCES = Object.freeze({
  DECLARED: 'DECLARED',
  OFFICER_CONFIRMED: 'OFFICER_CONFIRMED',
});

// Top-level sections a client may send as evaluation inputs.
export const INPUT_SECTIONS = Object.freeze(['profile', 'academics', 'admission']);

export const RULE_OPERATORS = Object.freeze(['equals', 'gte', 'lte', 'in', 'exists']);

export const RULE_GROUP_KEYS = Object.freeze(['all', 'any']);

export const SCHEME_STATUSES = Object.freeze({
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  RETIRED: 'RETIRED',
});

export const CYCLE_STATUSES = Object.freeze({
  UPCOMING: 'UPCOMING',
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
});

// Proposed shared document-type enum (lead owns the central copy).
export const DOCUMENT_TYPES = Object.freeze([
  'PHOTO',
  'DOB_PROOF',
  'CATEGORY_CERTIFICATE',
  'MARKSHEET',
  'INCOME_CERTIFICATE',
  'ADMISSION_LETTER',
]);

export const MERIT_SORT_DIRECTIONS = Object.freeze(['ASC', 'DESC']);
export const MERIT_TIE_METHODS = Object.freeze(['COMPETITION']);
export const MERIT_INPUT_SOURCES = Object.freeze(['OFFICER_CONFIRMED']);

// Field paths a rule or merit strategy may reference. Proposed contract with
// M3 (application DTO). `derived.*` values are computed server-side by M2
// (e.g. age at the cycle's ageAsOfDate) and are never accepted from clients.
export const RULE_FIELD_PATHS = Object.freeze([
  'profile.category',
  'profile.dateOfBirth',
  'profile.familyIncome',
  'academics.qualificationLevel',
  'academics.qualifyingPercent',
  'academics.pgPercent',
  'admission.programLevel',
  'admission.mode',
  'admission.institutionQsRank',
  'derived.ageYears',
]);

export const MAX_RULE_DEPTH = 5;
