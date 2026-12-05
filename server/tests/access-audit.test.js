import { describe, expect, it, vi } from 'vitest';
import { assertEntityAccess, requireEntityAccess } from '../src/modules/auth/access.js';
import { createAuditWriter } from '../src/modules/audit/audit.js';

describe('entity access interface', () => {
  it('allows an applicant only their own entities and opts reviewers in explicitly', () => {
    expect(() => assertEntityAccess({ user: { id: 'a', role: 'APPLICANT' }, ownerId: 'a' })).not.toThrow();
    expect(() => assertEntityAccess({ user: { id: 'a', role: 'APPLICANT' }, ownerId: 'b' })).toThrow();
    expect(() => assertEntityAccess({ user: { id: 'a', role: 'APPLICANT' } })).toThrow();
    for (const role of ['OFFICER', 'ADMIN']) {
      expect(() => assertEntityAccess({ user: { id: 'o', role }, ownerId: 'a' })).toThrow();
      expect(() => assertEntityAccess({ user: { id: 'o', role }, ownerId: 'a', allowReviewers: true })).not.toThrow();
    }
    expect(() => assertEntityAccess({ ownerId: 'a' })).toThrow();
  });

  it('uses the loaded owner and never the caller-supplied owner ID', async () => {
    const entity = { applicantId: 'b' };
    const middleware = requireEntityAccess({ loadEntity: async () => entity, ownerOf: (value) => value.applicantId });
    const res = { locals: {} };
    const error = await new Promise((resolve) => middleware({ user: { id: 'a', role: 'APPLICANT' }, body: { applicantId: 'a' } }, res, resolve));
    expect(error.statusCode).toBe(403);
    expect(res.locals.authorizedEntity).toBeUndefined();
  });
});

describe('safe audit writer', () => {
  const event = { actorId: 'a', actorRole: 'APPLICANT', entityType: 'USER', entityId: 'a', action: 'USER_REGISTERED', changedFields: ['email'], reasonCode: 'SELF_REGISTRATION' };
  it('stores safe metadata and propagates the transaction session', async () => {
    const insert = vi.fn();
    const now = new Date('2026-12-05T10:00:00Z');
    const session = {};
    await createAuditWriter({ insert, now: () => now })(event, { session });
    expect(insert).toHaveBeenCalledWith({ ...event, occurredAt: now }, { session });
  });
  it('rejects arbitrary payloads, secrets and document contents', async () => {
    const insert = vi.fn();
    const append = createAuditWriter({ insert });
    for (const extra of [{ password: 'secret' }, { accessToken: 'token' }, { document: 'full document' }, { changes: { email: 'private@example.test' } }, { changedFields: ['passwordHash'] }]) {
      await expect(append({ ...event, ...extra })).rejects.toThrow();
    }
    expect(insert).not.toHaveBeenCalled();
  });
  it('propagates storage failure so a caller transaction cannot report success', async () => {
    await expect(createAuditWriter({ insert: async () => { throw new Error('storage unavailable'); } })(event)).rejects.toThrow('storage unavailable');
  });
});
