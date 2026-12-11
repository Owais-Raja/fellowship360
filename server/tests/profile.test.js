import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

describe('Profile API', () => {
  const env = loadEnv({ NODE_ENV: 'test', JWT_SECRET: 'test-only-secret-for-profile', JWT_EXPIRES_IN: '1h' });
  const input = { name: 'Demo Applicant', email: 'applicant@example.test', phone: '+91 98765 43210', password: 'DemoPass#2026' };
  const address = { state: 'Odisha', district: 'Koraput', village: 'Synthetic Village', pin: '764001', line: 'Ward 3' };
  let records, users, app, token;

  beforeEach(async () => {
    records = [];
    users = {
      create: async (data) => { const user = { ...data, profile: {}, _id: String(records.length + 1) }; records.push(user); return user; },
      findByEmail: async (email) => records.find((user) => user.email === email),
      findById: async (id) => records.find((user) => user._id === id),
      updateProfile: async (id, patch) => {
        const user = records.find((item) => item._id === id);
        const { name, phone, ...sections } = patch;
        if (name !== undefined) user.name = name;
        if (phone !== undefined) user.phone = phone;
        user.profile = { ...user.profile, ...sections };
        return user;
      }
    };
    app = createApp({ env, users, getDbStatus: () => ({ configured: true, connected: true }) });
    token = (await request(app).post('/api/v1/auth/register').send(input)).body.data.accessToken;
  });

  const get = () => request(app).get('/api/v1/profile').auth(token, { type: 'bearer' });
  const patch = (body) => request(app).patch('/api/v1/profile').auth(token, { type: 'bearer' }).send(body);

  it('registration needs a phone number and stores it cleaned', async () => {
    expect(records[0].phone).toBe('+919876543210');
    const missing = await request(app).post('/api/v1/auth/register').send({ ...input, email: 'other@example.test', phone: undefined });
    expect(missing.status).toBe(400);
    const bad = await request(app).post('/api/v1/auth/register').send({ ...input, email: 'other@example.test', phone: '123' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields.phone).toBeTruthy();
  });

  it('a new account has an empty profile that is not yet ready to apply', async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.contact).toEqual({ name: 'Demo Applicant', email: input.email, phone: '+919876543210' });
    expect(response.body.data.completeness).toMatchObject({ complete: false, requiredDone: 1, requiredTotal: 5 });
  });

  it('saves a whole section and reports the progress', async () => {
    const response = await patch({ address });
    expect(response.status).toBe(200);
    expect(response.body.data.address.pin).toBe('764001');
    expect(response.body.data.completeness.requiredDone).toBe(2);
    expect((await get()).body.data.address.village).toBe('Synthetic Village');
  });

  it('returns field errors keyed by section.field and saves nothing', async () => {
    const response = await patch({ address: { ...address, pin: '1' } });
    expect(response.status).toBe(400);
    expect(response.body.error.fields['address.pin']).toBeTruthy();
    expect(records[0].profile.address).toBeUndefined();
  });

  it('rejects unknown keys such as role or status', async () => {
    expect((await patch({ role: 'ADMIN' })).status).toBe(400);
    expect(records[0].role).toBe('APPLICANT');
  });

  it('requires sign-in, and officers have no profile', async () => {
    expect((await request(app).get('/api/v1/profile')).status).toBe(401);
    records.push({ _id: '9', name: 'Officer', email: 'o@example.test', role: 'OFFICER', status: 'ACTIVE', passwordHash: 'x', profile: {} });
    const jwt = (await import('jsonwebtoken')).default;
    const officerToken = jwt.sign({}, env.jwtSecret, { subject: '9', expiresIn: '1h' });
    expect((await request(app).get('/api/v1/profile').auth(officerToken, { type: 'bearer' })).status).toBe(403);
  });
});
