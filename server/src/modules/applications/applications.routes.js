// Express router for M3. Mount at the /api/v1 root (paths are absolute, like M2 and M4):
//
//   router.use(applications.router({ Router, authenticate: auth.authenticate }));
//
// Every route requires the shared authentication middleware. Authentication runs
// before the upload parser, so anonymous uploads are never read.

import { sendSuccess } from '../../shared/response.js';
import { createUploadMiddleware } from '../documents/upload.js';

const handle = (work) => (req, res, next) => Promise.resolve(work(req, res)).catch(next);
const ctx = (req) => ({ user: req.user, requestId: req.id });

export function createApplicationsRouter({ Router, authenticate, service, maxUploadBytes }) {
  if (typeof Router !== 'function') throw new TypeError('createApplicationsRouter needs express.Router');
  if (typeof authenticate !== 'function') throw new TypeError('createApplicationsRouter needs the shared authenticate middleware');
  if (!service) throw new TypeError('createApplicationsRouter needs the applications service');

  const router = Router();
  const upload = createUploadMiddleware({ maxUploadBytes });
  const noStore = (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  };

  router.use(['/applications', '/documents', '/officer/applications'], noStore);

  router.post('/applications', authenticate, handle(async (req, res) =>
    sendSuccess(res, await service.createApplication(ctx(req), req.body), 201)));

  // Registered before /applications/:id so "my" is never read as an ID.
  router.get('/applications/my', authenticate, handle(async (req, res) =>
    sendSuccess(res, await service.listMyApplications(ctx(req)))));

  router.get('/applications/:id', authenticate, handle(async (req, res) =>
    sendSuccess(res, await service.getApplication(ctx(req), req.params.id))));

  router.patch('/applications/:id', authenticate, handle(async (req, res) =>
    sendSuccess(res, await service.updateApplication(ctx(req), req.params.id, req.body))));

  router.post('/applications/:id/submit', authenticate, handle(async (req, res) =>
    sendSuccess(res, await service.submitApplication(ctx(req), req.params.id, req.body))));

  router.post('/applications/:id/resubmit', authenticate, handle(async (req, res) =>
    sendSuccess(res, await service.resubmitApplication(ctx(req), req.params.id, req.body))));

  // Draft or not yet opened: deleted now. Already with an officer: only a request is recorded.
  router.delete('/applications/:id', authenticate, handle(async (req, res) =>
    sendSuccess(res, await service.deleteApplication(ctx(req), req.params.id, req.query))));

  // The officer's answer to a deletion request (DELETE or KEEP). The service checks the reviewer role.
  router.post('/officer/applications/:id/deletion-request', authenticate, handle(async (req, res) =>
    sendSuccess(res, await service.answerDeletionRequest(ctx(req), req.params.id, req.body))));

  // Ownership and status are checked before the file is buffered, then fully again by the service.
  const canUpload = (req, _res, next) => {
    Promise.resolve().then(() => service.assertCanUpload(ctx(req), req.params.id)).then(() => next(), next);
  };
  router.post('/applications/:id/documents', authenticate, canUpload, upload, handle(async (req, res) =>
    sendSuccess(res, await service.uploadDocument(ctx(req), req.params.id, req.body, req.file), 201)));

  router.get('/documents/:id/content', authenticate, handle(async (req, res) => {
    const content = await service.getDocumentContent(ctx(req), req.params.id, req.query);
    res.set({
      'Content-Type': content.mediaType,
      'Content-Length': String(content.buffer.length),
      'Content-Disposition': `inline; filename="${content.fileName}"`,
      'X-Document-Version': String(content.version),
      'X-Content-Type-Options': 'nosniff'
    });
    res.status(200).end(content.buffer);
  }));

  return router;
}
