import { describe, expect, it } from 'vitest';
import {
  explainCheck, fieldLabel, formatDate, formatValue, groupHeading, joinOr, summarizeResult,
} from '../explanations.js';
import fixtures from '../mocks/schemeFixtures.json';

const BANNED = /\beligible\b|guarantee|selected|likel(y|ihood)|chance/i;
const check = (overrides) => ({
  checkId: 'X.Y', parentId: 'X.ROOT', field: 'profile.familyIncome', operator: 'lte',
  expected: 600000, actual: 700000, outcome: 'FAIL', reason: null, source: 'rule text', ...overrides,
});

describe('formatting', () => {
  it('formats values by field', () => {
    expect(formatValue('profile.familyIncome', 600000)).toBe('₹6,00,000');
    expect(formatValue('academics.qualifyingPercent', 55)).toBe('55%');
    expect(formatValue('academics.pgPercent', 78.5)).toBe('78.5%');
    expect(formatValue('admission.institutionQsRank', 1000)).toBe('1,000');
    expect(formatValue('derived.ageYears', 28)).toBe('28 years');
    expect(formatValue('profile.category', 'ST')).toBe('Scheduled Tribe (ST)');
    expect(formatValue('admission.programLevel', ['MPHIL', 'PHD'])).toBe('M.Phil. or Ph.D.');
    expect(formatValue('profile.category', ['ST', 'PVTG', 'X'])).toBe('Scheduled Tribe (ST), PVTG or X');
    expect(formatValue('profile.dateOfBirth', '1999-03-15')).toBe('15 Mar 1999');
    expect(formatValue('profile.category', null)).toBe('Not provided');
    expect(formatValue('profile.category', '')).toBe('Blank');
    expect(formatValue('admission.mode', 'SOMETHING_NEW')).toBe('SOMETHING_NEW');
    expect(formatValue('x.flag', false)).toBe('No');
    expect(formatValue('profile.familyIncome', 0)).toBe('₹0');
  });

  it('formats dates without time-zone shifts', () => {
    expect(formatDate('2027-04-01')).toBe('1 Apr 2027');
    expect(formatDate('2026-12-31')).toBe('31 Dec 2026');
    expect(formatDate('not-a-date')).toBe('not-a-date');
    expect(formatDate(undefined)).toBe('Not provided');
  });

  it('labels fields, including the derived age and unknown fields', () => {
    expect(fieldLabel('profile.familyIncome')).toBe('Annual family income');
    expect(fieldLabel('derived.ageYears', { ageAsOfDate: '2027-04-01' })).toBe('Age on 1 Apr 2027');
    expect(fieldLabel('admission.institutionQsRank')).toMatch(/synthetic demo data/);
    expect(fieldLabel('profile.somethingNew')).toBe('profile.somethingNew');
    expect(joinOr([])).toBe('');
  });

  it('group headings', () => {
    expect(groupHeading('all')).toBe('All of these must be met');
    expect(groupHeading('any')).toBe('At least one of these options must be met');
  });
});

describe('explainCheck: every operator x outcome x reason', () => {
  const ops = [
    ['equals', 'profile.category', 'ST', 'SC'],
    ['in', 'profile.category', ['ST', 'PVTG'], 'SC'],
    ['gte', 'academics.qualifyingPercent', 55, 54],
    ['lte', 'profile.familyIncome', 600000, 600001],
  ];
  for (const [operator, field, expected, actual] of ops) {
    it(`${operator}`, () => {
      const base = { operator, field, expected };
      expect(explainCheck(check({ ...base, actual: expected, outcome: 'PASS' }))).toMatchObject({ tone: 'met', title: 'Met' });
      const failed = explainCheck(check({ ...base, actual, outcome: 'FAIL' }));
      expect(failed).toMatchObject({ tone: 'not-met', title: 'Not met' });
      expect(failed.detail).toContain(`Your value: ${formatValue(field, actual)}`);
      const missing = explainCheck(check({ ...base, actual: null, outcome: 'UNKNOWN', reason: 'MISSING_INPUT' }));
      expect(missing).toEqual({ tone: 'not-checked', title: 'Not checked yet', detail: `${fieldLabel(field)} has not been provided.` });
      const invalid = explainCheck(check({ ...base, actual: null, outcome: 'UNKNOWN', reason: 'INVALID_TYPE' }));
      expect(invalid).toMatchObject({ tone: 'not-checked', title: 'Not checked' });
      expect(invalid.detail).toContain('could not be read');
    });
  }

  it('exists', () => {
    const base = { operator: 'exists', field: 'academics.pgPercent', expected: null };
    expect(explainCheck(check({ ...base, actual: 0, outcome: 'PASS' })).detail).toBe('Your value: 0%.');
    expect(explainCheck(check({ ...base, actual: null, outcome: 'FAIL', reason: 'MISSING_INPUT' })))
      .toEqual({ tone: 'not-met', title: 'Not met', detail: 'Postgraduate percentage has not been provided.' });
  });

  it('derived age explains the date of birth, per audience', () => {
    const age = check({ field: 'derived.ageYears', operator: 'lte', expected: 32, actual: null, outcome: 'UNKNOWN', reason: 'MISSING_INPUT' });
    expect(explainCheck(age, { ageAsOfDate: '2027-04-01' }).detail)
      .toBe('Add a valid date of birth so your age on 1 Apr 2027 can be calculated.');
    expect(explainCheck(age, { ageAsOfDate: '2027-04-01', audience: 'OFFICER' }).detail)
      .toBe('A valid date of birth is needed to calculate age on 1 Apr 2027.');
  });

  it('value label follows the input source and audience', () => {
    const passed = check({ actual: 500000, outcome: 'PASS' });
    expect(explainCheck(passed).detail).toBe('Your value: ₹5,00,000.');
    expect(explainCheck(passed, { audience: 'OFFICER' }).detail).toBe('Declared value: ₹5,00,000.');
    expect(explainCheck(passed, { audience: 'OFFICER', inputSource: 'OFFICER_CONFIRMED' }).detail).toBe('Confirmed value: ₹5,00,000.');
  });
});

describe('summarizeResult', () => {
  const { examplePass, exampleFail, exampleUnknown } = fixtures.evaluations;
  const all = [];
  const summarize = (data, audience, counts) => {
    const s = summarizeResult(data, { audience, counts });
    all.push(s.headline, s.detail);
    return s;
  };

  it('applicant wording for each outcome', () => {
    expect(summarize(examplePass.data, 'APPLICANT', { notMet: 0, notChecked: 0 }).detail).toMatch(/not a scholarship decision/);
    const fail = summarize(exampleFail.data, 'APPLICANT', { notMet: 1, notChecked: 0 });
    expect(fail.headline).toBe('1 requirement not met');
    expect(fail.detail).toMatch(/1 requirement is not met\. You can still submit/);
    expect(summarize(exampleFail.data, 'APPLICANT', { notMet: 2, notChecked: 0 }).detail).toMatch(/2 requirements are not met/);
    const unknown = summarize(exampleUnknown.data, 'APPLICANT', { notMet: 0, notChecked: 1 });
    expect(unknown.detail).toBe('1 requirement could not be checked because information is missing or unreadable. Complete the highlighted items.');
  });

  it('officer wording, without submission advice', () => {
    const confirmed = { ...exampleFail.data, inputSource: 'OFFICER_CONFIRMED' };
    const s = summarize(confirmed, 'OFFICER', { notMet: 1, notChecked: 0 });
    expect(s.detail).toMatch(/^Based on the confirmed values/);
    expect(s.detail).toMatch(/Scrutiny approval requires every rule to pass/);
    expect(s.detail).not.toMatch(/submit/);
    expect(summarize(exampleUnknown.data, 'OFFICER', { notMet: 0, notChecked: 1 }).detail).toMatch(/^Based on the applicant's declared values/);
    summarize(examplePass.data, 'OFFICER', { notMet: 0, notChecked: 0 });
  });

  it('never uses decision or likelihood wording', () => {
    for (const text of all) expect(text).not.toMatch(BANNED);
  });
});
