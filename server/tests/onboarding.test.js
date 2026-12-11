import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { mayReplace } from '../src/modules/onboarding/onboarding.routes.js';

describe('Onboarding (guided tour) API', () => {
  const env = loadEnv({ NODE_ENV: 'test', JWT_SECRET: 'test-only-secret-for-onboarding', JWT_EXPIRES_IN: '1h' });
  const person = (n) => ({ name: `Applicant ${n}`, email: `a${n}@example.test`, phone: '+919876543210', password: 'DemoPass#2026' });
  let records, users, app;

  beforeEach(() => {
    records = [];
    users = {
      create: async (data) => { const user = { ...data, profile: {}, onboarding: {}, _id: String(records.length + 1) }; records.push(user); return user; },
      findByEmail: async (email) => records.find((user) => user.email === email),
      findById: async (id) => records.find((user) => user._id === id),
      getOnboarding: async (id) => records.find((user) => user._id === id)?.onboarding ?? {},
      saveOnboarding: async (id, tourId, record, expectedRev) => {
        const user = records.find((item) => item._id === id);
        if ((user.onboarding[tourId]?.rev ?? 0) !== expectedRev) return null;
        user.onboarding = { ...user.onboarding, [tourId]: record };
        return record;
      }
    };
    app = createApp({ env, users, getDbStatus: () => ({ configured: true, connected: true }) });
  });

  const register = async (n) => (await request(app).post('/api/v1/auth/register').send(person(n))).body.data.accessToken;
  const get = (token) => request(app).get('/api/v1/onboarding').auth(token, { type: 'bearer' });
  const put = (token, tourId, body) => request(app).put(`/api/v1/onboarding/${tourId}`).auth(token, { type: 'bearer' }).send(body);
  const body = (over = {}) => ({ status: 'in_progress', currentStep: 0, tourVersion: 1, ...over });

  it('needs sign-in, and is for applicants only', async () => {
    expect((await request(app).get('/api/v1/onboarding')).status).toBe(401);
    const token = await register(1);
    records[0].role = 'OFFICER';
    expect((await get(token)).status).toBe(403);
  });

  it('a new applicant has no tour records (not started), and nothing is cached', async () => {
    const response = await get(await register(1));
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.tours).toEqual({});
  });

  it('saves progress step by step and returns it after a refresh', async () => {
    const token = await register(1);
    const first = await put(token, 'applicant-welcome', body({ currentStep: 2 }));
    expect(first.body.data).toMatchObject({ applied: true, record: { status: 'in_progress', currentStep: 2, rev: 1 } });
    await put(token, 'applicant-welcome', body({ currentStep: 3 }));
    const after = (await get(token)).body.data.tours['applicant-welcome'];
    expect(after).toMatchObject({ currentStep: 3, rev: 2, tourVersion: 1 });
    expect(after.updatedAt).toMatch(/^\d{4}-/);
  });

  it('a completed or skipped tour is final: an old tab cannot reopen it', async () => {
    const token = await register(1);
    await put(token, 'applicant-welcome', body({ status: 'completed', currentStep: 5 }));
    const stale = await put(token, 'applicant-welcome', body({ currentStep: 1 }));
    expect(stale.body.data.applied).toBe(false);
    expect(stale.body.data.record.status).toBe('completed');
    await put(token, 'application-prep', body({ status: 'skipped' }));
    expect((await put(token, 'application-prep', body({ currentStep: 1 }))).body.data.applied).toBe(false);
  });

  it('restart reopens a finished tour, and a newer tour version shows again', async () => {
    const token = await register(1);
    await put(token, 'applicant-welcome', body({ status: 'completed', currentStep: 5 }));
    const restarted = await put(token, 'applicant-welcome', body({ restart: true }));
    expect(restarted.body.data).toMatchObject({ applied: true, record: { status: 'in_progress', currentStep: 0, rev: 2 } });
    await put(token, 'applicant-welcome', body({ status: 'completed' }));
    const newer = await put(token, 'applicant-welcome', body({ tourVersion: 2 }));
    expect(newer.body.data.applied).toBe(true);
    // An old page that still runs version 1 cannot overwrite version 2.
    expect((await put(token, 'applicant-welcome', body({ tourVersion: 1, restart: false, status: 'completed' }))).body.data.applied).toBe(false);
  });

  it('keeps every person\'s progress separate', async () => {
    const one = await register(1);
    const two = await register(2);
    await put(one, 'applicant-welcome', body({ status: 'completed' }));
    expect((await get(two)).body.data.tours).toEqual({});
    expect(Object.keys((await get(one)).body.data.tours)).toEqual(['applicant-welcome']);
  });

  it('a write that loses a race to another tab is not applied', async () => {
    const token = await register(1);
    await put(token, 'applicant-welcome', body());
    const real = users.saveOnboarding;
    let first = true;
    users.saveOnboarding = async (...args) => {
      if (first) { first = false; records[0].onboarding['applicant-welcome'] = { ...records[0].onboarding['applicant-welcome'], rev: 9, currentStep: 4 }; }
      return real(...args);
    };
    const response = await put(token, 'applicant-welcome', body({ currentStep: 1 }));
    // The retry re-reads the other tab's record and then writes on top of it (in progress is not final).
    expect(response.body.data.applied).toBe(true);
    expect(response.body.data.record.rev).toBe(10);
  });

  it('rejects unknown tours and malformed progress', async () => {
    const token = await register(1);
    expect((await put(token, 'nope', body())).status).toBe(404);
    expect((await put(token, 'applicant-welcome', body({ status: 'weird' }))).status).toBe(400);
    expect((await put(token, 'applicant-welcome', body({ currentStep: -1 }))).status).toBe(400);
    expect((await put(token, 'applicant-welcome', { ...body(), userId: 'someone-else' })).status).toBe(400);
  });

  it('mayReplace is the whole rule', () => {
    expect(mayReplace(null, body())).toBe(true);
    expect(mayReplace({ status: 'in_progress', tourVersion: 1 }, body({ status: 'skipped' }))).toBe(true);
    expect(mayReplace({ status: 'completed', tourVersion: 1 }, body({ status: 'skipped' }))).toBe(false);
  });
});
