// What My profile asks for, in plain words. The server validates every value (profile.js in the API);
// this file only describes the form, turns values to and from strings, and checks for empty required fields.
// Sign-up collects name, email and phone. Everything else is filled in here, once.

import { FIELDS } from '../applications/fields.js';

const text = { kind: 'text' };
const CATEGORY_OPTIONS = FIELDS['profile.category'].options;

export const SECTIONS = Object.freeze([
  {
    key: 'contact', title: 'Contact', required: true, saved: 'account',
    why: 'Officers use this if they need to reach you about an application.',
    fields: [
      { ...text, name: 'name', label: 'Full name', autoComplete: 'name', maxLength: 120, help: 'Your name as it is written on your certificates and marksheets.' },
      { name: 'phone', label: 'Phone number', kind: 'tel', autoComplete: 'tel', inputMode: 'tel', maxLength: 20, hint: '10 to 15 digits. You can add +91.', help: 'A number where you can be reached. Officers may call it if something in your application needs clearing up.' }
    ]
  },
  {
    key: 'personal', title: 'Personal details', required: true,
    why: 'Used to check the age rule of a scheme.',
    fields: [
      { name: 'dateOfBirth', label: 'Date of birth', kind: 'date', autoComplete: 'bday', inputMode: 'numeric', maxLength: 10, hint: 'Day / month / year, for example 20/01/1998.', help: 'Exactly as on your date of birth proof (birth certificate or Class 10 certificate).' },
      { name: 'gender', label: 'Gender', kind: 'select', options: [['FEMALE', 'Female'], ['MALE', 'Male'], ['OTHER', 'Other'], ['PREFER_NOT_TO_SAY', 'Prefer not to say']], help: 'Some schemes report on gender. Choose "Prefer not to say" if you would rather not answer.' },
      { ...text, name: 'guardianName', label: "Father's or guardian's name", autoComplete: 'off', maxLength: 120, help: 'The name of your father or the person who is your legal guardian, as on your documents.' }
    ]
  },
  {
    key: 'community', title: 'Community and family income', required: true,
    why: 'Scheme eligibility depends on your category and your family income.',
    fields: [
      { name: 'category', label: 'Category', kind: 'select', options: CATEGORY_OPTIONS, help: 'The category on your caste or tribe certificate. Officers check it against that certificate.' },
      { ...text, name: 'tribe', label: 'Tribe or community name', maxLength: 120, optionalWhen: (values) => !['ST', 'PVTG'].includes(values.category), help: 'Needed if your category is ST or PVTG. Write it as on your certificate, for example "Gond" or "Santhal".' },
      { name: 'familyIncome', label: 'Annual family income (INR)', kind: 'number', min: 0, step: 1, inputMode: 'numeric', help: 'Total yearly income of your family from all sources, in rupees. It should match your income certificate.' }
    ]
  },
  {
    key: 'address', title: 'Address', required: true,
    why: 'Officers use this to confirm where you live.',
    fields: [
      { ...text, name: 'state', label: 'State', autoComplete: 'address-level1', maxLength: 100, help: 'The state where you live now.' },
      { ...text, name: 'district', label: 'District', autoComplete: 'address-level2', maxLength: 100, help: 'The district where you live now.' },
      { ...text, name: 'village', label: 'Village or town', autoComplete: 'address-level3', maxLength: 100, help: 'Your village, town or city.' },
      { ...text, name: 'pin', label: 'PIN code', autoComplete: 'postal-code', inputMode: 'numeric', maxLength: 6, hint: '6 digits.', help: 'The 6-digit postal PIN code of your address.' },
      { ...text, name: 'line', label: 'Full address', autoComplete: 'street-address', maxLength: 250, wide: true, help: 'House or ward number, street, landmark. Write enough for a letter to reach you.' }
    ]
  },
  {
    key: 'education', title: 'Education', required: true,
    why: 'Used to check the qualification rule of a scheme.',
    fields: [
      { name: 'qualification', label: 'Highest qualification', kind: 'select', options: FIELDS['academics.qualificationLevel'].options, help: 'The highest degree you have completed: Undergraduate (bachelor\'s) or Postgraduate (master\'s).' },
      { ...text, name: 'institution', label: 'Institution', maxLength: 160, help: 'The name of the college or university where you completed that qualification.' },
      { name: 'percentage', label: 'Percentage', kind: 'number', min: 0, max: 100, step: 0.01, inputMode: 'decimal', suffix: '%', help: 'Your overall percentage in that qualification. If you have a CGPA, use the percentage printed on your marksheet.' }
    ]
  },
  {
    key: 'bank', title: 'Bank details', required: false,
    why: 'Needed only when an application is approved, so the scholarship can be paid. Officers see these details only on approved applications.',
    fields: [
      { ...text, name: 'accountHolder', label: 'Account holder name', maxLength: 120, help: 'The name on the bank account. It should be your own account.' },
      { ...text, name: 'accountNumber', label: 'Account number', inputMode: 'numeric', autoComplete: 'off', maxLength: 18, hint: '9 to 18 digits.', help: 'The account number from your passbook or cheque book. Do not enter a card number.' },
      { ...text, name: 'ifsc', label: 'IFSC code', autoComplete: 'off', maxLength: 11, hint: 'Like SBIN0001234.', help: 'The 11-character code of your bank branch, printed on your passbook or cheque book.' }
    ]
  }
]);

export const isOptionalField = (field, values) => Boolean(field.optionalWhen?.(values));

const toInput = (value) => (value === undefined || value === null ? '' : String(value));

/** "1998-01-20" to "20/01/1998". Anything else comes back unchanged so nothing typed is lost. */
export function isoToDmy(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value ?? '');
}

/** "20/01/1998" (or 20-01-1998, 20.1.1998, 20 01 1998, 1998-01-20) to "1998-01-20"; null if it is not a real date. */
export function dmyToIso(text) {
  const raw = String(text ?? '').trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  const dmy = /^(\d{1,2})[\s/.-]+(\d{1,2})[\s/.-]+(\d{4})$/.exec(raw);
  const [day, month, year] = iso ? [iso[3], iso[2], iso[1]] : dmy ? [dmy[1], dmy[2], dmy[3]] : [];
  if (!year) return null;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const real = date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
  return real ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
}

/** Strings for the inputs: from the stored section, or from the account for contact. */
export function formValues(section, stored) {
  return Object.fromEntries(section.fields.map((field) => [field.name, field.kind === 'date' ? isoToDmy(toInput(stored?.[field.name])) : toInput(stored?.[field.name])]));
}

/** The body for PATCH /profile. Contact is top-level; every other section is sent whole. */
export function payloadFor(section, values) {
  const clean = Object.fromEntries(section.fields.map((field) => {
    const raw = String(values[field.name] ?? '').trim();
    if (field.kind === 'date') return [field.name, dmyToIso(raw) ?? raw];
    return [field.name, field.kind === 'number' ? (raw === '' ? '' : Number(raw)) : raw];
  }));
  return section.saved === 'account' ? clean : { [section.key]: clean };
}

/** Empty required fields, found before anything is sent. Format problems come back from the server. */
export function requiredMissing(section, values) {
  const errors = {};
  for (const field of section.fields) {
    if (isOptionalField(field, values)) continue;
    const filled = String(values[field.name] ?? '').trim();
    if (filled === '') errors[field.name] = 'This is required';
    else if (field.kind === 'date' && dmyToIso(filled) === null) errors[field.name] = 'Write the date as DD/MM/YYYY, for example 20/01/1998';
  }
  return errors;
}

/** Server field errors ("address.pin") that belong to this section, keyed by field name. */
export function errorsFor(section, fields) {
  const errors = {};
  for (const field of section.fields) {
    const message = fields?.[section.saved === 'account' ? field.name : `${section.key}.${field.name}`];
    if (message) errors[field.name] = message;
  }
  return errors;
}

export function sectionStatus(key, completeness) {
  const entry = completeness?.sections?.find((item) => item.key === key);
  if (entry?.complete) return { label: 'Done', tone: 'success' };
  return entry?.required === false ? { label: 'Optional for now', tone: 'neutral' } : { label: 'To do', tone: 'warning' };
}

const rupees = (value) => `₹${Number(value).toLocaleString('en-IN')}`;

/** Read-only rows for one section: labels the applicant saw, values in words. Empty values are left out. */
export function displayRows(section, data) {
  return section.fields.flatMap((field) => {
    const raw = data?.[field.name];
    if (raw === undefined || raw === null || raw === '') return [];
    let value = String(raw);
    if (field.kind === 'select') value = field.options.find(([key]) => key === raw)?.[1] ?? value;
    else if (field.name === 'familyIncome') value = rupees(raw);
    else if (field.name === 'percentage') value = `${raw}%`;
    else if (field.kind === 'date') value = new Date(`${raw}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    return [{ label: field.label, value }];
  });
}
