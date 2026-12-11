// Test harness: the real M3 router and service, the real M2 schemes service on
// its demo fixtures, the shared request-ID/error middleware and a strict audit
// writer that records events in memory. All people and files are synthetic.

import express from 'express';
import request from 'supertest';
import { createFixtureRepository, createSchemesService } from '../../schemes/index.js';
import { createAuditWriter } from '../../audit/audit.js';
import { requestIdMiddleware } from '../../../middleware/requestId.js';
import { errorHandler, notFoundHandler } from '../../../middleware/errorHandler.js';
import { createUnauthenticatedError } from '../../../shared/errors.js';
import { createApplicationsModule, createMemoryApplicationsRepository, createMemoryStorage } from '../index.js';

export const USERS = Object.freeze({
  a: { id: 'user-a', role: 'APPLICANT', name: 'Synthetic Applicant A', email: 'applicant.a@example.test' },
  b: { id: 'user-b', role: 'APPLICANT', name: 'Synthetic Applicant B', email: 'applicant.b@example.test' },
  officer: { id: 'officer-1', role: 'OFFICER', name: 'Synthetic Officer', email: 'officer.demo@example.test' },
  admin: { id: 'admin-1', role: 'ADMIN', name: 'Synthetic Admin', email: 'admin.demo@example.test' }
});

const bytes = (...values) => Buffer.from(values);
export const FILES = Object.freeze({
  png: (text = 'synthetic png') => Buffer.concat([bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), Buffer.from(text)]),
  jpg: (text = 'synthetic jpg') => Buffer.concat([bytes(0xff, 0xd8, 0xff, 0xe0), Buffer.from(text)]),
  pdf: (text = 'synthetic pdf') => Buffer.from(`%PDF-1.4\n${text}\n%%EOF`),
  exe: () => Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 1)]),
  html: () => Buffer.from('<html><script>alert(1)</script></html>')
});

export const NFST_DECLARED = Object.freeze({
  profile: { category: 'ST', dateOfBirth: '1998-01-20' },
  academics: { qualificationLevel: 'PG', pgPercent: 78 },
  admission: { programLevel: 'PHD', mode: 'FULL_TIME' }
});
export const NFST_DOCUMENTS = Object.freeze(['PHOTO', 'DOB_PROOF', 'CATEGORY_CERTIFICATE', 'MARKSHEET', 'ADMISSION_LETTER']);

export function createWorld({ repository = createMemoryApplicationsRepository(), maxUploadBytes = 64 * 1024, insertAudit, loadReviewNotes, newId, loadProfile, purgeRelated } = {}) {
  const schemeRepository = createFixtureRepository();
  const schemes = createSchemesService({ repository: schemeRepository, now: () => new Date('2026-12-06T10:00:00.000Z') });
  const auditEvents = [];
  const appendAudit = createAuditWriter({ insert: insertAudit ?? (async (event) => { auditEvents.push(event); }) });
  const storage = createMemoryStorage();
  let clock = Date.parse('2026-12-06T10:00:00.000Z');
  const applications = createApplicationsModule({
    env: { uploadDir: 'not-used-with-memory-storage', maxUploadBytes },
    schemes, repository, storage, appendAudit, loadReviewNotes, newId, loadProfile, purgeRelated,
    now: () => new Date((clock += 1000))
  });
  const authenticate = (req, _res, next) => {
    const user = USERS[req.get('x-test-user')];
    if (!user) return next(createUnauthenticatedError());
    req.user = { ...user };
    return next();
  };
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());
  app.use('/api/v1', applications.router({ Router: express.Router, authenticate }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return { app, applications, storage, auditEvents, schemeRepository };
}

/** HTTP client acting as one synthetic user (or anonymous when user is undefined). */
export function as(app, user) {
  const agent = request(app);
  const who = (req) => (user ? req.set('x-test-user', user) : req);
  return {
    get: (path) => who(agent.get(`/api/v1${path}`)),
    post: (path, body) => who(agent.post(`/api/v1${path}`)).send(body),
    patch: (path, body) => who(agent.patch(`/api/v1${path}`)).send(body),
    delete: (path) => who(agent.delete(`/api/v1${path}`)),
    upload: (path, { documentType, targetDeficiencyId, file, filename = 'upload.png', contentType = 'image/png' } = {}) => {
      let req = who(agent.post(`/api/v1${path}`));
      if (documentType !== undefined) req = req.field('documentType', documentType);
      if (targetDeficiencyId !== undefined) req = req.field('targetDeficiencyId', targetDeficiencyId);
      if (file) req = req.attach('file', file, { filename, contentType });
      return req;
    }
  };
}

/** Creates an NFST draft, saves complete declared data and uploads every required document. */
export async function completeNfstDraft(client, { declared = NFST_DECLARED } = {}) {
  const created = await client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27' });
  if (created.status !== 201) throw new Error(`create failed: ${created.status} ${JSON.stringify(created.body)}`);
  const id = created.body.data.id;
  const saved = await client.patch(`/applications/${id}`, { expectedRevision: 1, declaredData: declared });
  if (saved.status !== 200) throw new Error(`save failed: ${saved.status} ${JSON.stringify(saved.body)}`);
  const documents = {};
  for (const type of NFST_DOCUMENTS) {
    const res = await client.upload(`/applications/${id}/documents`, { documentType: type, file: FILES.png(`${type} v1`) });
    if (res.status !== 201) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
    documents[type] = res.body.data.document.id;
  }
  const detail = (await client.get(`/applications/${id}`)).body.data;
  return { id, documents, revision: detail.revision, detail };
}
