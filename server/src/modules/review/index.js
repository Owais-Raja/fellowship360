// Public entry point of the M5 officer review module.
import { appendAudit as defaultAppendAudit } from '../audit/audit.js';
import { defineReviewModels } from './review.models.js';
import { createMongooseReviewRepository } from './review.repository.js';
import { createReviewPorts } from './review.ports.js';
import { createReviewService } from './service.mjs';
import { createOfficerRouter } from './routes.mjs';

export { ReviewError } from './review.mjs';
export { defineReviewModels } from './review.models.js';
export { createMongooseReviewRepository, createMemoryReviewRepository } from './review.repository.js';
export { createReviewPorts, confirmedInputsToNested } from './review.ports.js';
export { createReviewService } from './service.mjs';
export { createOfficerRouter } from './routes.mjs';

export function createReviewModule({
  db,
  applications,
  schemes,
  ai = null,
  ocr = null,
  repository,
  appendAudit = defaultAppendAudit,
  inTransaction,
  applicantNames,
  clock
}) {
  const repo = repository ?? createMongooseReviewRepository(defineReviewModels(db));
  const ports = createReviewPorts({
    applications,
    schemes,
    ai,
    ocr,
    reviewRepository: repo,
    appendAudit,
    inTransaction,
    applicantNames
  });
  const service = createReviewService({ ports, clock });

  return {
    repository: repo,
    ports,
    service,
    async loadReviewNotes(applicationId) {
      const record = await repo.findByApplicationId(applicationId);
      return (record?.reviewNotes || []).map(({ id, text }) => ({ id, text }));
    },
    router: ({ Router, authenticate }) => createOfficerRouter({ Router, authenticate, service }),
    initialize: () => {
      if (repository) return Promise.resolve();
      const { ReviewRecord } = defineReviewModels(db);
      return ReviewRecord.init();
    }
  };
}
