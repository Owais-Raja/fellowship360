// M6 D1 — dashboard DTOs for GET /api/v1/dashboard/applicant and /dashboard/officer.
// Proposed for openapi.yaml (lead owns that file); examples in fixtures/dashboard-examples.json.
//
// Rules the implementation must keep (§3, §16):
// - Counts are computed on the server from authorized records only.
// - Applicant: only the caller's own applications. No other applicant data, no officer notes.
// - Officer/admin: all synthetic demo cases that have been submitted. DRAFT applications
//   are not review cases and are not counted (proposal; lead to confirm).
// - `queueFilter` uses the exact query parameter names of GET /officer/applications,
//   so a card links to the filtered queue without inventing a new contract.
import { z } from 'zod';
import { APPLICATION_STATUS, SCHEME_CODES } from '../../shared/enums.js';

const statusEnum = z.enum(Object.values(APPLICATION_STATUS));
const schemeEnum = z.enum(Object.values(SCHEME_CODES));
const count = z.number().int().nonnegative();

/** Statuses an officer dashboard reports, in display order. */
export const OFFICER_DASHBOARD_STATUSES = Object.freeze([
  APPLICATION_STATUS.SUBMITTED,
  APPLICATION_STATUS.RESUBMITTED,
  APPLICATION_STATUS.UNDER_REVIEW,
  APPLICATION_STATUS.NEEDS_CORRECTION,
  APPLICATION_STATUS.APPROVED,
  APPLICATION_STATUS.REJECTED
]);

export const applicantDashboardSchema = z.object({
  generatedAt: z.string().datetime(),
  totals: z.object({
    applications: count,
    openCorrections: count
  }).strict(),
  applications: z.array(z.object({
    applicationId: z.string().min(1),
    schemeCode: schemeEnum,
    cycleId: z.string().min(1),
    status: statusEnum,
    revision: z.number().int().positive(),
    openCorrections: count, // deficiencies in OPEN status on this application
    updatedAt: z.string().datetime()
  }).strict())
}).strict();

export const officerDashboardSchema = z.object({
  generatedAt: z.string().datetime(),
  byStatus: z.object(Object.fromEntries(OFFICER_DASHBOARD_STATUSES.map((s) => [s, count]))).strict(),
  cards: z.array(z.object({
    schemeCode: schemeEnum,
    status: z.enum(OFFICER_DASHBOARD_STATUSES),
    count,
    queueFilter: z.object({ schemeCode: schemeEnum, status: z.enum(OFFICER_DASHBOARD_STATUSES) }).strict()
  }).strict()),
  workload: z.object({
    awaitingReview: count, // SUBMITTED + RESUBMITTED
    openDeficiencies: count,
    respondedDeficiencies: count,
    // current document versions in PENDING_REVIEW on SUBMITTED/RESUBMITTED/UNDER_REVIEW cases
    documentsPendingReview: count
  }).strict()
}).strict();
