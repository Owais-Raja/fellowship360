// M4 OCR routes. The lead mounts this under /api/v1 with the shared authenticate middleware:
//   router.use(ocr.router({ Router, authenticate: auth.authenticate }));
// Endpoints:
//   POST /documents/:id/extract     -> 202 { data: OcrExtractAccepted }
//   GET  /documents/:id/extraction  -> 200 { data: OcrExtraction | null }
import { z } from 'zod';
import { sendSuccess } from '../../shared/response.js';

const extractBodySchema = z.object({ documentVersion: z.number().int().positive().optional() }).strict();

/** Adds a Retry-After header for 429 errors, then defers to the shared error handler. */
export function retryAfterHeader(err, _req, res, next) {
  if (err?.statusCode === 429 && Number.isFinite(err.retryAfterMs)) res.set('Retry-After', String(Math.max(1, Math.ceil(err.retryAfterMs / 1000))));
  next(err);
}

const handle = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res)).catch(next);

export function createOcrRouter({ Router, authenticate, service }) {
  if (typeof Router !== 'function' || typeof authenticate !== 'function' || !service) {
    throw new TypeError('createOcrRouter needs Router, authenticate and service');
  }
  const router = Router();
  router.post('/documents/:id/extract', authenticate, handle(async (req, res) => {
    const body = extractBodySchema.parse(req.body ?? {});
    const data = await service.request({ actor: req.user, documentId: req.params.id, documentVersion: body.documentVersion });
    sendSuccess(res, data, 202);
  }));
  router.get('/documents/:id/extraction', authenticate, handle(async (req, res) => {
    sendSuccess(res, await service.get({ actor: req.user, documentId: req.params.id }));
  }));
  router.use(retryAfterHeader);
  return router;
}
