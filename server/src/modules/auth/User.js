import mongoose from 'mongoose';
import { ROLES, USER_STATUS } from '../../shared/enums.js';
import { appendAudit } from '../audit/audit.js';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true },
  phone: { type: String, trim: true, maxlength: 20 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: Object.values(ROLES), default: ROLES.APPLICANT },
  status: { type: String, enum: Object.values(USER_STATUS), default: USER_STATUS.ACTIVE },
  profile: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  /** Guided-tour progress, one record per tour id (see modules/onboarding). Never sent with the public user. */
  onboarding: { type: mongoose.Schema.Types.Mixed, default: () => ({}) }
}, { timestamps: true, bufferCommands: false });

export const User = mongoose.model('User', userSchema);

export const userRepository = {
  create: (data, { requestId } = {}) => mongoose.connection.transaction(async (session) => {
    const [user] = await User.create([data], { session });
    await appendAudit({
      actorId: String(user._id), actorRole: user.role, entityType: 'USER', entityId: String(user._id),
      action: 'USER_REGISTERED', reasonCode: 'SELF_REGISTRATION', changedFields: ['name', 'email', 'role', 'status', ...(data.phone ? ['profile'] : [])], requestId
    }, { session });
    return user;
  }),
  createByAdmin: (data, { actorId, actorRole = ROLES.ADMIN, requestId } = {}) => mongoose.connection.transaction(async (session) => {
    const [user] = await User.create([data], { session });
    await appendAudit({
      actorId: String(actorId), actorRole, entityType: 'USER', entityId: String(user._id),
      action: 'USER_CREATED', reasonCode: 'ADMIN_ACTION', changedFields: ['name', 'email', 'role', 'status'],
      ...(requestId ? { requestId } : {})
    }, { session });
    return user;
  }),
  updateById: (id, patch, { actorId, actorRole = ROLES.ADMIN, requestId } = {}) => {
    if (!mongoose.isValidObjectId(id)) return null;
    return mongoose.connection.transaction(async (session) => {
      const changedFields = Object.keys(patch).filter((field) => ['role', 'status', 'name'].includes(field));
      const updated = await User.findByIdAndUpdate(
        id,
        { $set: patch },
        { new: true, runValidators: true, session }
      ).lean();
      if (!updated) return null;
      if (changedFields.length > 0) {
        await appendAudit({
          actorId: String(actorId), actorRole, entityType: 'USER', entityId: String(updated._id),
          action: 'USER_UPDATED', reasonCode: 'ADMIN_ACTION', changedFields,
          ...(requestId ? { requestId } : {})
        }, { session });
      }
      return updated;
    });
  },
  list: () => User.find({}).sort({ createdAt: -1, _id: 1 }).lean(),
  findByEmail: (email) => User.findOne({ email }).select('+passwordHash'),
  findById: (id) => mongoose.isValidObjectId(id) ? User.findById(id) : null,
  /**
   * Saves what the applicant sent on My profile. `patch` is already validated: optional name and phone, and
   * whole sections that replace the stored ones. The audit event names the fields, never their values.
   */
  updateProfile: (id, patch, { requestId } = {}) => mongoose.connection.transaction(async (session) => {
    const { name, phone, ...sections } = patch;
    const set = {
      ...(name !== undefined ? { name } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...Object.fromEntries(Object.entries(sections).map(([key, value]) => [`profile.${key}`, value]))
    };
    const user = await User.findByIdAndUpdate(id, { $set: set }, { new: true, session, runValidators: true });
    if (!user) return null;
    await appendAudit({
      actorId: String(user._id), actorRole: user.role, entityType: 'USER', entityId: String(user._id),
      action: 'PROFILE_UPDATED', reasonCode: 'APPLICANT_EDIT',
      changedFields: [...(name !== undefined ? ['name'] : []), ...(Object.keys(sections).length || phone !== undefined ? ['profile'] : [])], requestId
    }, { session });
    return user;
  }),
  /** Guided-tour records for one user: { [tourId]: record }. */
  getOnboarding: async (id) => {
    if (!mongoose.isValidObjectId(id)) return {};
    const user = await User.findById(id).select('onboarding').lean();
    return user?.onboarding ?? {};
  },
  /**
   * Writes one tour record only if nobody changed it since `expectedRev` was read (0 = no record yet).
   * Returns the saved record, or null when another tab got there first.
   */
  saveOnboarding: async (id, tourId, record, expectedRev) => {
    if (!mongoose.isValidObjectId(id)) return null;
    const path = `onboarding.${tourId}`;
    const filter = { _id: id, ...(expectedRev ? { [`${path}.rev`]: expectedRev } : { [path]: { $exists: false } }) };
    const user = await User.findOneAndUpdate(filter, { $set: { [path]: record } }, { new: true }).select('onboarding').lean();
    return user ? user.onboarding[tourId] : null;
  },
  /** Display names for officer screens: Map(id -> name). Unknown ids are simply absent. */
  namesByIds: async (ids) => {
    const valid = [...new Set(ids)].filter((id) => mongoose.isValidObjectId(id));
    if (!valid.length) return new Map();
    const users = await User.find({ _id: { $in: valid } }).select('name').lean();
    return new Map(users.map((user) => [String(user._id), user.name]));
  }
};
