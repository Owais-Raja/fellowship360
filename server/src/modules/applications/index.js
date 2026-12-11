// Public entry point of the M3 applications/documents module.
//
// Lead wiring (shared files; see README.md in this folder):
//   const applications = createApplicationsModule({ db: mongoose, env, schemes: schemes.service });
//   router.use(applications.router({ Router, authenticate: auth.authenticate }));
//   // M4: createOcrModule({ ..., ports: applications.aiPorts }); createAiModule({ ..., ports: { loadCase: applications.aiPorts.loadCase } })
//   // M5: applications.reviewPorts.{ listCases, getCase, getCaseByDocument, getCaseByDeficiency,
//   //                               transitionApplication, resolveDeficiency, recordDocumentVerification }

import { appendAudit as defaultAppendAudit } from '../audit/audit.js';
import { createDiskStorage } from '../documents/storage.js';
import { defineApplicationModels } from './applications.models.js';
import { createMongooseApplicationsRepository } from './applications.repository.mongoose.js';
import { createApplicationsRouter } from './applications.routes.js';
import { createApplicationsService } from './applications.service.js';

export { defineApplicationModels } from './applications.models.js';
export { createMongooseApplicationsRepository } from './applications.repository.mongoose.js';
export { createMemoryApplicationsRepository } from './applications.repository.memory.js';
export { createApplicationsService } from './applications.service.js';
export { createApplicationsRouter } from './applications.routes.js';
export { DECLARED_FIELD_PATHS } from './applications.schemas.js';
export { createDiskStorage, createMemoryStorage } from '../documents/storage.js';
export { detectFileType, ACCEPTED_MEDIA_TYPES } from '../documents/fileType.js';

/**
 * @param {object} deps
 * @param {import('mongoose').Mongoose | import('mongoose').Connection} [deps.db] used when no repository is given
 * @param {{ uploadDir: string, maxUploadBytes: number }} deps.env
 * @param {object} deps.schemes M2 service from createSchemesModule(...).service
 * @param {object} [deps.repository] defaults to the Mongoose repository on `db`
 * @param {object} [deps.storage] defaults to disk storage in env.uploadDir
 * @param {Function} [deps.appendAudit] defaults to the shared audit writer
 * @param {Function} [deps.loadProfile] async (userId) => account with profile; makes a complete profile a condition for applying
 * @param {Function} [deps.purgeRelated] async (applicationId) => void; removes the review, OCR and AI records of a deleted application
 * @param {Function} [deps.loadReviewNotes] M5 internal notes, used only by loadCase for the officer AI audience
 */
export function createApplicationsModule({ db, env, schemes, repository, storage, appendAudit = defaultAppendAudit, now, newId, loadReviewNotes, loadProfile, purgeRelated }) {
  const repo = repository ?? createMongooseApplicationsRepository(defineApplicationModels(db), db.connection ?? db);
  const files = storage ?? createDiskStorage({ rootDir: env.uploadDir });
  const service = createApplicationsService({
    repository: repo, storage: files, schemes, appendAudit, maxUploadBytes: env.maxUploadBytes, now, newId, loadReviewNotes, loadProfile, purgeRelated
  });
  return {
    repository: repo,
    storage: files,
    service,
    aiPorts: service.aiPorts,
    reviewPorts: service.reviewPorts,
    router: ({ Router, authenticate }) => createApplicationsRouter({ Router, authenticate, service, maxUploadBytes: env.maxUploadBytes }),
    /** Call once at startup, like the other modules' init. */
    initialize: () => {
      if (repository) return Promise.resolve();
      const { Application, ApplicationDocument } = defineApplicationModels(db);
      return Promise.all([Application.init(), ApplicationDocument.init()]);
    }
  };
}
