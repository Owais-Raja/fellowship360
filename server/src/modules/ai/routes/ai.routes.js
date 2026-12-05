// M4 AI routes. The lead mounts this under /api/v1 with the shared authenticate middleware:
//   router.use(ai.router({ Router, authenticate: auth.authenticate }));
// Endpoints (PROJECT-CONTEXT §10A):
//   POST/GET /applications/:id/ai-check              owning applicant (audience APPLICANT)
//   POST/GET /officer/applications/:id/ai-analysis   officer/admin   (audience OFFICER)
import { ROLES } from '../../../shared/enums.js';
import { requireRoles } from '../../auth/auth.js';
import { createAiController } from '../controllers/ai.controller.js';
import { retryAfterHeader } from '../../ocr/ocr.routes.js';

export function createAiRouter({ Router, authenticate, service }) {
  if (typeof Router !== 'function' || typeof authenticate !== 'function' || !service) {
    throw new TypeError('createAiRouter needs Router, authenticate and service');
  }
  const controller = createAiController(service);
  const applicantOnly = [authenticate, requireRoles(ROLES.APPLICANT)];
  const reviewers = [authenticate, requireRoles(ROLES.OFFICER, ROLES.ADMIN)];
  const router = Router();
  router.post('/applications/:id/ai-check', ...applicantOnly, controller.runApplicantCheck);
  router.get('/applications/:id/ai-check', ...applicantOnly, controller.latestApplicantCheck);
  router.post('/officer/applications/:id/ai-analysis', ...reviewers, controller.runOfficerAnalysis);
  router.get('/officer/applications/:id/ai-analysis', ...reviewers, controller.latestOfficerAnalysis);
  router.use(retryAfterHeader);
  return router;
}
