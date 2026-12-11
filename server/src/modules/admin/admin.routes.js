import { ROLES } from '../../shared/enums.js';
import { sendSuccess } from '../../shared/response.js';
import { requireRoles } from '../auth/auth.js';

const handle = (work) => (req, res, next) => Promise.resolve(work(req, res)).catch(next);
const ctx = (req) => ({ user: req.user, requestId: req.id });

export function createAdminRouter({ Router, authenticate, service }) {
  if (typeof Router !== 'function') throw new TypeError('createAdminRouter needs express.Router');
  if (typeof authenticate !== 'function') throw new TypeError('createAdminRouter needs authenticate');
  if (!service) throw new TypeError('createAdminRouter needs service');

  const router = Router();
  const adminOnly = [authenticate, requireRoles(ROLES.ADMIN)];

  router.use('/admin', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/admin/applications', ...adminOnly, handle(async (req, res) =>
    sendSuccess(res, await service.listApplications(ctx(req), req.query))));

  router.delete('/admin/applications/:id', ...adminOnly, handle(async (req, res) =>
    sendSuccess(res, await service.deleteApplication(ctx(req), req.params.id))));

  router.get('/admin/schemes', ...adminOnly, handle(async (req, res) =>
    sendSuccess(res, await service.listSchemesAndCycles(ctx(req)))));

  router.post('/admin/schemes', ...adminOnly, handle(async (req, res) => {
    const result = await service.publishScheme(ctx(req), req.body);
    return sendSuccess(res, result, result.created ? 201 : 200);
  }));

  router.post('/admin/cycles', ...adminOnly, handle(async (req, res) => {
    const result = await service.createCycle(ctx(req), req.body);
    return sendSuccess(res, result, result.created ? 201 : 200);
  }));

  router.patch('/admin/cycles/:cycleId/status', ...adminOnly, handle(async (req, res) =>
    sendSuccess(res, await service.setCycleStatus(ctx(req), req.params.cycleId, req.body))));

  router.get('/admin/users', ...adminOnly, handle(async (req, res) =>
    sendSuccess(res, await service.listUsers(ctx(req)))));

  router.post('/admin/users', ...adminOnly, handle(async (req, res) =>
    sendSuccess(res, await service.createUser(ctx(req), req.body), 201)));

  router.patch('/admin/users/:id', ...adminOnly, handle(async (req, res) =>
    sendSuccess(res, await service.updateUser(ctx(req), req.params.id, req.body))));

  router.get('/admin/audit', ...adminOnly, handle(async (req, res) =>
    sendSuccess(res, await service.listAudit(ctx(req), req.query))));

  return router;
}
