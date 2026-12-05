// Public entry point of the M2 schemes module. Other modules import from here.

export * from './schemes.constants.js';
export { SchemeError, RuleValidationError } from './schemes.errors.js';

export { createSchemesService } from './schemes.service.js';
export { createSchemesRouter } from './schemes.routes.js';
export { createSchemesController, schemesErrorHandler } from './schemes.controller.js';

export { defineSchemeModels, ImmutableRecordError } from './schemes.models.js';
export { createMongooseRepository } from './schemes.repository.mongoose.js';
export { createInMemoryRepository } from './schemes.repository.memory.js';
export { createFixtureRepository, loadDemoFixtures } from './schemes.repository.fixtures.js';

export { evaluateEligibility } from './rules/evaluateEligibility.js';
export { validateRule } from './rules/ruleSchema.js';
export { computeConfigHash } from './rules/configHash.js';
export { buildRuleSourceRegistry } from './rules/ruleSources.js';
export { toRuleCheckSummaries, findRuleCheckDiscrepancies } from './rules/ruleCheckIntegrity.js';

export { seedSchemes, getSchemeSeedData } from './seeds/schemes.seed.js';

/**
 * Convenience wiring for the lead's app setup:
 *   const schemes = createSchemesModule({ db: mongoose });
 *   await seedSchemes(schemes.repository);           // from scripts/seed.js only
 *   app.use('/api/v1', schemes.router({ Router: express.Router, requireAuth }));
 *   // other modules: schemes.service.evaluateForCycle(...), getCycleConfiguration(...), getRuleSources(...)
 */
import { createSchemesService } from './schemes.service.js';
import { createSchemesRouter } from './schemes.routes.js';
import { defineSchemeModels } from './schemes.models.js';
import { createMongooseRepository } from './schemes.repository.mongoose.js';

export function createSchemesModule({ db, repository, now } = {}) {
  const repo = repository ?? createMongooseRepository(defineSchemeModels(db));
  const service = createSchemesService({ repository: repo, now });
  return {
    repository: repo,
    service,
    router: ({ Router, requireAuth }) => createSchemesRouter({ Router, service, requireAuth }),
  };
}
