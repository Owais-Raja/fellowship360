import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User, userRepository } from '../src/modules/auth/User.js';
import { demoUserInputs, seedDemoUsers } from '../src/modules/auth/seedUsers.js';
import { appendAudit, initializeAudit } from '../src/modules/audit/audit.js';

vi.mock('../src/modules/audit/audit.js', () => ({ appendAudit: vi.fn(), initializeAudit: vi.fn() }));

describe('user persistence and demo seeds (mocked transactions)', () => {
  const session = { testSession: true };
  const env = { seedOfficerPassword: 'SyntheticOfficer#2026', seedAdminPassword: 'SyntheticAdmin#2026' };
  beforeEach(() => {
    vi.spyOn(mongoose.connection, 'transaction').mockImplementation(async (work) => work(session));
    vi.spyOn(User, 'init').mockResolvedValue(User);
    vi.spyOn(bcrypt, 'hash').mockImplementation(async () => 'test-password-hash');
    appendAudit.mockReset();
    initializeAudit.mockReset();
  });
  afterEach(() => vi.restoreAllMocks());

  it('gives new users an empty profile and never selects password hashes by default', () => {
    const user = new User({ name: 'Synthetic', email: 'synthetic@example.test', passwordHash: 'hash' });
    expect(user.profile).toEqual({});
    expect(User.schema.path('passwordHash').options.select).toBe(false);
  });

  it('persists registration and its audit event within the same transaction', async () => {
    const data = { name: 'Synthetic', email: 'synthetic@example.test', passwordHash: 'hash', role: 'APPLICANT', status: 'ACTIVE' };
    const create = vi.spyOn(User, 'create').mockResolvedValue([{ ...data, _id: 'user-1' }]);
    await userRepository.create(data, { requestId: 'request-1' });
    expect(create).toHaveBeenCalledWith([data], { session });
    expect(appendAudit).toHaveBeenCalledWith(expect.objectContaining({ actorId: 'user-1', entityId: 'user-1', action: 'USER_REGISTERED', requestId: 'request-1' }), { session });
    expect(JSON.stringify(appendAudit.mock.calls)).not.toContain('passwordHash');
  });

  it('lets audit failures reject the registration transaction', async () => {
    vi.spyOn(User, 'create').mockResolvedValue([{ _id: 'user-1', role: 'APPLICANT' }]);
    appendAudit.mockRejectedValue(new Error('audit unavailable'));
    await expect(userRepository.create({})).rejects.toThrow('audit unavailable');
  });

  it('requires both local seed passwords and rejects truncation', () => {
    expect(() => demoUserInputs({})).toThrow();
    expect(() => demoUserInputs({ ...env, seedAdminPassword: 'short' })).toThrow();
    expect(() => demoUserInputs({ ...env, seedOfficerPassword: 'a'.repeat(73) })).toThrow();
  });

  it('creates only synthetic officer/admin accounts with hashed passwords and audit events', async () => {
    vi.spyOn(User, 'findOne').mockImplementation(() => ({ session: async () => null }));
    const create = vi.spyOn(User, 'create').mockImplementation(async ([data]) => [{ ...data, _id: data.role }]);
    expect(await seedDemoUsers(env)).toEqual({ created: 2, unchanged: 0 });
    expect(create.mock.calls.map(([[data]]) => data.role)).toEqual(['OFFICER', 'ADMIN']);
    for (const [[data], options] of create.mock.calls) {
      expect(data.email).toMatch(/@example\.test$/);
      expect(data.passwordHash).toBe('test-password-hash');
      expect(data.password).toBeUndefined();
      expect(options.session).toBe(session);
    }
    expect(appendAudit).toHaveBeenCalledTimes(2);
  });

  it('preserves existing privileged accounts and refuses to promote a registered applicant', async () => {
    const find = vi.spyOn(User, 'findOne').mockImplementation(({ email }) => ({ session: async () => ({ role: email.startsWith('officer') ? 'OFFICER' : 'ADMIN', status: 'ACTIVE' }) }));
    const create = vi.spyOn(User, 'create');
    expect(await seedDemoUsers(env)).toEqual({ created: 0, unchanged: 2 });
    expect(create).not.toHaveBeenCalled();
    expect(appendAudit).not.toHaveBeenCalled();
    find.mockImplementation(() => ({ session: async () => ({ role: 'APPLICANT', status: 'ACTIVE' }) }));
    await expect(seedDemoUsers(env)).rejects.toMatchObject({ statusCode: 409 });
    expect(create).not.toHaveBeenCalled();
  });
});
