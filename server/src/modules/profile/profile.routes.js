import { ROLES } from '../../shared/enums.js';
import { createForbiddenError, createNotFoundError, createValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/response.js';
import { profilePatchSchema, profileView } from './profile.js';

const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);

/** Field errors keyed like the form: "address.pin". */
function fieldErrors(error) {
  return Object.fromEntries(error.issues.map((issue) => [issue.path.join('.') || 'form', issue.message]));
}

/**
 * GET /profile   the signed-in applicant's profile and how complete it is.
 * PATCH /profile saves name, phone and/or whole sections. Officers and admins have no profile.
 */
export function createProfileRouter({ Router, authenticate, users }) {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.use(authenticate, (req, _res, next) => (req.user.role === ROLES.APPLICANT ? next() : next(createForbiddenError('Only applicants have a profile'))));

  router.get('/', asyncHandler(async (req, res) => {
    const user = await users.findById(req.user.id);
    if (!user) throw createNotFoundError('Account not found');
    return sendSuccess(res, profileView(user));
  }));

  router.patch('/', asyncHandler(async (req, res) => {
    const parsed = profilePatchSchema.safeParse(req.body);
    if (!parsed.success) throw createValidationError('Check the highlighted fields', fieldErrors(parsed.error));
    const user = await users.updateProfile(req.user.id, parsed.data, { requestId: req.id });
    if (!user) throw createNotFoundError('Account not found');
    return sendSuccess(res, profileView(user));
  }));

  return router;
}
