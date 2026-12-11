import { appendAudit as defaultAppendAudit, listAuditEvents as defaultListAuditEvents } from '../audit/audit.js';
import { createAdminRouter } from './admin.routes.js';
import { createAdminService } from './admin.service.js';

export { createAdminRouter } from './admin.routes.js';
export { createAdminService } from './admin.service.js';

export function createAdminModule({
  schemesRepository,
  applicationsRepository,
  storage,
  ocrRepository = null,
  analysisRepository = null,
  reviewRepository = null,
  users,
  appendAudit = defaultAppendAudit,
  listAuditEvents = defaultListAuditEvents
}) {
  const service = createAdminService({
    schemesRepository,
    applicationsRepository,
    storage,
    ocrRepository,
    analysisRepository,
    reviewRepository,
    users,
    appendAudit,
    listAuditEvents
  });

  return {
    service,
    router: ({ Router, authenticate }) => createAdminRouter({ Router, authenticate, service })
  };
}
