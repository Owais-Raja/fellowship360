import { describe, expect, it } from 'vitest';
import { completeness, normalizePhone, profilePatchSchema, profileSnapshot, profileView } from './profile.js';

const FULL = {
  personal: { dateOfBirth: '1998-01-20', gender: 'FEMALE', guardianName: 'Synthetic Guardian' },
  community: { category: 'ST', tribe: 'Synthetic Tribe', familyIncome: 120000 },
  address: { state: 'Odisha', district: 'Koraput', village: 'Synthetic Village', pin: '764001', line: 'Ward 3, Synthetic Village' },
  education: { qualification: 'PG', institution: 'Synthetic University', percentage: 78.5 },
  bank: { accountHolder: 'Synthetic Applicant', accountNumber: '123456789012', ifsc: 'SBIN0001234' }
};
const user = (extra = {}) => ({ _id: 'u1', name: 'Synthetic Applicant', email: 'a@example.test', phone: '+919876543210', profile: {}, ...extra });

describe('normalizePhone', () => {
  it('strips spaces, dashes and brackets and keeps a leading +', () => {
    expect(normalizePhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalizePhone('(98765) 43210')).toBe('9876543210');
  });
  it('rejects anything that is not 10 to 15 digits', () => {
    for (const bad of ['', 'abc', '12345', '1'.repeat(16), '98765x3210']) expect(normalizePhone(bad)).toBeNull();
  });
});

describe('profilePatchSchema', () => {
  it('accepts a whole section and normalises phone and IFSC', () => {
    const parsed = profilePatchSchema.parse({ phone: '98765 43210', bank: { ...FULL.bank, ifsc: 'sbin0001234' } });
    expect(parsed.phone).toBe('9876543210');
    expect(parsed.bank.ifsc).toBe('SBIN0001234');
  });
  it('requires every field of a section it is given', () => {
    expect(profilePatchSchema.safeParse({ address: { state: 'Odisha' } }).success).toBe(false);
  });
  it('requires a tribe for ST and PVTG only', () => {
    expect(profilePatchSchema.safeParse({ community: { category: 'ST', familyIncome: 1 } }).success).toBe(false);
    expect(profilePatchSchema.safeParse({ community: { category: 'GENERAL', familyIncome: 1 } }).success).toBe(true);
  });
  it('rejects future birth dates, impossible dates, bad PIN, bad IFSC and out-of-range percentages', () => {
    const bad = [
      { personal: { ...FULL.personal, dateOfBirth: '2999-01-01' } },
      { personal: { ...FULL.personal, dateOfBirth: '1998-02-31' } },
      { address: { ...FULL.address, pin: '12345' } },
      { bank: { ...FULL.bank, ifsc: 'BAD' } },
      { bank: { ...FULL.bank, accountNumber: '12ab' } },
      { education: { ...FULL.education, percentage: 101 } },
      { community: { ...FULL.community, familyIncome: -1 } }
    ];
    for (const body of bad) expect(profilePatchSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
  });
  it('rejects unknown keys and an empty body', () => {
    expect(profilePatchSchema.safeParse({ role: 'ADMIN' }).success).toBe(false);
    expect(profilePatchSchema.safeParse({ personal: { ...FULL.personal, extra: 1 } }).success).toBe(false);
    expect(profilePatchSchema.safeParse({}).success).toBe(false);
  });
});

describe('completeness', () => {
  it('is empty for a new account that only has name, email and phone', () => {
    const result = completeness(user());
    expect(result.complete).toBe(false);
    expect(result.requiredDone).toBe(1); // contact
    expect(result.requiredTotal).toBe(5);
  });
  it('is complete without bank details', () => {
    const required = Object.fromEntries(Object.entries(FULL).filter(([key]) => key !== 'bank'));
    const result = completeness(user({ profile: required }));
    expect(result.complete).toBe(true);
    expect(result.sections.find((section) => section.key === 'bank')).toMatchObject({ required: false, complete: false });
  });
  it('needs a phone number for the contact section', () => {
    expect(completeness(user({ phone: undefined, profile: FULL })).complete).toBe(false);
  });
  it('treats a section with a missing field as incomplete', () => {
    const profile = { ...FULL, address: { ...FULL.address, pin: '' } };
    expect(completeness(user({ profile })).sections.find((section) => section.key === 'address').complete).toBe(false);
  });
});

describe('views', () => {
  it('profileView returns contact, sections and completeness', () => {
    const view = profileView(user({ profile: FULL }));
    expect(view.contact).toEqual({ name: 'Synthetic Applicant', email: 'a@example.test', phone: '+919876543210' });
    expect(view.bank.ifsc).toBe('SBIN0001234');
    expect(view.completeness.complete).toBe(true);
  });
  it('the snapshot for officers carries contact and the four required sections but never bank', () => {
    const snapshot = profileSnapshot(user({ profile: FULL }), new Date('2026-12-06T10:00:00.000Z'));
    expect(snapshot.bank).toBeUndefined();
    expect(snapshot.contact.phone).toBe('+919876543210');
    expect(snapshot.address.pin).toBe('764001');
    expect(snapshot.capturedAt).toEqual(new Date('2026-12-06T10:00:00.000Z'));
    expect(JSON.stringify(snapshot)).not.toContain('123456789012');
  });
});
