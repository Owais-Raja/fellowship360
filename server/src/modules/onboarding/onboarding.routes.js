// Guided-tour progress for the signed-in applicant.
//
// GET /onboarding          every tour record this user has: { tours: { [tourId]: record } }
// PUT /onboarding/:tourId  saves where the user is: { status, currentStep, tourVersion, restart? }
//
// A record is { tourId, status, currentStep, tourVersion, rev, updatedAt }. No record means "not started".
// The server, not the browser, decides what wins, so a second tab or an old page cannot undo a finished tour:
//  - finished (completed or skipped) stays finished unless the person asks to restart, or the tour has a newer version;
//  - a write that lost a race against another tab is not applied, and the current record is returned instead.

import { z } from 'zod';
import { ROLES } from '../../shared/enums.js';
import { createForbiddenError, createNotFoundError, createValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/response.js';

/** Tours the client knows about. A new tour is added here and in the client's tour registry. */
export const TOUR_IDS = Object.freeze(['applicant-welcome', 'application-prep']);
export const TOUR_STATUS = Object.freeze({ IN_PROGRESS: 'in_progress', SKIPPED: 'skipped', COMPLETED: 'completed' });

const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
const input = z.object({
  status: z.enum(Object.values(TOUR_STATUS)),
  currentStep: z.number().int().min(0).max(100),
  tourVersion: z.number().int().min(1).max(10_000),
  restart: z.boolean().optional()
}).strict();

const isFinished = (record) => record.status === TOUR_STATUS.COMPLETED || record.status === TOUR_STATUS.SKIPPED;

/** Pure rule: may `next` replace `current`? */
export function mayReplace(current, next) {
  if (!current) return true;
  if (next.restart) return true;
  if (next.tourVersion > current.tourVersion) return true;
  if (next.tourVersion < current.tourVersion) return false;
  // Same version: a finished tour is final, and a skip never undoes a completion.
  return !isFinished(current);
}

const view = (record) => (record ? {
  tourId: record.tourId, status: record.status, currentStep: record.currentStep,
  tourVersion: record.tourVersion, rev: record.rev, updatedAt: record.updatedAt
} : null);

export function createOnboardingRouter({ Router, authenticate, users, now = () => new Date() }) {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.use(authenticate, (req, _res, next) => (req.user.role === ROLES.APPLICANT ? next() : next(createForbiddenError('Only applicants have guided tours'))));

  router.get('/', asyncHandler(async (req, res) => {
    const stored = await users.getOnboarding(req.user.id);
    const tours = Object.fromEntries(TOUR_IDS.filter((id) => stored[id]).map((id) => [id, view(stored[id])]));
    return sendSuccess(res, { tours });
  }));

  router.put('/:tourId', asyncHandler(async (req, res) => {
    const { tourId } = req.params;
    if (!TOUR_IDS.includes(tourId)) throw createNotFoundError('Unknown tour');
    const parsed = input.safeParse(req.body);
    if (!parsed.success) throw createValidationError('Check the tour progress', { form: 'Invalid tour progress' });
    const next = parsed.data;

    // Two attempts: the second one re-reads after losing a race to another tab.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const current = (await users.getOnboarding(req.user.id))[tourId] ?? null;
      if (!mayReplace(current, next)) return sendSuccess(res, { applied: false, record: view(current) });
      const record = {
        tourId, status: next.status, currentStep: next.currentStep, tourVersion: next.tourVersion,
        rev: (current?.rev ?? 0) + 1, updatedAt: now().toISOString()
      };
      const saved = await users.saveOnboarding(req.user.id, tourId, record, current?.rev ?? 0);
      if (saved) return sendSuccess(res, { applied: true, record: view(saved) });
    }
    const latest = (await users.getOnboarding(req.user.id))[tourId] ?? null;
    return sendSuccess(res, { applied: false, record: view(latest) });
  }));

  return router;
}
