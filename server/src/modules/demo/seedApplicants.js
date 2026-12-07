// M6 D3 — demo applicant logins and the officer lookup for the seed.
//
// Uses the lead's User model and audit writer read-only: nothing in the auth
// module is changed. The applicant password is passed in (the lead decides which
// environment variable carries it), checked with the same rules as the demo
// officer/admin passwords, and stored only as a bcrypt hash.
import bcrypt from 'bcryptjs';

const DEMO_OFFICER_EMAIL = 'officer.demo@example.test';

/** "applicant.b@example.test" -> "Synthetic Applicant B". */
export function applicantNameFromEmail(email) {
  const letter = email.split('@')[0].split('.').at(-1).toUpperCase();
  return `Synthetic Applicant ${letter}`;
}

export function assertSeedPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('The demo applicant password must be 12 to 72 bytes long.');
  }
}

/**
 * @param {object} deps
 * @param {import('mongoose').Model} deps.User  the auth User model
 * @param {import('mongoose').Connection} deps.connection  used for the transaction
 * @param {Function} deps.appendAudit  the shared audit writer
 * @param {string} deps.applicantPassword
 */
export function createMongooseDemoUsers({ User, connection, appendAudit, applicantPassword }) {
  assertSeedPassword(applicantPassword);
  const ids = new Map();
  let passwordHash;

  return {
    async officerId() {
      const officer = await User.findOne({ email: DEMO_OFFICER_EMAIL, role: 'OFFICER', status: 'ACTIVE' });
      if (!officer) throw new Error('Demo officer not found. Run the base seed (npm run seed) before seeding applications.');
      return String(officer._id);
    },

    async applicantId(email) {
      if (ids.has(email)) return ids.get(email);
      const existing = await User.findOne({ email });
      if (existing) {
        if (existing.role !== 'APPLICANT' || existing.status !== 'ACTIVE') {
          throw new Error(`${email} exists with a different role or status; the seed will not change it.`);
        }
        ids.set(email, String(existing._id));
        return ids.get(email);
      }
      passwordHash ??= await bcrypt.hash(applicantPassword, 12);
      const id = await connection.transaction(async (session) => {
        const [user] = await User.create([{ name: applicantNameFromEmail(email), email, role: 'APPLICANT', status: 'ACTIVE', passwordHash }], { session });
        await appendAudit({
          actorId: 'demo-seed', actorRole: 'SYSTEM', entityType: 'USER', entityId: String(user._id),
          action: 'DEMO_USER_SEEDED', reasonCode: 'DEMO_SETUP', changedFields: ['name', 'email', 'role', 'status']
        }, { session });
        return String(user._id);
      });
      ids.set(email, id);
      return id;
    }
  };
}
