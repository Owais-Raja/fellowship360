import { z } from 'zod';
import { AI_AUDIENCE } from '../../../shared/enums.js';
import { sendSuccess } from '../../../shared/response.js';

// The audience is decided by the route, never by the request body.
const revisionBodySchema = z.object({ expectedRevision: z.number().int().positive() }).strict();

const handle = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res)).catch(next);

export function createAiController(service) {
  const run = (audience) => handle(async (req, res) => {
    const { expectedRevision } = revisionBodySchema.parse(req.body ?? {});
    sendSuccess(res, await service.run({ actor: req.user, applicationId: req.params.id, audience, expectedRevision }));
  });
  const latest = (audience) => handle(async (req, res) => {
    sendSuccess(res, await service.latest({ actor: req.user, applicationId: req.params.id, audience }));
  });
  return {
    runApplicantCheck: run(AI_AUDIENCE.APPLICANT),
    latestApplicantCheck: latest(AI_AUDIENCE.APPLICANT),
    runOfficerAnalysis: run(AI_AUDIENCE.OFFICER),
    latestOfficerAnalysis: latest(AI_AUDIENCE.OFFICER)
  };
}
