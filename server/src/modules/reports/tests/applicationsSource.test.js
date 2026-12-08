// M6 D4 — the real record source. The demo seed is installed into Member 2's real
// (in-memory) repository, then the REAL dashboard routes answer over HTTP using
// the lead's real JWT authentication. No synthetic scenario source is involved.
import { describe, expect, it } from 'vitest';
import express, { Router } from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { readFileSync } from 'node:fs';
import { createAuth } from '../../auth/auth.js';
import { requestIdMiddleware } from '../../../middleware/requestId.js';
import { errorHandler } from '../../../middleware/errorHandler.js';
import { createMemoryApplicationsRepository, createMemoryStorage } from '../../applications/index.js';
import { createFixtureRepository, createSchemesService } from '../../schemes/index.js';
import { DEMO_SCENARIOS } from '../../demo/scenarios.js';
import { loadSyntheticFiles } from '../../demo/syntheticFiles.js';
import { seedDemoApplications } from '../../demo/seedApplications.js';
import { createDashboardRouter } from '../dashboard.routes.js';
import { createApplicationsDashboardSource } from '../sources/applicationsSource.js';

const DB = 'tribalscholar_dev_member5';
const examples = JSON.parse(readFileSync(new URL('../fixtures/dashboard-examples.json', import.meta.url), 'utf8'));
const officerExample = examples['GET /dashboard/officer'].response200.data;
const applicantExample = examples['GET /dashboard/applicant'].response200.data;

const env = { nodeEnv: 'test', jwtSecret: 'synthetic-dashboard-secret-at-least-32-characters', jwtExpiresIn: '1h' };
const userIdOf = (email) => `user-${email.split('@')[0]}`;
const ROLE_OF = { 'officer-1': 'OFFICER', 'admin-1': 'ADMIN' };
const authUsers = {
  findById: async (id) => {
    const role = ROLE_OF[id] ?? (id.startsWith('user-') ? 'APPLICANT' : null);
    return role ? { _id: id, role, status: 'ACTIVE' } : null;
  }
};

async function seededApp() {
  const repository = createMemoryApplicationsRepository();
  let manifest = null;
  await seedDemoApplications({
    databaseName: DB, confirmDb: DB, repository, storage: createMemoryStorage(),
    schemes: createSchemesService({ repository: createFixtureRepository(), now: () => new Date('2026-12-06T10:00:00.000Z') }),
    users: { officerId: async () => 'officer-1', applicantId: async (email) => userIdOf(email) },
    files: await loadSyntheticFiles(),
    manifest: { read: async () => manifest, write: async (data) => { manifest = data; } },
    now: () => new Date('2026-12-06T10:00:00.000Z')
  });
  const app = express();
  app.use(requestIdMiddleware);
  const auth = createAuth({ env, users: authUsers, getDbStatus: () => ({ connected: true }) });
  app.use('/api/v1', createDashboardRouter({
    Router, requireAuth: auth.authenticate, source: createApplicationsDashboardSource(repository),
    now: () => new Date(officerExample.generatedAt)
  }));
  app.use(errorHandler);
  const get = (path, userId) => request(app).get(`/api/v1${path}`).set('Authorization', `Bearer ${jwt.sign({}, env.jwtSecret, { subject: userId })}`);
  return { repository, get };
}

const withoutIds = (applications) => applications.map((application) => ({ ...application, applicationId: undefined }));

describe('dashboard routes on the real record source', () => {
  it('officer counts from the stored records equal the published example', async () => {
    const { get } = await seededApp();
    const res = await get('/dashboard/officer', 'officer-1').expect(200);
    expect(res.body.data).toEqual(officerExample);
  });

  it('an admin sees the same counts', async () => {
    const { get } = await seededApp();
    expect((await get('/dashboard/officer', 'admin-1').expect(200)).body.data).toEqual(officerExample);
  });

  it('counts only submitted cases: the drafts are not counted', async () => {
    const { get } = await seededApp();
    const drafts = DEMO_SCENARIOS.filter((s) => s.status === 'DRAFT').length;
    expect(drafts).toBeGreaterThan(0);
    const { body } = await get('/dashboard/officer', 'officer-1').expect(200);
    expect(Object.values(body.data.byStatus).reduce((a, b) => a + b, 0)).toBe(DEMO_SCENARIOS.length - drafts);
    expect(body.data.byStatus.DRAFT).toBeUndefined();
  });

  it('applicant C sees only their own application, matching the published example', async () => {
    const { get } = await seededApp();
    const res = await get('/dashboard/applicant', userIdOf('applicant.c@example.test')).expect(200);
    expect(res.body.data.applications).toHaveLength(1);
    expect(withoutIds(res.body.data.applications)).toEqual(withoutIds(applicantExample.applications));
  });

  it('an applicant sees their own draft, and nobody else sees it', async () => {
    const { get } = await seededApp();
    const draft = DEMO_SCENARIOS.find((s) => s.status === 'DRAFT');
    const mine = await get('/dashboard/applicant', userIdOf(draft.applicant)).expect(200);
    expect(mine.body.data.applications.map((a) => a.status)).toEqual(['DRAFT']);
    const other = await get('/dashboard/applicant', userIdOf('applicant.c@example.test')).expect(200);
    expect(other.body.data.applications.every((a) => a.status !== 'DRAFT')).toBe(true);
  });

  it('an applicant cannot open the officer dashboard', async () => {
    const { get } = await seededApp();
    await get('/dashboard/officer', userIdOf('applicant.c@example.test')).expect(403);
  });

  it('a replaced document counts by its current version only', async () => {
    const { repository } = await seededApp();
    const source = createApplicationsDashboardSource(repository);
    const resubmitted = DEMO_SCENARIOS.find((s) => s.id === 'nfst-d-resubmitted');
    const [record] = await source.listApplicantRecords(userIdOf(resubmitted.applicant));
    const documents = await repository.listDocuments(record.applicationId);
    expect(record.currentDocuments).toHaveLength(documents.length);
    const marksheet = documents.find((d) => d.type === 'MARKSHEET');
    expect(marksheet.versions.length).toBeGreaterThan(1);
    const current = marksheet.versions.find((v) => v.version === marksheet.currentVersion).verificationStatus;
    expect(record.currentDocuments.filter((d) => d.verificationStatus === current).length).toBeGreaterThan(0);
  });
});
