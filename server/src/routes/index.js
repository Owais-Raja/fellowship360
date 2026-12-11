import path from 'node:path';
import { Router } from 'express';
import mongoose from 'mongoose';
import { sendSuccess } from '../shared/response.js';
import { createAuth } from '../modules/auth/auth.js';
import { userRepository } from '../modules/auth/User.js';
import { createProfileRouter } from '../modules/profile/profile.routes.js';
import { createOnboardingRouter } from '../modules/onboarding/onboarding.routes.js';
import { createSchemesModule } from '../modules/schemes/index.js';
import { createApplicationsModule } from '../modules/applications/index.js';
import { createOcrModule } from '../modules/ocr/index.js';
import { createAiModule } from '../modules/ai/index.js';
import { createReviewModule } from '../modules/review/index.js';
import { createApplicationsDashboardSource, createDashboardRouter } from '../modules/reports/index.js';
import { createAdminModule } from '../modules/admin/index.js';

export function createApiRouter({
  env,
  db = mongoose,
  getDbStatus,
  users = userRepository,
  schemesRepository,
  applicationsRepository,
  storage,
  ocrRepository,
  ocrRecognizer,
  analysisRepository,
  aiProvider,
  reviewRepository,
  appendAudit,
  listAuditEvents
}) {
  const router = Router();
  const moduleEnv = {
    uploadDir: env.uploadDir || path.resolve(process.cwd(), 'uploads'),
    maxUploadBytes: env.maxUploadBytes || 5 * 1024 * 1024,
    ocrEnabled: env.ocrEnabled !== false,
    ocrLang: env.ocrLang || 'eng',
    aiEnabled: Boolean(env.aiEnabled),
    aiProvider: env.aiProvider || 'groq',
    aiModel: env.aiModel || '',
    aiApiKey: env.aiApiKey || '',
    aiTimeoutMs: env.aiTimeoutMs || 30000,
    aiMaxModelCalls: env.aiMaxModelCalls || 3,
    ...env
  };

  const auth = createAuth({ env, users, getDbStatus });
  router.use('/auth', auth.router);
  router.use('/profile', createProfileRouter({ Router, authenticate: auth.authenticate, users }));

  router.use('/onboarding', createOnboardingRouter({ Router, authenticate: auth.authenticate, users }));

  const schemes = createSchemesModule({ db, repository: schemesRepository });
  router.use(schemes.router({ Router, requireAuth: auth.authenticate }));

  let review;
  let ocr;
  let ai;
  const applications = createApplicationsModule({
    db,
    env: moduleEnv,
    schemes: schemes.service,
    repository: applicationsRepository,
    storage,
    ...(appendAudit ? { appendAudit } : {}),
    loadReviewNotes: (applicationId) => review?.loadReviewNotes(applicationId) ?? [],
    loadProfile: (userId) => users.findById(userId),
    // A deleted application leaves no review, OCR or AI records behind.
    purgeRelated: (applicationId) => Promise.all([
      review?.repository.deleteByApplicationId?.(applicationId),
      ocr?.repository.deleteByApplication?.(applicationId),
      ai?.repository?.deleteByApplication?.(applicationId)
    ])
  });
  router.use(applications.router({ Router, authenticate: auth.authenticate }));

  ocr = createOcrModule({
    db,
    env: moduleEnv,
    ports: applications.aiPorts,
    repository: ocrRepository,
    recognizer: ocrRecognizer
  });
  router.use(ocr.router({ Router, authenticate: auth.authenticate }));

  ai = createAiModule({
    db,
    env: moduleEnv,
    ports: { loadCase: applications.aiPorts.loadCase },
    schemes: schemes.service,
    ocr: ocr.service,
    repository: analysisRepository,
    provider: aiProvider
  });
  router.use(ai.router({ Router, authenticate: auth.authenticate }));

  review = createReviewModule({
    db,
    applications,
    schemes: schemes.service,
    ai,
    ocr: ocr.service,
    repository: reviewRepository,
    applicantNames: userRepository.namesByIds,
    ...(appendAudit ? { appendAudit } : {})
  });
  router.use('/officer', review.router({ Router, authenticate: auth.authenticate }));

  router.use(createDashboardRouter({
    Router,
    requireAuth: auth.authenticate,
    source: createApplicationsDashboardSource(applications.repository)
  }));

  const admin = createAdminModule({
    schemesRepository: schemes.repository,
    applicationsRepository: applications.repository,
    storage: applications.storage,
    ocrRepository: ocr.repository,
    analysisRepository: ai.repository,
    reviewRepository: review.repository,
    users,
    ...(appendAudit ? { appendAudit } : {}),
    ...(listAuditEvents ? { listAuditEvents } : {})
  });
  router.use(admin.router({ Router, authenticate: auth.authenticate }));

  router.get('/health', (_req, res) => {
    const dbStatus = typeof getDbStatus === 'function' ? getDbStatus() : { configured: false, connected: false };

    return sendSuccess(res, {
      status: 'ok',
      service: 'tribalscholar-api',
      environment: env.nodeEnv,
      db: dbStatus,
      ai: {
        enabled: Boolean(env.aiEnabled),
        provider: env.aiProvider,
        modelConfigured: Boolean(env.aiModel)
      }
    });
  });

  router.modules = { auth, schemes, applications, ocr, ai, review, admin };
  return router;
}
