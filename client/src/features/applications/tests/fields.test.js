import { describe, expect, it } from 'vitest';
import {
  buildDeclaredPatch, checkFile, correctionForDocument, describeBlockers, dirtyPaths, fieldErrorsFromServer,
  missingItems, visibleFields
} from '../fields.js';
import { fixtures } from './renderWithProviders.jsx';

const draft = fixtures['GET /applications/:id'].draftComplete.data;
const correction = fixtures['GET /applications/:id'].needsCorrection.data;
const emptyNos = fixtures['POST /applications'].response201.data;

describe('declared-data form logic', () => {
  it('sends only changed fields, numbers as numbers and emptied inputs as null', () => {
    const edits = { 'academics.pgPercent': '80.5', 'profile.category': 'ST', 'profile.dateOfBirth': '' };
    expect(dirtyPaths(edits, draft.declaredData)).toEqual(['academics.pgPercent', 'profile.dateOfBirth']);
    expect(buildDeclaredPatch(edits, draft.declaredData)).toEqual({
      declaredData: { academics: { pgPercent: 80.5 }, profile: { dateOfBirth: null } }, errors: {}
    });
  });

  it('validates numbers before sending', () => {
    const { errors } = buildDeclaredPatch({ 'academics.pgPercent': '120', 'admission.institutionQsRank': '10.5', 'profile.familyIncome': 'abc' }, {});
    expect(errors).toEqual({
      'academics.pgPercent': 'Must be at most 100',
      'admission.institutionQsRank': 'Enter a whole number',
      'profile.familyIncome': 'Enter a number'
    });
  });

  it('shows the scheme\'s required fields, saved fields and fields named by a correction', () => {
    expect(visibleFields(emptyNos)).toEqual(['profile.category', 'profile.dateOfBirth', 'profile.familyIncome', 'academics.qualifyingPercent', 'admission.programLevel', 'admission.institutionQsRank']);
    expect(visibleFields(draft)).toEqual(['profile.category', 'profile.dateOfBirth', 'academics.qualificationLevel', 'academics.pgPercent', 'admission.programLevel', 'admission.mode']);
  });

  it('maps server field errors and blockers to labels', () => {
    expect(fieldErrorsFromServer({ 'declaredData.academics.pgPercent': 'Too high', file: 'x' })).toEqual({ 'academics.pgPercent': 'Too high' });
    const blockers = describeBlockers(fixtures['POST /applications/:id/submit'].response400Missing.error.fields, emptyNos).map((item) => item.text);
    expect(blockers).toContain('Annual family income (INR): Required before submission');
    expect(blockers).toContain('Income certificate: Upload this document before submission');
    expect(describeBlockers({ [`deficiencies.${correction.deficiencies[0].id}`]: 'Respond' }, correction)[0].text).toBe('Postgraduate percentage and Marksheet: Respond');
  });

  it('lists what is still missing before submission', () => {
    expect(missingItems(draft)).toEqual([]);
    expect(missingItems(emptyNos).map((item) => item.href)).toContain('#document-INCOME_CERTIFICATE');
    expect(missingItems(emptyNos).map((item) => item.href)).toContain('#field-profile.familyIncome');
  });

  it('finds the correction that asks for a document', () => {
    const marksheet = correction.documents.find((doc) => doc.type === 'MARKSHEET');
    const photo = correction.documents.find((doc) => doc.type === 'PHOTO');
    expect(correctionForDocument(correction, marksheet.id).id).toBe(correction.deficiencies[0].id);
    expect(correctionForDocument(correction, photo.id)).toBeNull();
  });

  it('pre-checks files by type and size', () => {
    expect(checkFile(new File(['x'], 'a.png', { type: 'image/png' }))).toBeNull();
    expect(checkFile(new File(['x'], 'scan.PDF', { type: '' }))).toBeNull();
    expect(checkFile(new File(['x'], 'tool.exe', { type: 'application/x-msdownload' }))).toMatch(/JPG, PNG or PDF/);
    expect(checkFile(new File([], 'a.png', { type: 'image/png' }))).toMatch(/empty/);
    expect(checkFile(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'a.png', { type: 'image/png' }))).toMatch(/5 MB/);
    expect(checkFile(null)).toMatch(/Choose a file/);
  });
});
