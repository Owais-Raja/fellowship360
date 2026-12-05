import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createSchemesController, getRequestId, schemesErrorHandler } from '../schemes.controller.js';
import { createSchemesService } from '../schemes.service.js';
import { createFixtureRepository } from '../schemes.repository.fixtures.js';
import { RuleValidationError, SchemeError } from '../schemes.errors.js';

function fakeRes() {
  return {
    statusCode: null, body: null, headers: {}, headersSent: false, locals: {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; this.headersSent = true; return this; },
    set(name, value) { this.headers[name] = value; return this; },
  };
}
const run = async (handler, req) => {
  const res = fakeRes();
  let forwarded;
  await handler(req, res, (err) => { forwarded = err; });
  return { res, forwarded };
};

const service = createSchemesService({ repository: createFixtureRepository(), now: () => new Date('2026-12-05T10:00:00.000Z') });
const controller = createSchemesController(service);

describe('controller', () => {
  it('wraps data in { data, meta: { requestId } }', async () => {
    const { res } = await run(controller.list, { requestId: 'req-1', params: {} });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.meta.requestId, 'req-1');
    assert.deepEqual(res.body.data.map((s) => s.code), ['NFST', 'NOS']);
  });

  it('passes route params and body to the service', async () => {
    const { res } = await run(controller.evaluate, {
      params: { code: 'NFST' },
      body: { cycleId: 'NFST-2026-27', inputs: { profile: { category: 'ST' } } },
    });
    assert.equal(res.body.data.schemeCode, 'NFST');
    assert.equal(res.body.data.outcome, 'UNKNOWN');
    assert.equal(typeof res.body.meta.requestId, 'string');
  });

  it('forwards errors to next instead of responding', async () => {
    const { res, forwarded } = await run(controller.get, { params: { code: 'NOPE' } });
    assert.equal(res.body, null);
    assert.ok(forwarded instanceof SchemeError);
    assert.equal(forwarded.status, 404);
  });

  it('getRequestId prefers the shared middleware value', () => {
    assert.equal(getRequestId({ requestId: 'a' }, {}), 'a');
    assert.equal(getRequestId({}, { locals: { requestId: 'b' } }), 'b');
    assert.match(getRequestId({}, {}), /^[0-9a-f-]{36}$/);
  });
});

describe('schemesErrorHandler', () => {
  const handle = (err) => {
    const res = fakeRes();
    let passed;
    schemesErrorHandler(err, { requestId: 'req-9' }, res, (e) => { passed = e; });
    return { res, passed };
  };

  it('maps SchemeError to the shared envelope with its status', () => {
    const { res } = handle(new SchemeError(400, 'VALIDATION_ERROR', 'Check the highlighted fields', { cycleId: 'Required' }));
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { error: { code: 'VALIDATION_ERROR', message: 'Check the highlighted fields', fields: { cycleId: 'Required' } }, meta: { requestId: 'req-9' } });
    assert.equal(res.headers['X-Request-Id'], 'req-9');
  });

  it('hides rule configuration details behind a generic 500', () => {
    const { res } = handle(new RuleValidationError([{ path: 'rules.all', message: 'empty groups are not allowed' }]));
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { error: { code: 'SCHEME_CONFIG_INVALID', message: 'Scheme configuration is unavailable' }, meta: { requestId: 'req-9' } });
    assert.doesNotMatch(JSON.stringify(res.body), /rules\.all|empty groups/);
  });

  it('passes unrelated errors to the shared error middleware', () => {
    const boom = new Error('db down');
    const { res, passed } = handle(boom);
    assert.equal(passed, boom);
    assert.equal(res.body, null);
  });
});

describe('cycle status-only update guard', async () => {
  const { isStatusOnlyUpdate } = await import('../schemes.models.js');
  it('allows status with the automatic updatedAt, and nothing else', () => {
    assert.equal(isStatusOnlyUpdate({ $set: { status: 'CLOSED' } }), true);
    assert.equal(isStatusOnlyUpdate({ $set: { status: 'CLOSED', updatedAt: new Date() } }), true);
    assert.equal(isStatusOnlyUpdate({ $set: { status: 'CLOSED' }, $setOnInsert: { createdAt: new Date() } }), true);
    assert.equal(isStatusOnlyUpdate({ $set: { status: 'CLOSED' }, $setOnInsert: { schemeVersion: 'demo-v2' } }), false);
    assert.equal(isStatusOnlyUpdate({ $set: { updatedAt: new Date() } }), false);
    assert.equal(isStatusOnlyUpdate({ $set: { status: 'CLOSED', schemeVersion: 'demo-v2' } }), false);
    assert.equal(isStatusOnlyUpdate({ $set: { status: 'CLOSED' }, $unset: { quota: 1 } }), false);
    assert.equal(isStatusOnlyUpdate({ status: 'CLOSED' }), false);
    assert.equal(isStatusOnlyUpdate([{ $set: { status: 'CLOSED' } }]), false);
  });
});
