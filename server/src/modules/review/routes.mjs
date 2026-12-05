import { ReviewError } from './review.mjs';
import { ERROR_CODES } from '../../shared/enums.js';

const officer = (req, res, next) => {
  if (!req.user || !['OFFICER', 'ADMIN'].includes(req.user.role)) {
    return res.status(req.user ? 403 : 401).json({
      error: { code: req.user ? 'FORBIDDEN' : 'UNAUTHENTICATED', message: 'Officer or admin access required' },
      meta: { requestId: res.locals.requestId || null }
    });
  }
  return next();
};

const handle = (fn, statusCode = 200) => async (req, res, next) => {
  try {
    const data = await fn(req);
    return res.status(statusCode).json({ data, meta: { requestId: res.locals.requestId || null } });
  } catch (error) {
    if (error instanceof ReviewError) {
      const code = error.status === 400 ? ERROR_CODES.VALIDATION_ERROR
        : error.status === 409 ? ERROR_CODES.CONFLICT : error.code;
      return res.status(error.status).json({
        error: { code, message: error.message },
        meta: { requestId: res.locals.requestId || null }
      });
    }
    return next(error);
  }
};

// Mount under /api/v1/officer. The owning auth module supplies authenticate;
// the owning app registry supplies Router. No endpoint uses a mutating GET.
export function createOfficerRouter({ Router, authenticate, service }) {
  const router = Router();
  const body = (req) => req.body || {};
  router.use(authenticate, officer);
  router.get('/applications', handle((req) => service.queue({ actor: req.user,
    schemeCode: req.query.schemeCode, status: req.query.status })));
  router.get('/applications/:id/review', handle((req) => service.review({ actor: req.user, applicationId: req.params.id })));
  router.post('/applications/:id/start-review', handle((req) => service.start({ actor: req.user,
    applicationId: req.params.id, expectedRevision: body(req).expectedRevision })));
  router.post('/applications/:id/deficiencies', handle((req) => service.requestDeficiencies({ actor: req.user,
    applicationId: req.params.id, expectedRevision: body(req).expectedRevision, items: body(req).items }), 201));
  router.post('/deficiencies/:id/resolve', handle((req) => service.resolve({ actor: req.user,
    deficiencyId: req.params.id, expectedRevision: body(req).expectedRevision, resolutionNote: body(req).resolutionNote })));
  router.post('/documents/:id/verification', handle((req) => service.verify({ actor: req.user,
    documentId: req.params.id, ...body(req) })));
  router.put('/applications/:id/confirmed-inputs', handle((req) => service.confirm({ actor: req.user,
    applicationId: req.params.id, expectedRevision: body(req).expectedRevision, confirmedInputs: body(req).confirmedInputs })));
  router.post('/applications/:id/decision', handle((req) => service.decide({ actor: req.user,
    applicationId: req.params.id, expectedRevision: body(req).expectedRevision,
    decision: body(req).decision, reason: body(req).reason })));
  router.post('/cycles/:cycleId/merit-preview', handle((req) => service.merit({ actor: req.user,
    cycleId: req.params.cycleId })));
  return router;
}
