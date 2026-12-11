import { describe, expect, it } from 'vitest';
import { SECTIONS, dmyToIso, displayRows, isoToDmy, errorsFor, formValues, isOptionalField, payloadFor, requiredMissing, sectionStatus } from './profileModel.js';

const section = (key) => SECTIONS.find((item) => item.key === key);

describe('profile sections', () => {
  it('lists contact, personal, community, address, education and bank in that order', () => {
    expect(SECTIONS.map((item) => item.key)).toEqual(['contact', 'personal', 'community', 'address', 'education', 'bank']);
  });
  it('only bank is optional, and every field explains itself', () => {
    expect(SECTIONS.filter((item) => !item.required).map((item) => item.key)).toEqual(['bank']);
    for (const item of SECTIONS) {
      expect(item.why, item.key).toBeTruthy();
      for (const field of item.fields) expect(field.help, `${item.key}.${field.name}`).toBeTruthy();
    }
  });
});

describe('formValues and payloadFor', () => {
  it('turns stored data into strings for the inputs', () => {
    expect(formValues(section('community'), { category: 'ST', tribe: 'Gond', familyIncome: 120000 })).toEqual({ category: 'ST', tribe: 'Gond', familyIncome: '120000' });
    expect(formValues(section('address'), undefined).pin).toBe('');
  });
  it('sends numbers as numbers and trims text', () => {
    expect(payloadFor(section('education'), { qualification: 'PG', institution: '  Synthetic University ', percentage: '78.5' }))
      .toEqual({ education: { qualification: 'PG', institution: 'Synthetic University', percentage: 78.5 } });
  });
  it('contact is saved as top-level name and phone', () => {
    expect(payloadFor(section('contact'), { name: ' Asha ', phone: '98765 43210' })).toEqual({ name: 'Asha', phone: '98765 43210' });
    expect(payloadFor(section('address'), { state: 'Odisha', district: 'K', village: 'V', pin: '764001', line: 'L' })).toEqual({
      address: { state: 'Odisha', district: 'K', village: 'V', pin: '764001', line: 'L' }
    });
  });
});

describe('validation before sending', () => {
  it('names the empty required fields', () => {
    expect(requiredMissing(section('address'), { state: 'Odisha', district: '', village: ' ', pin: '', line: 'x' })).toEqual({
      district: 'This is required', village: 'This is required', pin: 'This is required'
    });
  });
  it('asks for a tribe only for ST and PVTG', () => {
    const community = section('community');
    expect(isOptionalField(community.fields.find((f) => f.name === 'tribe'), { category: 'GENERAL' })).toBe(true);
    expect(requiredMissing(community, { category: 'ST', tribe: '', familyIncome: '1' }).tribe).toBeTruthy();
    expect(requiredMissing(community, { category: 'OBC', tribe: '', familyIncome: '1' })).toEqual({});
  });
  it('maps server field errors such as address.pin onto the section', () => {
    expect(errorsFor(section('address'), { 'address.pin': 'A PIN code has 6 digits', 'bank.ifsc': 'x' })).toEqual({ pin: 'A PIN code has 6 digits' });
    expect(errorsFor(section('contact'), { phone: 'Enter a phone number with 10 to 15 digits' })).toEqual({ phone: 'Enter a phone number with 10 to 15 digits' });
  });
});

describe('sectionStatus', () => {
  const completeness = { sections: [{ key: 'contact', required: true, complete: true }, { key: 'address', required: true, complete: false }, { key: 'bank', required: false, complete: false }] };
  it('is Done, To do or Optional', () => {
    expect(sectionStatus('contact', completeness)).toEqual({ label: 'Done', tone: 'success' });
    expect(sectionStatus('address', completeness)).toEqual({ label: 'To do', tone: 'warning' });
    expect(sectionStatus('bank', completeness)).toEqual({ label: 'Optional for now', tone: 'neutral' });
  });
});

describe('displayRows', () => {
  it('shows values in words, with the labels the applicant saw', () => {
    expect(displayRows(section('community'), { category: 'ST', tribe: 'Gond', familyIncome: 120000 })).toEqual([
      { label: 'Category', value: 'Scheduled Tribe (ST)' },
      { label: 'Tribe or community name', value: 'Gond' },
      { label: 'Annual family income (INR)', value: '₹1,20,000' }
    ]);
    expect(displayRows(section('personal'), { dateOfBirth: '1998-01-20', gender: 'FEMALE', guardianName: 'G' }).map((row) => row.value)).toEqual(['20 January 1998', 'Female', 'G']);
    expect(displayRows(section('education'), { qualification: 'PG', institution: 'U', percentage: 78.5 }).at(-1).value).toBe('78.5%');
  });
  it('leaves out what was not filled in', () => {
    expect(displayRows(section('address'), { state: 'Odisha', pin: '' })).toEqual([{ label: 'State', value: 'Odisha' }]);
    expect(displayRows(section('bank'), undefined)).toEqual([]);
  });
});

describe('date of birth as one box', () => {
  it('shows a stored date as DD/MM/YYYY and sends it back as YYYY-MM-DD', () => {
    expect(isoToDmy('1998-01-20')).toBe('20/01/1998');
    expect(isoToDmy('')).toBe('');
    expect(formValues(section('personal'), { dateOfBirth: '1998-01-20' }).dateOfBirth).toBe('20/01/1998');
    const values = { dateOfBirth: '20/01/1998', gender: 'FEMALE', guardianName: ' G ' };
    expect(payloadFor(section('personal'), values)).toEqual({ personal: { dateOfBirth: '1998-01-20', gender: 'FEMALE', guardianName: 'G' } });
  });
  it('accepts day, month and year separated by / - . or spaces, and a pasted ISO date', () => {
    for (const text of ['20/01/1998', '20-01-1998', '20.1.1998', ' 20 01 1998 ', '1998-01-20']) expect(dmyToIso(text), text).toBe('1998-01-20');
  });
  it('rejects things that are not a real date', () => {
    for (const text of ['', 'abc', '31/02/1998', '20/13/1998', '20/01/98', '1/1']) expect(dmyToIso(text), text).toBeNull();
  });
  it('tells the applicant the format when the date cannot be read, before anything is sent', () => {
    const errors = requiredMissing(section('personal'), { dateOfBirth: '31/02/1998', gender: 'FEMALE', guardianName: 'G' });
    expect(errors.dateOfBirth).toMatch(/DD\/MM\/YYYY/);
    expect(requiredMissing(section('personal'), { dateOfBirth: '20/01/1998', gender: 'FEMALE', guardianName: 'G' })).toEqual({});
  });
});
