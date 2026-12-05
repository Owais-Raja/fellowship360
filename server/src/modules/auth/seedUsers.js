import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from './User.js';
import { appendAudit, initializeAudit } from '../audit/audit.js';
import { createConflictError } from '../../shared/errors.js';

const seedPassword = z.string().min(12).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Maximum 72 UTF-8 bytes');
export function demoUserInputs(env) {
  return [
    { name: 'Demo Officer', email: 'officer.demo@example.test', role: 'OFFICER', password: seedPassword.parse(env.seedOfficerPassword) },
    { name: 'Demo Admin', email: 'admin.demo@example.test', role: 'ADMIN', password: seedPassword.parse(env.seedAdminPassword) }
  ];
}

export async function seedDemoUsers(env) {
  const inputs = demoUserInputs(env);
  await Promise.all([User.init(), initializeAudit()]);
  const prepared = await Promise.all(inputs.map(async ({ password, ...user }) => ({ ...user, passwordHash: await bcrypt.hash(password, 12), status: 'ACTIVE' })));
  return mongoose.connection.transaction(async (session) => {
    let created = 0;
    for (const data of prepared) {
      const existing = await User.findOne({ email: data.email }).session(session);
      if (existing) {
        if (existing.role !== data.role || existing.status !== 'ACTIVE') throw createConflictError('Demo account exists with a different role or status; seed will not overwrite it.');
        continue;
      }
      const [user] = await User.create([data], { session });
      await appendAudit({ actorId: 'demo-seed', actorRole: 'SYSTEM', entityType: 'USER', entityId: String(user._id), action: 'DEMO_USER_SEEDED', reasonCode: 'DEMO_SETUP', changedFields: ['name', 'email', 'role', 'status'] }, { session });
      created += 1;
    }
    return { created, unchanged: inputs.length - created };
  });
}
