// Plain-language text for scheme rules and eligibility results. Pure functions,
// no React. Requirement wording always comes from the rule's configured
// `source` text (API data); only labels, value formatting and status lines
// live here, so no scheme value (limits, categories, documents) is hard-coded.
//
// Wording rules: never say "eligible", "guaranteed", "selected" or give a
// likelihood. A result is a check against demo rules, not a decision.

export const FIELD_LABELS = Object.freeze({
  'profile.category': 'Category',
  'profile.dateOfBirth': 'Date of birth',
  'profile.familyIncome': 'Annual family income',
  'academics.qualificationLevel': 'Highest qualification',
  'academics.qualifyingPercent': 'Qualifying exam percentage',
  'academics.pgPercent': 'Postgraduate percentage',
  'admission.programLevel': 'Programme level',
  'admission.mode': 'Study mode',
  'admission.institutionQsRank': 'Institution QS rank (synthetic demo data)',
});

export const ENUM_LABELS = Object.freeze({
  ST: 'Scheduled Tribe (ST)',
  PVTG: 'PVTG',
  PG: 'Postgraduate',
  UG: 'Undergraduate',
  MPHIL: 'M.Phil.',
  PHD: 'Ph.D.',
  MASTERS: "Master's",
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
});

const CURRENCY_FIELDS = new Set(['profile.familyIncome']);
const PERCENT_FIELDS = new Set(['academics.qualifyingPercent', 'academics.pgPercent']);
const DATE_FIELDS = new Set(['profile.dateOfBirth']);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const plainNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** "2027-04-01" -> "1 Apr 2027" (no time-zone conversion). */
export function formatDate(iso) {
  const m = typeof iso === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return iso == null ? 'Not provided' : String(iso);
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function joinOr(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

export function fieldLabel(field, { ageAsOfDate } = {}) {
  if (field === 'derived.ageYears') return ageAsOfDate ? `Age on ${formatDate(ageAsOfDate)}` : 'Age';
  return FIELD_LABELS[field] ?? field;
}

export function formatValue(field, value) {
  if (value === null || value === undefined) return 'Not provided';
  if (value === '') return 'Blank';
  if (Array.isArray(value)) return joinOr(value.map((v) => formatValue(field, v)));
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (CURRENCY_FIELDS.has(field)) return inr.format(value);
    if (PERCENT_FIELDS.has(field)) return `${plainNumber.format(value)}%`;
    if (field === 'derived.ageYears') return `${value} years`;
    return plainNumber.format(value);
  }
  if (DATE_FIELDS.has(field)) return formatDate(value);
  return ENUM_LABELS[value] ?? String(value);
}

export function groupHeading(type) {
  return type === 'any' ? 'At least one of these options must be met' : 'All of these must be met';
}

/** Which wording to use for the values that were evaluated. */
function valueLabel({ inputSource, audience }) {
  if (inputSource === 'OFFICER_CONFIRMED') return 'Confirmed value';
  return audience === 'OFFICER' ? 'Declared value' : 'Your value';
}

/**
 * @param {object} check one entry of result.checks
 * @param {{ inputSource?: string, audience?: 'APPLICANT'|'OFFICER', ageAsOfDate?: string }} context
 * @returns {{ tone: 'met'|'not-met'|'not-checked', title: string, detail: string }}
 */
export function explainCheck(check, context = {}) {
  const label = fieldLabel(check.field, context);
  const yours = valueLabel(context);
  const shown = formatValue(check.field, check.actual);

  if (check.outcome === 'PASS') return { tone: 'met', title: 'Met', detail: `${yours}: ${shown}.` };

  if (check.outcome === 'FAIL') {
    if (check.reason === 'MISSING_INPUT') return { tone: 'not-met', title: 'Not met', detail: `${label} has not been provided.` };
    return { tone: 'not-met', title: 'Not met', detail: `${yours}: ${shown}.` };
  }

  if (check.reason === 'INVALID_TYPE') {
    return { tone: 'not-checked', title: 'Not checked', detail: `The value for ${label} could not be read; check its format.` };
  }
  if (check.field === 'derived.ageYears') {
    const when = context.ageAsOfDate ? formatDate(context.ageAsOfDate) : 'the cycle date';
    return {
      tone: 'not-checked',
      title: 'Not checked yet',
      detail: context.audience === 'OFFICER'
        ? `A valid date of birth is needed to calculate age on ${when}.`
        : `Add a valid date of birth so your age on ${when} can be calculated.`,
    };
  }
  return { tone: 'not-checked', title: 'Not checked yet', detail: `${label} has not been provided.` };
}

const plural = (n, one, many) => (n === 1 ? one : many);

/**
 * Headline and explanation for the overall outcome.
 * @param {object} result evaluation result (data of evaluate-eligibility)
 * @param {{ audience?: 'APPLICANT'|'OFFICER', counts: { notMet: number, notChecked: number } }} options
 */
export function summarizeResult(result, { audience = 'APPLICANT', counts }) {
  const officer = audience === 'OFFICER';
  const subject = result.inputSource === 'OFFICER_CONFIRMED'
    ? 'the confirmed values'
    : officer ? "the applicant's declared values" : 'the information you entered';

  if (result.outcome === 'PASS') {
    return {
      headline: 'All demo rules met',
      detail: officer
        ? `Based on ${subject}, every demo eligibility rule is met.`
        : `Based on ${subject}, every demo eligibility rule is met. This is not a scholarship decision: an officer verifies your documents before any approval.`,
    };
  }

  if (result.outcome === 'FAIL') {
    const n = counts.notMet;
    const requirement = `${n} ${plural(n, 'requirement', 'requirements')} ${plural(n, 'is', 'are')} not met`;
    return {
      headline: `${n} ${plural(n, 'requirement', 'requirements')} not met`,
      detail: officer
        ? `Based on ${subject}, ${requirement}. Scrutiny approval requires every rule to pass on confirmed values.`
        : `Based on ${subject}, ${requirement}. You can still submit, but an officer can only approve an application that meets every rule on verified information.`,
    };
  }

  const m = counts.notChecked;
  const could = `${m} ${plural(m, 'requirement', 'requirements')} could not be checked because information is missing or unreadable`;
  return {
    headline: 'Some requirements could not be checked',
    detail: officer ? `Based on ${subject}, ${could}.` : `${could[0].toUpperCase()}${could.slice(1)}. Complete the highlighted items.`,
  };
}
