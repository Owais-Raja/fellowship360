import { ROLES } from '../../shared/enums.js';
import { createForbiddenError, createNotFoundError, createUnauthenticatedError } from '../../shared/errors.js';

/** Pass the owner ID loaded from the database, never one supplied in a request body. */
export function assertEntityAccess({ user, ownerId, allowReviewers = false }) {
  if (!user) throw createUnauthenticatedError();
  if (allowReviewers && [ROLES.OFFICER, ROLES.ADMIN].includes(user.role)) return;
  if (user.role === ROLES.APPLICANT && ownerId != null && String(ownerId) === user.id) return;
  throw createForbiddenError();
}

/** loadEntity and ownerOf are supplied by the owning module; this helper performs no writes. */
export function requireEntityAccess({ loadEntity, ownerOf, allowReviewers = false }) {
  return (req, res, next) => {
    Promise.resolve().then(async () => {
      if (!req.user) throw createUnauthenticatedError();
      const entity = await loadEntity(req);
      if (!entity) throw createNotFoundError();
      assertEntityAccess({ user: req.user, ownerId: ownerOf(entity), allowReviewers });
      res.locals.authorizedEntity = entity;
    }).then(() => next(), next);
  };
}
