// M6 D2 — GET /dashboard/applicant and GET /dashboard/officer.
//
// Mounting (lead owns server/src/routes/index.js — the reserved M6 line):
//   router.use(createDashboardRouter({ Router, requireAuth: auth.authenticate, source }));
//
// `source` is the record source ("port"). It must provide:
//   listApplicantRecords(userId) -> Promise<dashboard records owned by userId>
//   listReviewerRecords()        -> Promise<all dashboard records>
// Records follow dashboardRecordSchema in dashboard.service.js. Until Member 2's
// applications module supplies a real source, leave `source` out: the routes
// then answer 503 instead of showing any synthetic numbers as real.
import { requireRoles } from '../auth/auth.js';
import { AppError } from '../../shared/errors.js';
import { ROLES } from '../../shared/enums.js';
import { sendSuccess } from '../../shared/response.js';
import { buildApplicantDashboard, buildOfficerDashboard, validateRecords } from './dashboard.service.js';

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);

function requireSource(source) {
  if (!source) {
    throw new AppError({
      statusCode: 503,
      code: 'DASHBOARD_UNAVAILABLE',
      message: 'Dashboard data is not connected yet. Application records are unavailable.'
    });
  }
  return source;
}

export function createDashboardRouter({ Router, requireAuth, source, now = () => new Date() }) {
  const router = Router();
  // Dashboards contain personal data: never cache in the browser or proxies.
  const noStore = (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); };

  router.get('/dashboard/applicant', noStore, requireAuth, requireRoles(ROLES.APPLICANT), asyncRoute(async (req, res) => {
    // Ask only for the caller's own records; the service filters again.
    const records = validateRecords(await requireSource(source).listApplicantRecords(req.user.id));
    sendSuccess(res, buildApplicantDashboard({ userId: req.user.id, records, now: now() }));
  }));

  router.get('/dashboard/officer', noStore, requireAuth, requireRoles(ROLES.OFFICER, ROLES.ADMIN), asyncRoute(async (_req, res) => {
    const records = validateRecords(await requireSource(source).listReviewerRecords());
    sendSuccess(res, buildOfficerDashboard({ records, now: now() }));
  }));

  return router;
}
