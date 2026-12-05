// Express router for M2. The lead mounts it under /api/v1 and supplies the
// shared authentication middleware and a JSON body parser:
//
//   import express from 'express';
//   app.use(express.json({ limit: '100kb' }));
//   app.use('/api/v1', createSchemesRouter({ Router: express.Router, service, requireAuth }));
//
// Endpoints (any signed-in user; no write endpoints exist):
//   GET  /schemes
//   GET  /schemes/:code
//   POST /schemes/:code/evaluate-eligibility

import { createSchemesController, schemesErrorHandler } from './schemes.controller.js';

/**
 * @param {{ Router: Function, service: object, requireAuth: Function }} deps
 *   Router: express.Router (passed in so this module does not import express itself)
 *   requireAuth: the lead's shared authentication middleware (required; there is no unauthenticated mode)
 */
export function createSchemesRouter({ Router, service, requireAuth }) {
  if (typeof Router !== 'function') throw new TypeError('createSchemesRouter needs express.Router');
  if (typeof requireAuth !== 'function') throw new TypeError('createSchemesRouter needs the shared requireAuth middleware');
  if (!service) throw new TypeError('createSchemesRouter needs the schemes service');

  const controller = createSchemesController(service);
  const router = Router();

  router.get('/schemes', requireAuth, controller.list);
  router.get('/schemes/:code', requireAuth, controller.get);
  router.post('/schemes/:code/evaluate-eligibility', requireAuth, controller.evaluate);
  router.use(schemesErrorHandler);

  return router;
}
