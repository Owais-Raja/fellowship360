// Public entry point of the M4 AI infrastructure (lead's analysis engine stays in ./analysis).
// Wiring for the lead (route registry):
//
//   const ai = createAiModule({ db: mongoose, env, ports: { loadCase }, schemes: schemesModule.service, ocr: ocrModule.service });
//   router.use(ai.router({ Router, authenticate: auth.authenticate }));
//   // M5 review port: getAnalysis: ai.getAnalysis
//
// loadCase(applicationId) (M3, plus M5 review info) must return, or null:
//   { application: { id, ownerId, status, revision, cycleId, schemeCode, schemeVersion, declared },
//     documents:    [{ id, type, version, isCurrent, verificationStatus }],
//     deficiencies: [{ id, status, target: { field?, documentId? }, reason, expectedAction?, sourceDocumentVersion? }],
//     reviewNotes:  [{ id, text }] }   // internal officer notes; never sent to the applicant audience
import { createAnalysisService } from './services/analysis.service.js';
import { createAiRouter } from './routes/ai.routes.js';
import { createProviderFromEnv } from './providers/index.js';
import { createMongooseAnalysisRepository, defineAnalysisModels } from './models/analysis.repository.mongoose.js';

export { createAnalysisService } from './services/analysis.service.js';
export { createAiRouter } from './routes/ai.routes.js';
export { createGroqProvider, createProviderFromEnv, aiError } from './providers/index.js';
export { buildSnapshot } from './snapshots/buildSnapshot.js';
export { fingerprintSnapshot } from './snapshots/fingerprint.js';
export { createMemoryAnalysisRepository } from './models/analysis.repository.memory.js';
export { createMongooseAnalysisRepository, defineAnalysisModels } from './models/analysis.repository.mongoose.js';

export function createAiModule({ db, env, ports, schemes, ocr, repository, provider, ...options }) {
  if (typeof ports?.loadCase !== 'function') throw new TypeError('createAiModule needs the M3 loadCase port');
  if (!schemes || !ocr) throw new TypeError('createAiModule needs the M2 schemes service and the M4 OCR service');
  const analysisRepository = repository ?? createMongooseAnalysisRepository(defineAnalysisModels(db));
  const service = createAnalysisService({
    ports,
    schemes,
    ocr,
    repository: analysisRepository,
    // undefined -> build from env (null when AI is disabled); an explicit null keeps AI disabled.
    provider: provider === undefined ? createProviderFromEnv(env) : provider,
    limits: { timeoutMs: env.aiTimeoutMs, maxModelCalls: env.aiMaxModelCalls },
    ...options
  });
  return {
    service,
    repository: analysisRepository,
    getAnalysis: (analysisId) => service.getAnalysis(analysisId),
    router: ({ Router, authenticate }) => createAiRouter({ Router, authenticate, service })
  };
}
