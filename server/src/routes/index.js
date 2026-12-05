import { Router } from 'express';
import { sendSuccess } from '../shared/response.js';
import { createAuth } from '../modules/auth/auth.js';
import { userRepository } from '../modules/auth/User.js';
import mongoose from 'mongoose';
import { createSchemesModule } from '../modules/schemes/index.js';

export function createApiRouter({ env, getDbStatus, users = userRepository, schemesRepository }) {
  const router = Router();
  const auth = createAuth({ env, users, getDbStatus });
  router.use('/auth', auth.router);
  const schemes = createSchemesModule({ db: mongoose, repository: schemesRepository });
  router.use(schemes.router({ Router, requireAuth: auth.authenticate }));

  router.get('/health', (_req, res) => {
    const db = typeof getDbStatus === 'function' ? getDbStatus() : { configured: false, connected: false };

    return sendSuccess(res, {
      status: 'ok',
      service: 'tribalscholar-api',
      environment: env.nodeEnv,
      db,
      ai: {
        enabled: env.aiEnabled,
        provider: env.aiProvider,
        modelConfigured: Boolean(env.aiModel)
      }
    });
  });

  // Module route mount registry (Lead owns shared route registration):
  // M1: Authentication mounted above.
  // M2: Schemes mounted above with shared authentication.
  // M3: router.use('/applications', applicationsRouter); router.use('/documents', documentsRouter);
  // M4: OCR + AI routes mounted via M4 module routers
  // M5: router.use('/officer', officerRouter);
  // M6: router.use('/dashboard', dashboardRouter);

  return router;
}
