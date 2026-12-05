import mongoose from 'mongoose';
import { ROLES, USER_STATUS } from '../../shared/enums.js';
import { appendAudit } from '../audit/audit.js';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: Object.values(ROLES), default: ROLES.APPLICANT },
  status: { type: String, enum: Object.values(USER_STATUS), default: USER_STATUS.ACTIVE },
  profile: { type: mongoose.Schema.Types.Mixed, default: () => ({}) }
}, { timestamps: true, bufferCommands: false });

export const User = mongoose.model('User', userSchema);

export const userRepository = {
  create: (data, { requestId } = {}) => mongoose.connection.transaction(async (session) => {
    const [user] = await User.create([data], { session });
    await appendAudit({
      actorId: String(user._id), actorRole: user.role, entityType: 'USER', entityId: String(user._id),
      action: 'USER_REGISTERED', reasonCode: 'SELF_REGISTRATION', changedFields: ['name', 'email', 'role', 'status'], requestId
    }, { session });
    return user;
  }),
  findByEmail: (email) => User.findOne({ email }).select('+passwordHash'),
  findById: (id) => mongoose.isValidObjectId(id) ? User.findById(id) : null
};
