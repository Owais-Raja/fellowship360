// Applicant profile: the details an applicant keeps once and reuses for every application.
//
// - Sign-up collects only name, email, phone. Everything else is filled in on My profile.
// - A section is saved as a whole (all of its fields valid) so a half-filled section never exists.
// - Bank details are optional until approval and are never copied into a submission snapshot.
// - Officers see a snapshot taken when the application was submitted (see profileSnapshot).
// - No Aadhaar number or other national ID is stored.

import { z } from 'zod';

export const CATEGORIES = ['ST', 'PVTG', 'SC', 'OBC', 'GENERAL'];
export const GENDERS = ['FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY'];
export const QUALIFICATIONS = ['UG', 'PG'];

/** Sections an applicant fills in, in display order. `contact` (name, phone) lives on the account itself. */
export const PROFILE_SECTIONS = ['personal', 'community', 'address', 'education', 'bank'];
const REQUIRED_PROFILE_SECTIONS = ['personal', 'community', 'address', 'education'];
const TRIBE_CATEGORIES = new Set(['ST', 'PVTG']);

/** Digits only (plus an optional leading +), 10 to 15 of them. Returns the cleaned number or null. */
export function normalizePhone(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\s\-()]/g, '');
  return /^\+?\d{10,15}$/.test(cleaned) ? cleaned : null;
}

export const phoneSchema = z.string().trim().transform((value, ctx) => {
  const phone = normalizePhone(value);
  if (!phone) ctx.addIssue({ code: 'custom', message: 'Enter a phone number with 10 to 15 digits' });
  return phone ?? z.NEVER;
});

const text = (max) => z.string().trim().min(1, 'This is required').max(max);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD').refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Enter a real date').refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  const now = new Date();
  const years = (now - date) / (365.25 * 24 * 3600 * 1000);
  return years >= 10 && years <= 100;
}, 'Check the date of birth');

const sectionSchemas = {
  personal: z.object({
    dateOfBirth: isoDate,
    gender: z.enum(GENDERS),
    guardianName: text(120)
  }).strict(),
  community: z.object({
    category: z.enum(CATEGORIES),
    tribe: z.string().trim().max(120).optional().default(''),
    familyIncome: z.number().finite().min(0).max(1_000_000_000)
  }).strict().refine((value) => !TRIBE_CATEGORIES.has(value.category) || value.tribe !== '', {
    path: ['tribe'], message: 'Enter your tribe or community name'
  }),
  address: z.object({
    state: text(100),
    district: text(100),
    village: text(100),
    pin: z.string().trim().regex(/^\d{6}$/, 'A PIN code has 6 digits'),
    line: text(250)
  }).strict(),
  education: z.object({
    qualification: z.enum(QUALIFICATIONS),
    institution: text(160),
    percentage: z.number().finite().min(0).max(100)
  }).strict(),
  bank: z.object({
    accountHolder: text(120),
    accountNumber: z.string().trim().regex(/^\d{9,18}$/, 'An account number has 9 to 18 digits'),
    ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'An IFSC code looks like SBIN0001234')
  }).strict()
};

export const profilePatchSchema = z.object({
  name: text(120).optional(),
  phone: phoneSchema.optional(),
  ...Object.fromEntries(PROFILE_SECTIONS.map((key) => [key, sectionSchemas[key].optional()]))
}).strict().refine((value) => Object.keys(value).length > 0, { message: 'Nothing to save' });

const filled = (value) => value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '');

function sectionComplete(key, section) {
  const schema = sectionSchemas[key];
  return Boolean(section) && schema.safeParse(section).success;
}

/** Which sections are done, and whether the account may apply. Bank is listed but never required. */
export function completeness(user) {
  const profile = user?.profile ?? {};
  const contactDone = filled(user?.name) && normalizePhone(user?.phone ?? '') !== null;
  const sections = [
    { key: 'contact', required: true, complete: contactDone },
    ...PROFILE_SECTIONS.map((key) => ({ key, required: REQUIRED_PROFILE_SECTIONS.includes(key), complete: sectionComplete(key, profile[key]) }))
  ];
  const required = sections.filter((section) => section.required);
  const requiredDone = required.filter((section) => section.complete).length;
  return { sections, requiredDone, requiredTotal: required.length, complete: requiredDone === required.length };
}

const pick = (source = {}) => structuredClone(source);

/** What the applicant sees and edits. */
export function profileView(user) {
  const profile = user?.profile ?? {};
  return {
    contact: { name: user?.name ?? '', email: user?.email ?? '', phone: user?.phone ?? '' },
    ...Object.fromEntries(PROFILE_SECTIONS.map((key) => [key, pick(profile[key])])),
    completeness: completeness(user)
  };
}

/** What an officer sees, frozen when the application is submitted. Never includes bank details. */
export function profileSnapshot(user, capturedAt = new Date()) {
  const profile = user?.profile ?? {};
  return {
    capturedAt,
    contact: { name: user?.name ?? '', email: user?.email ?? '', phone: user?.phone ?? '' },
    ...Object.fromEntries(REQUIRED_PROFILE_SECTIONS.map((key) => [key, pick(profile[key])]))
  };
}

/** Bank details for an approved case only (payment). Null when not filled in. */
export function bankOf(user) {
  const bank = user?.profile?.bank;
  return sectionComplete('bank', bank) ? pick(bank) : null;
}

/** Values the application form starts with. Applicants still check them on the Your details step. */
export function declaredDefaults(user) {
  const profile = user?.profile ?? {};
  const defaults = { profile: {}, academics: {}, admission: {} };
  if (filled(profile.community?.category)) defaults.profile.category = profile.community.category;
  if (filled(profile.personal?.dateOfBirth)) defaults.profile.dateOfBirth = profile.personal.dateOfBirth;
  if (typeof profile.community?.familyIncome === 'number') defaults.profile.familyIncome = profile.community.familyIncome;
  if (QUALIFICATIONS.includes(profile.education?.qualification)) defaults.academics.qualificationLevel = profile.education.qualification;
  return defaults;
}
