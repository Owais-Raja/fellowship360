// Edge cases of the pure aggregation functions.
import { describe, expect, it } from 'vitest';
import { buildApplicantDashboard, buildOfficerDashboard, validateRecords } from '../dashboard.service.js';

const NOW = new Date('2026-12-06T08:00:00.000Z');
const record = (overrides) => ({
  applicationId: 'app-1',
  ownerId: 'user-1',
  schemeCode: 'NFST',
  cycleId: 'NFST-2026-27',
  status: 'SUBMITTED',
  revision: 1,
  updatedAt: '2026-12-01T09:00:00.000Z',
  deficiencies: [],
  currentDocuments: [],
  ...overrides
});

describe('buildOfficerDashboard', () => {
  it('returns zero counts and no cards when there are no records', () => {
    const result = buildOfficerDashboard({ records: [], now: NOW });
    expect(Object.values(result.byStatus).every((n) => n === 0)).toBe(true);
    expect(result.cards).toEqual([]);
    expect(result.workload).toEqual({ awaitingReview: 0, openDeficiencies: 0, respondedDeficiencies: 0, documentsPendingReview: 0 });
    expect(result.generatedAt).toBe(NOW.toISOString());
  });

  it('ignores DRAFT applications entirely, including their documents and deficiencies', () => {
    const result = buildOfficerDashboard({
      records: [record({ status: 'DRAFT', deficiencies: [{ status: 'OPEN' }], currentDocuments: [{ verificationStatus: 'PENDING_REVIEW' }] })],
      now: NOW
    });
    expect(result.cards).toEqual([]);
    expect(result.workload.openDeficiencies).toBe(0);
    expect(result.workload.documentsPendingReview).toBe(0);
  });

  it('counts pending documents only on cases that are in review', () => {
    const pending = [{ verificationStatus: 'PENDING_REVIEW' }];
    const result = buildOfficerDashboard({
      records: [
        record({ applicationId: 'a', status: 'UNDER_REVIEW', currentDocuments: pending }),
        record({ applicationId: 'b', status: 'REJECTED', currentDocuments: pending }),
        record({ applicationId: 'c', status: 'NEEDS_CORRECTION', currentDocuments: pending })
      ],
      now: NOW
    });
    expect(result.workload.documentsPendingReview).toBe(1);
  });

  it('orders cards by scheme, then by review stage', () => {
    const result = buildOfficerDashboard({
      records: [record({ applicationId: 'a', schemeCode: 'NOS', status: 'APPROVED' }), record({ applicationId: 'b', status: 'REJECTED' }), record({ applicationId: 'c', status: 'SUBMITTED' })],
      now: NOW
    });
    expect(result.cards.map((c) => `${c.schemeCode}:${c.status}`)).toEqual(['NFST:SUBMITTED', 'NFST:REJECTED', 'NOS:APPROVED']);
  });
});

describe('buildApplicantDashboard', () => {
  it('lists own applications newest first with open-correction totals', () => {
    const result = buildApplicantDashboard({
      userId: 'user-1',
      records: [
        record({ applicationId: 'old', updatedAt: '2026-12-01T09:00:00.000Z' }),
        record({ applicationId: 'new', schemeCode: 'NOS', cycleId: 'NOS-2026-27', updatedAt: '2026-12-03T09:00:00.000Z', deficiencies: [{ status: 'OPEN' }, { status: 'RESPONDED' }, { status: 'OPEN' }] })
      ],
      now: NOW
    });
    expect(result.applications.map((a) => a.applicationId)).toEqual(['new', 'old']);
    expect(result.applications[0].openCorrections).toBe(2);
    expect(result.totals).toEqual({ applications: 2, openCorrections: 2 });
  });

  it('drops records owned by someone else', () => {
    const result = buildApplicantDashboard({ userId: 'user-1', records: [record({ ownerId: 'user-2' })], now: NOW });
    expect(result.applications).toEqual([]);
  });

  it('never exposes owner IDs, documents or deficiency details', () => {
    const result = buildApplicantDashboard({ userId: 'user-1', records: [record({ deficiencies: [{ status: 'OPEN' }] })], now: NOW });
    expect(Object.keys(result.applications[0]).sort()).toEqual(['applicationId', 'cycleId', 'openCorrections', 'revision', 'schemeCode', 'status', 'updatedAt']);
  });
});

describe('validateRecords', () => {
  it('rejects unknown statuses and extra fields as a server error', () => {
    for (const bad of [record({ status: 'SELECTED' }), { ...record(), officerNotes: 'internal' }]) {
      expect(() => validateRecords([bad])).toThrow(expect.objectContaining({ statusCode: 500 }));
    }
  });
});
