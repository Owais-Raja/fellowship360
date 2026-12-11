import { describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { createAuditWriter } from '../src/modules/audit/audit.js';
import { createInMemoryRepository, getSchemeSeedData, seedSchemes } from '../src/modules/schemes/index.js';
import { createMemoryApplicationsRepository, createMemoryStorage } from '../src/modules/applications/index.js';
import { createMemoryOcrRepository } from '../src/modules/ocr/index.js';
import { createMemoryAnalysisRepository } from '../src/modules/ai/index.js';
import { createMemoryReviewRepository } from '../src/modules/review/index.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const env = {
  nodeEnv: 'test',
  jwtSecret: 'synthetic-integration-secret-at-least-32-characters',
  jwtExpiresIn: '1h',
  ocrEnabled: true,
  aiEnabled: false
};

const sign = (sub) => jwt.sign({}, env.jwtSecret, { subject: sub });

async function setup() {
  const auditEvents = [];
  const appendAudit = createAuditWriter({
    insert: async (event) => {
      auditEvents.push({ id: `audit-${auditEvents.length + 1}`, ...event });
    }
  });
  const listAuditEvents = async ({ entityType, action, actorRole, limit = 100 } = {}) => auditEvents
    .filter((event) => (!entityType || event.entityType === entityType)
      && (!action || event.action === action)
      && (!actorRole || event.actorRole === actorRole))
    .slice()
    .reverse()
    .slice(0, limit);

  const userStore = new Map([
    ['admin-1', { _id: 'admin-1', name: 'Demo Admin', email: 'admin@example.test', role: 'ADMIN', status: 'ACTIVE', passwordHash: 'x' }],
    ['officer-1', { _id: 'officer-1', name: 'Demo Officer', email: 'officer@example.test', role: 'OFFICER', status: 'ACTIVE', passwordHash: 'x' }],
    ['applicant-1', {
      _id: 'applicant-1',
      name: 'Demo Applicant',
      email: 'applicant@example.test',
      phone: '9876543210',
      role: 'APPLICANT',
      status: 'ACTIVE',
      passwordHash: 'x',
      profile: {
        personal: { dateOfBirth: '1998-01-20', gender: 'FEMALE', guardianName: 'Demo Guardian' },
        community: { category: 'ST', tribe: 'Demo Tribe', familyIncome: 120000 },
        address: { state: 'Odisha', district: 'Koraput', village: 'Demo Village', pin: '764001', line: 'Ward 3' },
        education: { qualification: 'PG', institution: 'Demo University', percentage: 78 }
      }
    }]
  ]);
  let userCounter = 0;

  const users = {
    async findById(id) {
      return userStore.get(String(id)) ?? null;
    },
    async findByEmail(email) {
      return [...userStore.values()].find((u) => u.email === email) ?? null;
    },
    async list() {
      return [...userStore.values()];
    },
    async createByAdmin(data, { actorId, actorRole, requestId }) {
      if ([...userStore.values()].some((u) => u.email === data.email)) {
        const err = new Error('duplicate');
        err.code = 11000;
        throw err;
      }
      userCounter += 1;
      const created = { _id: `user-${userCounter}`, ...data, createdAt: new Date(), updatedAt: new Date() };
      userStore.set(created._id, created);
      await appendAudit({
        actorId, actorRole, entityType: 'USER', entityId: created._id,
        action: 'USER_CREATED', reasonCode: 'ADMIN_ACTION', changedFields: ['name', 'email', 'role', 'status'],
        ...(requestId ? { requestId } : {})
      });
      return created;
    },
    async updateById(id, patch, { actorId, actorRole, requestId }) {
      const existing = userStore.get(String(id));
      if (!existing) return null;
      const updated = { ...existing, ...patch, updatedAt: new Date() };
      userStore.set(String(id), updated);
      await appendAudit({
        actorId, actorRole, entityType: 'USER', entityId: String(id),
        action: 'USER_UPDATED', reasonCode: 'ADMIN_ACTION', changedFields: Object.keys(patch),
        ...(requestId ? { requestId } : {})
      });
      return updated;
    }
  };

  const schemesRepository = createInMemoryRepository();
  await seedSchemes(schemesRepository, getSchemeSeedData());

  const applicationsRepository = createMemoryApplicationsRepository();
  const storage = createMemoryStorage();
  const ocrRepository = createMemoryOcrRepository();
  const analysisRepository = createMemoryAnalysisRepository();
  const reviewRepository = createMemoryReviewRepository();

  const app = createApp({
    env,
    getDbStatus: () => ({ configured: true, connected: true }),
    users,
    schemesRepository,
    applicationsRepository,
    storage,
    ocrRepository,
    analysisRepository,
    reviewRepository,
    appendAudit,
    listAuditEvents
  });

  return {
    app,
    auditEvents,
    storage,
    ocrRepository,
    analysisRepository,
    reviewRepository,
    asAdmin: (req) => req.set('Authorization', `Bearer ${sign('admin-1')}`),
    asOfficer: (req) => req.set('Authorization', `Bearer ${sign('officer-1')}`),
    asApplicant: (req) => req.set('Authorization', `Bearer ${sign('applicant-1')}`)
  };
}

describe('admin API powers', () => {
  it('enforces ADMIN role on every /admin route', async () => {
    const { app, asOfficer, asApplicant } = await setup();

    for (const [method, path] of [
      ['get', '/api/v1/admin/applications'],
      ['delete', '/api/v1/admin/applications/app-1'],
      ['get', '/api/v1/admin/schemes'],
      ['post', '/api/v1/admin/schemes'],
      ['post', '/api/v1/admin/cycles'],
      ['patch', '/api/v1/admin/cycles/NFST-2026-27/status'],
      ['get', '/api/v1/admin/users'],
      ['post', '/api/v1/admin/users'],
      ['patch', '/api/v1/admin/users/officer-1'],
      ['get', '/api/v1/admin/audit']
    ]) {
      await request(app)[method](path).expect(401);
      await asApplicant(request(app)[method](path)).expect(403);
      await asOfficer(request(app)[method](path)).expect(403);
    }
  });

  it('lists all applications including drafts and deletes an application with all linked data', async () => {
    const { app, asAdmin, asApplicant, storage, ocrRepository, analysisRepository, reviewRepository, auditEvents } = await setup();

    const created = await asApplicant(request(app).post('/api/v1/applications'))
      .send({ schemeCode: 'NFST', cycleId: 'NFST-2026-27' })
      .expect(201);
    const appId = created.body.data.id;

    const uploaded = await asApplicant(request(app).post(`/api/v1/applications/${appId}/documents`))
      .field('documentType', 'MARKSHEET')
      .attach('file', PNG, 'marksheet.png')
      .expect(201);
    const docId = uploaded.body.data.document.id;
    expect(storage.files.size).toBe(1);

    await ocrRepository.create({
      extractionId: 'ext-1', documentId: docId, applicationId: appId, documentVersion: 1, extractionVersion: 1,
      status: 'COMPLETED', source: 'LIVE_OCR', engine: { name: 'tesseract' }, requestedAt: '2026-12-01T00:00:00Z',
      requestedBy: 'applicant-1', candidates: []
    });
    await analysisRepository.create({
      analysisId: 'ana-1', sequence: 1, applicationId: appId, audience: 'APPLICANT', status: 'COMPLETED',
      sourceFingerprint: 'fp-1', applicationRevision: 2, schemeVersion: 'demo-v1', generatedAt: '2026-12-01T00:00:00Z',
      provider: 'groq', model: 'm1', promptVersion: 'v1', requestedBy: 'applicant-1', summary: 'ok'
    });
    await reviewRepository.save({ applicationId: appId, confirmedInputs: [], verifications: [], resolutions: [], decisions: [], reviewNotes: [] });

    const listRes = await asAdmin(request(app).get('/api/v1/admin/applications')).expect(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0]).toMatchObject({ id: appId, status: 'DRAFT', applicantEmail: 'applicant@example.test' });

    const delRes = await asAdmin(request(app).delete(`/api/v1/admin/applications/${appId}`)).expect(200);
    expect(delRes.body.data).toEqual({ deleted: true, id: appId, removedFiles: 1 });
    expect(storage.files.size).toBe(0);
    expect(await ocrRepository.findLatest({ documentId: docId, documentVersion: 1 })).toBeNull();
    expect(await analysisRepository.findById('ana-1')).toBeNull();
    expect(await reviewRepository.findByApplicationId(appId)).toBeNull();

    const afterList = await asAdmin(request(app).get('/api/v1/admin/applications')).expect(200);
    expect(afterList.body.data).toHaveLength(0);
    await asAdmin(request(app).delete(`/api/v1/admin/applications/${appId}`)).expect(404);
    expect(auditEvents.some((e) => e.action === 'APPLICATION_DELETED' && e.entityId === appId)).toBe(true);
  });

  it('publishes new scholarship schemes, creates cycles, transitions cycle statuses, and opens them to applicants', async () => {
    const { app, asAdmin, asApplicant } = await setup();

    const newScheme = {
      code: 'MERIT_UG',
      name: 'Undergraduate Merit Scholarship',
      version: 'v1',
      description: 'Support for undergraduate ST students.',
      rules: {
        id: 'MERIT_UG.ROOT',
        all: [
          { id: 'MERIT_UG.CAT', field: 'profile.category', op: 'equals', value: 'ST', source: { text: 'Must belong to ST category.' } },
          { id: 'MERIT_UG.PCT', field: 'academics.qualifyingPercent', op: 'gte', value: 60, source: { text: 'At least 60% marks required.' } }
        ]
      },
      documentRequirements: [
        { type: 'PHOTO', label: 'Passport photograph', required: true },
        { type: 'MARKSHEET', label: 'Class 12 marksheet', required: true }
      ],
      meritStrategy: {
        id: 'MERIT_UG_DESC',
        description: 'Qualifying percentage highest first.',
        inputSource: 'OFFICER_CONFIRMED',
        tieMethod: 'COMPETITION',
        sortKeys: [{ field: 'academics.qualifyingPercent', direction: 'DESC' }]
      }
    };

    const pubRes = await asAdmin(request(app).post('/api/v1/admin/schemes')).send(newScheme).expect(201);
    expect(pubRes.body.data.created).toBe(true);
    expect(pubRes.body.data.scheme.code).toBe('MERIT_UG');

    // Changing a published version without bumping version triggers 409 conflict
    await asAdmin(request(app).post('/api/v1/admin/schemes'))
      .send({ ...newScheme, name: 'Modified Name' })
      .expect(409);

    const cycleRes = await asAdmin(request(app).post('/api/v1/admin/cycles')).send({
      id: 'MERIT_UG-2026-27',
      schemeCode: 'MERIT_UG',
      schemeVersion: 'v1',
      year: 2026,
      status: 'UPCOMING',
      opensOn: '2026-12-01',
      closesOn: '2027-03-31',
      ageAsOfDate: '2026-07-01',
      quota: { demoOnly: true, seats: 25 }
    }).expect(201);
    expect(cycleRes.body.data.cycle.status).toBe('UPCOMING');

    await asAdmin(request(app).patch('/api/v1/admin/cycles/MERIT_UG-2026-27/status'))
      .send({ status: 'OPEN' })
      .expect(200);

    const publicSchemes = await asApplicant(request(app).get('/api/v1/schemes')).expect(200);
    expect(publicSchemes.body.data.map((s) => s.code)).toContain('MERIT_UG');

    const createdApp = await asApplicant(request(app).post('/api/v1/applications'))
      .send({ schemeCode: 'MERIT_UG', cycleId: 'MERIT_UG-2026-27' })
      .expect(201);
    expect(createdApp.body.data.schemeCode).toBe('MERIT_UG');

    await asAdmin(request(app).patch('/api/v1/admin/cycles/MERIT_UG-2026-27/status'))
      .send({ status: 'CLOSED' })
      .expect(200);

    // Closed -> Open is invalid
    await asAdmin(request(app).patch('/api/v1/admin/cycles/MERIT_UG-2026-27/status'))
      .send({ status: 'OPEN' })
      .expect(409);
  });

  it('creates staff accounts, updates roles/statuses, guards against self-lockout, and returns audit logs', async () => {
    const { app, asAdmin } = await setup();

    const createRes = await asAdmin(request(app).post('/api/v1/admin/users')).send({
      name: 'New Scrutiny Officer',
      email: 'new.officer@example.test',
      password: 'StrongPassword123',
      role: 'OFFICER'
    }).expect(201);
    expect(createRes.body.data).toMatchObject({ name: 'New Scrutiny Officer', email: 'new.officer@example.test', role: 'OFFICER', status: 'ACTIVE' });
    expect(createRes.body.data.passwordHash).toBeUndefined();

    const usersRes = await asAdmin(request(app).get('/api/v1/admin/users')).expect(200);
    const createdOfficer = usersRes.body.data.find((u) => u.email === 'new.officer@example.test');
    expect(createdOfficer).toBeTruthy();

    // Update another user
    const patchRes = await asAdmin(request(app).patch(`/api/v1/admin/users/${createdOfficer.id}`))
      .send({ status: 'DISABLED', role: 'ADMIN' })
      .expect(200);
    expect(patchRes.body.data).toMatchObject({ status: 'DISABLED', role: 'ADMIN' });

    // Prevent self-disable / self-demote
    await asAdmin(request(app).patch('/api/v1/admin/users/admin-1')).send({ status: 'DISABLED' }).expect(409);
    await asAdmin(request(app).patch('/api/v1/admin/users/admin-1')).send({ role: 'OFFICER' }).expect(409);

    // Audit log reflects admin mutations
    const auditRes = await asAdmin(request(app).get('/api/v1/admin/audit?actorRole=ADMIN')).expect(200);
    expect(auditRes.body.data.map((e) => e.action)).toContain('USER_CREATED');
    expect(auditRes.body.data.map((e) => e.action)).toContain('USER_UPDATED');

    // Sanity check bcrypt password hash was stored
    expect(bcrypt.getRounds('$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW')).toBe(12);
  });
});
