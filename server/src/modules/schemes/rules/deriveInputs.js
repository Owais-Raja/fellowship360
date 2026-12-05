// Server-side derived inputs. Values are computed from declared/confirmed
// inputs and the cycle configuration, never from the runtime clock.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses a strict calendar date "YYYY-MM-DD"; returns null if invalid (e.g. 2023-02-30). */
export function parseIsoDate(value) {
  if (typeof value !== 'string') return null;
  const m = ISO_DATE.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return { y, mo, d };
}

/**
 * Completed years of age on `asOfDate`. A birthday on asOfDate counts.
 * Returns null for missing/invalid dates or a birth date after asOfDate.
 */
export function ageInYears(dateOfBirth, asOfDate) {
  const dob = parseIsoDate(dateOfBirth);
  const asOf = parseIsoDate(asOfDate);
  if (!dob || !asOf) return null;
  let age = asOf.y - dob.y;
  if (asOf.mo < dob.mo || (asOf.mo === dob.mo && asOf.d < dob.d)) age -= 1;
  return age < 0 ? null : age;
}

/**
 * @returns {{ ageYears: number | null }}
 */
export function deriveInputs(inputs, cycle) {
  const dateOfBirth = inputs?.profile && Object.hasOwn(inputs.profile, 'dateOfBirth') ? inputs.profile.dateOfBirth : undefined;
  return { ageYears: ageInYears(dateOfBirth, cycle.ageAsOfDate) };
}
