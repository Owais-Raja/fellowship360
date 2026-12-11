import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { ERROR_CODES } from '../src/shared/enums.js';

describe('API starter health and error envelopes', () => {
  const testEnv = loadEnv({
    NODE_ENV: 'test',
    MONGODB_URI: '',
    AI_ENABLED: 'false',
    AI_PROVIDER: 'groq',
    AI_MODEL: '',
    AI_API_KEY: ''
  });

  const app = createApp({ env: testEnv });

  it('returns standard success envelope on GET /api/v1/health', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(response.body.meta.requestId).toBe(response.headers['x-request-id']);
    expect(response.body.data).toEqual({
      status: 'ok',
      service: 'tribalscholar-api',
      environment: 'test',
      db: {
        configured: false,
        connected: false
      },
      ai: {
        enabled: false,
        provider: 'groq',
        modelConfigured: false
      }
    });
  });

  it('returns structured 404 envelope for unknown routes', async () => {
    const response = await request(app)
      .get('/api/v1/does-not-exist')
      .set('x-request-id', 'req-test-1234');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: ERROR_CODES.NOT_FOUND,
        message: 'Endpoint not found'
      },
      meta: {
        requestId: 'req-test-1234'
      }
    });
  });

  it('returns 400 VALIDATION_ERROR on malformed JSON payload', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(response.body.meta.requestId).toBeTruthy();
  });

  it('returns 413 PAYLOAD_TOO_LARGE (not 500) when the JSON body exceeds the limit', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ filler: 'x'.repeat(1_100_000) }));

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe(ERROR_CODES.PAYLOAD_TOO_LARGE);
    expect(response.body.meta.requestId).toBeTruthy();
  });
});
