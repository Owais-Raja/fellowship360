// M6 D2 — dashboard aggregation (pure functions: no database, no HTTP).
//
// Input is a list of "dashboard records" supplied by a record source (see
// dashboard.routes.js). Each record is one application with only the facts a
// count needs. Output follows dashboard.contracts.js exactly.
import { z } from 'zod';
import { APPLICATION_STATUS, DEFICIENCY_STATUS, DOCUMENT_VERIFICATION_STATUS, SCHEME_CODES } from '../../shared/enums.js';
import { AppError } from '../../shared/errors.js';
import { applicantDashboardSchema, officerDashboardSchema, OFFICER_DASHBOARD_STATUSES } from './dashboard.contracts.js';

/**
 * What a record source must return per application (proposal for Member 2 / Member 4).
 * deficiencies: every deficiency on the application; currentDocuments: current versions only.
 */
export const dashboardRecordSchema = z.object({
  applicationId: z.string().min(1),
  ownerId: z.string().min(1),
  schemeCode: z.enum(Object.values(SCHEME_CODES)),
  cycleId: z.string().min(1),
  status: z.enum(Object.values(APPLICATION_STATUS)),
  revision: z.number().int().positive(),
  updatedAt: z.string().datetime(),
  deficiencies: z.array(z.object({ status: z.enum(Object.values(DEFICIENCY_STATUS)) }).strict()),
  currentDocuments: z.array(z.object({ verificationStatus: z.enum(Object.values(DOCUMENT_VERIFICATION_STATUS)) }).strict())
}).strict();

const IN_REVIEW = new Set([APPLICATION_STATUS.SUBMITTED, APPLICATION_STATUS.RESUBMITTED, APPLICATION_STATUS.UNDER_REVIEW]);

const countWhere = (items, predicate) => items.reduce((n, item) => (predicate(item) ? n + 1 : n), 0);
const openCount = (record) => countWhere(record.deficiencies, (d) => d.status === DEFICIENCY_STATUS.OPEN);

/** A broken record or result is a server bug (500), never the caller's fault (400). */
function checked(schema, value, what) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError({ statusCode: 500, message: `Dashboard ${what} did not match the published contract` });
  }
  return result.data;
}

export function validateRecords(records) {
  return checked(z.array(dashboardRecordSchema), records, 'source records');
}

/** The caller's own applications, newest first. */
export function buildApplicantDashboard({ userId, records, now }) {
  // The source already filters by owner; this second filter means a faulty
  // source still cannot leak another applicant's application.
  const own = records.filter((record) => record.ownerId === userId);
  const applications = own
    .map((record) => ({
      applicationId: record.applicationId,
      schemeCode: record.schemeCode,
      cycleId: record.cycleId,
      status: record.status,
      revision: record.revision,
      openCorrections: openCount(record),
      updatedAt: record.updatedAt
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.applicationId.localeCompare(b.applicationId));

  return checked(applicantDashboardSchema, {
    generatedAt: now.toISOString(),
    totals: {
      applications: applications.length,
      openCorrections: applications.reduce((n, a) => n + a.openCorrections, 0)
    },
    applications
  }, 'applicant result');
}

/** Counts over all submitted demo cases. DRAFT applications are not review cases. */
export function buildOfficerDashboard({ records, now }) {
  const reviewable = records.filter((record) => OFFICER_DASHBOARD_STATUSES.includes(record.status));

  const byStatus = Object.fromEntries(
    OFFICER_DASHBOARD_STATUSES.map((status) => [status, countWhere(reviewable, (r) => r.status === status)])
  );

  const cards = [];
  for (const schemeCode of Object.values(SCHEME_CODES)) {
    for (const status of OFFICER_DASHBOARD_STATUSES) {
      const count = countWhere(reviewable, (r) => r.schemeCode === schemeCode && r.status === status);
      if (count > 0) cards.push({ schemeCode, status, count, queueFilter: { schemeCode, status } });
    }
  }

  const deficiencies = reviewable.flatMap((r) => r.deficiencies);
  const pendingDocuments = reviewable
    .filter((r) => IN_REVIEW.has(r.status))
    .flatMap((r) => r.currentDocuments)
    .filter((d) => d.verificationStatus === DOCUMENT_VERIFICATION_STATUS.PENDING_REVIEW);

  return checked(officerDashboardSchema, {
    generatedAt: now.toISOString(),
    byStatus,
    cards,
    workload: {
      awaitingReview: byStatus.SUBMITTED + byStatus.RESUBMITTED,
      openDeficiencies: countWhere(deficiencies, (d) => d.status === DEFICIENCY_STATUS.OPEN),
      respondedDeficiencies: countWhere(deficiencies, (d) => d.status === DEFICIENCY_STATUS.RESPONDED),
      documentsPendingReview: pendingDocuments.length
    }
  }, 'officer result');
}
