import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { AppError, createConflictError, createForbiddenError, createUnauthenticatedError } from '../../shared/errors.js';
import { ROLES, USER_STATUS } from '../../shared/enums.js';
import { sendSuccess } from '../../shared/response.js';
import { phoneSchema } from '../profile/profile.js';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes');
const registerInput = z.object({ name: z.string().trim().min(1).max(120), email, phone: phoneSchema, password });
const loginInput = z.object({ email, password: z.string().min(1).max(1024) });
const publicUser = (user) => ({ id: String(user._id), name: user.name, email: user.email, phone: user.phone ?? null, role: user.role });
const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);

export function createAuth({ env, users, getDbStatus }) {
  function ensureAvailable() {
    if (!env.jwtSecret || env.jwtSecret.startsWith('replace-with-') || !getDbStatus().connected) {
      throw new AppError({ statusCode: 503, code: 'AUTH_UNAVAILABLE', message: 'Sign-in is unavailable. Configure the database and JWT secret.' });
    }
  }

  function session(user) {
    return {
      accessToken: jwt.sign({}, env.jwtSecret, { algorithm: 'HS256', subject: String(user._id), expiresIn: env.jwtExpiresIn }),
      user: publicUser(user)
    };
  }

  const authenticate = (req, _res, next) => {
    Promise.resolve().then(async () => {
      const match = /^Bearer (\S+)$/i.exec(req.headers.authorization || '');
      if (!match) throw createUnauthenticatedError();
      ensureAvailable();
      let payload;
      try {
        payload = jwt.verify(match[1], env.jwtSecret, { algorithms: ['HS256'] });
      } catch {
        throw createUnauthenticatedError('Your session is invalid or expired. Please sign in again.');
      }
      if (typeof payload.sub !== 'string') throw createUnauthenticatedError();
      const user = await users.findById(payload.sub);
      if (!user || user.status !== USER_STATUS.ACTIVE) throw createUnauthenticatedError();
      req.user = publicUser(user);
    }).then(() => next(), next);
  };

  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.post('/register', asyncHandler(async (req, res) => {
    const input = registerInput.parse(req.body);
    ensureAvailable();
    const passwordHash = await bcrypt.hash(input.password, 12);
    let user;
    try {
      user = await users.create({ name: input.name, email: input.email, phone: input.phone, passwordHash, role: ROLES.APPLICANT, status: USER_STATUS.ACTIVE }, { requestId: req.id });
    } catch (error) {
      if (error.code === 11000) throw createConflictError('An account with this email already exists.');
      throw error;
    }
    return sendSuccess(res, session(user), 201);
  }));
  router.post('/login', asyncHandler(async (req, res) => {
    const input = loginInput.parse(req.body);
    ensureAvailable();
    const user = await users.findByEmail(input.email);
    // Perform a password comparison even for unknown accounts.
    const hash = user?.passwordHash || '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';
    const matches = await bcrypt.compare(input.password, hash);
    const valid = matches && Buffer.byteLength(input.password, 'utf8') <= 72;
    if (!valid || !user || user.status !== USER_STATUS.ACTIVE) throw createUnauthenticatedError('Email or password is incorrect.');
    return sendSuccess(res, session(user));
  }));
  router.get('/me', authenticate, (req, res) => sendSuccess(res, req.user));
  return { router, authenticate };
}

export function requireRoles(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(createUnauthenticatedError());
    if (!roles.includes(req.user.role)) return next(createForbiddenError());
    return next();
  };
}
