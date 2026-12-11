import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { requireRoles } from '../src/modules/auth/auth.js';

describe('Authentication API', () => {
  const env = loadEnv({ NODE_ENV: 'test', JWT_SECRET: 'test-only-secret-for-auth', JWT_EXPIRES_IN: '1h' });
  let records, users, app;
  const input = { name: 'Demo Applicant', email: 'applicant@example.test', phone: '9876543210', password: 'DemoPass#2026' };
  beforeEach(() => {
    records = [];
    users = {
      create: vi.fn(async (data) => {
        if (records.some((user) => user.email === data.email)) throw Object.assign(new Error('duplicate'), { code: 11000 });
        const user = { ...data, _id: String(records.length + 1) };
        records.push(user);
        return user;
      }),
      findByEmail: async (email) => records.find((user) => user.email === email),
      findById: async (id) => records.find((user) => user._id === id)
    };
    app = createApp({ env, users, getDbStatus: () => ({ configured: true, connected: true }) });
  });

  it('registers only applicants, hashes passwords, normalizes emails and returns a usable session', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({ ...input, email: ' Applicant@Example.test ', role: 'ADMIN', status: 'DISABLED' });
    expect(response.status).toBe(201);
    expect(response.body.data.user).toEqual({ id: '1', name: input.name, email: input.email, phone: input.phone, role: 'APPLICANT' });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(await bcrypt.compare(input.password, records[0].passwordHash)).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain('password');
    const me = await request(app).get('/api/v1/auth/me').auth(response.body.data.accessToken, { type: 'bearer' });
    expect(me.status).toBe(200);
    expect(me.body.data).toEqual(response.body.data.user);
  });

  it('rejects duplicate normalized emails', async () => {
    await request(app).post('/api/v1/auth/register').send(input);
    const response = await request(app).post('/api/v1/auth/register').send({ ...input, email: input.email.toUpperCase() });
    expect(response.status).toBe(409);
  });

  it('validates required fields and rejects passwords bcrypt would truncate', async () => {
    for (const body of [{}, { ...input, password: 'short' }, { ...input, password: 'é'.repeat(37) }]) {
      const response = await request(app).post('/api/v1/auth/register').send(body);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(users.create).not.toHaveBeenCalled();
  });

  it('logs in and returns the same error for incorrect credentials and disabled users', async () => {
    await request(app).post('/api/v1/auth/register').send(input);
    expect((await request(app).post('/api/v1/auth/login').send(input)).status).toBe(200);
    const wrong = await request(app).post('/api/v1/auth/login').send({ ...input, password: 'wrong' });
    const missing = await request(app).post('/api/v1/auth/login').send({ ...input, email: 'missing@example.test' });
    records[0].status = 'DISABLED';
    const disabled = await request(app).post('/api/v1/auth/login').send(input);
    for (const result of [wrong, missing, disabled]) {
      expect(result.status).toBe(401);
      expect(result.body.error).toEqual(wrong.body.error);
    }
  });

  it('rejects missing, invalid and expired tokens, and rechecks account status', async () => {
    const response = await request(app).post('/api/v1/auth/register').send(input);
    const expired = jwt.sign({}, env.jwtSecret, { subject: '1', expiresIn: -1 });
    for (const token of ['', 'bad-token', expired]) {
      expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(401);
    }
    records[0].status = 'DISABLED';
    expect((await request(app).get('/api/v1/auth/me').auth(response.body.data.accessToken, { type: 'bearer' })).status).toBe(401);
  });

  it('returns a clear unavailable response without a connected database', async () => {
    const offline = createApp({ env, users, getDbStatus: () => ({ connected: false }) });
    const response = await request(offline).post('/api/v1/auth/register').send(input);
    expect(response.status).toBe(503);
    expect(users.create).not.toHaveBeenCalled();
  });

  it('enforces role checks', () => {
    const guard = requireRoles('OFFICER', 'ADMIN');
    const next = vi.fn();
    guard({}, {}, next);
    expect(next.mock.lastCall[0].statusCode).toBe(401);
    guard({ user: { role: 'APPLICANT' } }, {}, next);
    expect(next.mock.lastCall[0].statusCode).toBe(403);
    guard({ user: { role: 'OFFICER' } }, {}, next);
    expect(next.mock.lastCall).toEqual([]);
  });

  it('does not accept a password with an appended suffix beyond the bcrypt limit', async () => {
    const password = 'a'.repeat(72);
    await request(app).post('/api/v1/auth/register').send({ ...input, password });
    const response = await request(app).post('/api/v1/auth/login').send({ ...input, password: `${password}extra` });
    expect(response.status).toBe(401);
  });

  it('does not issue sessions with the example JWT secret', async () => {
    const unconfigured = createApp({ env: { ...env, jwtSecret: 'replace-with-local-dev-secret-at-least-32-chars' }, users, getDbStatus: () => ({ connected: true }) });
    expect((await request(unconfigured).post('/api/v1/auth/register').send(input)).status).toBe(503);
    expect(users.create).not.toHaveBeenCalled();
  });

  it('defaults session tokens to at least a 2-day lifetime', async () => {
    const defaultEnv = loadEnv({ NODE_ENV: 'test', JWT_SECRET: 'test-only-secret-for-auth', JWT_EXPIRES_IN: '' });
    expect(defaultEnv.jwtExpiresIn).toBe('2d');
    const defaultApp = createApp({ env: defaultEnv, users, getDbStatus: () => ({ connected: true }) });
    const response = await request(defaultApp).post('/api/v1/auth/register').send(input);
    const decoded = jwt.decode(response.body.data.accessToken);
    expect(decoded.exp - decoded.iat).toBe(2 * 24 * 60 * 60);
  });
});
