// HTTP handlers for the three M2 endpoints. Framework-agnostic (plain
// req/res/next), so they work with Express 4 or 5 and are unit-testable.
// Success: 200 { data, meta: { requestId } }. Errors go to next(err).

import { randomUUID } from 'node:crypto';
import { RuleValidationError, SchemeError } from './schemes.errors.js';

/** Request ID from the lead's request-id middleware when present, otherwise a fresh one. */
export function getRequestId(req, res) {
  return req?.requestId ?? req?.id ?? res?.locals?.requestId ?? randomUUID();
}

/**
 * @param {ReturnType<import('./schemes.service.js').createSchemesService>} service
 */
export function createSchemesController(service) {
  const handle = (work) => async (req, res, next) => {
    try {
      const data = await work(req);
      res.status(200).json({ data, meta: { requestId: getRequestId(req, res) } });
    } catch (err) {
      next(err);
    }
  };

  return {
    list: handle(() => service.listSchemes()),
    get: handle((req) => service.getScheme(req.params.code)),
    evaluate: handle((req) => service.evaluateDeclared(req.params.code, req.body)),
  };
}

/**
 * Maps this module's errors to the shared envelope { error, meta: { requestId } }
 * (also in the X-Request-Id header); anything else is passed on to the
 * app's error middleware. Never exposes stack traces or internals.
 */
export function schemesErrorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const send = (status, error) => {
    res.set('X-Request-Id', getRequestId(req, res));
    return res.status(status).json({ error, meta: { requestId: getRequestId(req, res) } });
  };
  if (err instanceof SchemeError) return send(err.status, err.toResponse().error);
  if (err instanceof RuleValidationError) {
    return send(500, { code: 'SCHEME_CONFIG_INVALID', message: 'Scheme configuration is unavailable' });
  }
  // Malformed JSON is rejected by the app-level body parser before this router; the shared error middleware maps it.
  return next(err);
}
