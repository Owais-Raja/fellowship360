// Business logic behind GET /schemes, GET /schemes/:code and
// POST /schemes/:code/evaluate-eligibility. Framework-free so the Express
// controller (added once the lead's scaffold exists) is a thin wrapper:
//   res.json({ data: await service.x(...), meta: { requestId } })
// and SchemeError maps to { error } with err.status.

import { CYCLE_STATUSES, EVALUATION_INPUT_SOURCES, INPUT_SECTIONS, SCHEME_STATUSES } from './schemes.constants.js';
import { SchemeError } from './schemes.errors.js';
import { evaluateEligibility } from './rules/evaluateEligibility.js';
import { computeConfigHash } from './rules/configHash.js';
import { buildRuleSourceRegistry } from './rules/ruleSources.js';
import { deepFreeze } from './utils/deepFreeze.js';

const SCHEME_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,19}$/;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const schemeNotFound = (code) => new SchemeError(404, 'SCHEME_NOT_FOUND', `No scheme with code ${code}`);

/** Validates the evaluate-eligibility request body; throws 400 VALIDATION_ERROR. */
export function validateEvaluateRequest(body) {
  const fields = {};
  if (!isPlainObject(body)) {
    throw new SchemeError(400, 'VALIDATION_ERROR', 'Check the highlighted fields', { body: 'Must be a JSON object' });
  }
  if (typeof body.cycleId !== 'string' || body.cycleId.trim() === '') fields.cycleId = 'Required';

  if (!isPlainObject(body.inputs)) {
    fields.inputs = 'Required';
  } else {
    for (const key of Object.keys(body.inputs)) {
      if (key === 'derived') {
        fields['inputs.derived'] = 'Derived values are computed by the server and cannot be supplied';
      } else if (!INPUT_SECTIONS.includes(key)) {
        fields[`inputs.${key}`] = 'Unsupported input section';
      } else if (!isPlainObject(body.inputs[key])) {
        fields[`inputs.${key}`] = 'Must be an object';
      }
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new SchemeError(400, 'VALIDATION_ERROR', 'Check the highlighted fields', fields);
  }
  return { cycleId: body.cycleId, inputs: body.inputs };
}

/**
 * @param {{ repository: object, now?: () => Date }} deps
 */
export function createSchemesService({ repository, now = () => new Date() }) {
  const publishedFor = async (code) =>
    (await repository.listSchemes()).filter((s) => s.code === code && s.status === SCHEME_STATUSES.PUBLISHED);

  // The version shown for a scheme is the one used by its latest open cycle;
  // otherwise the most recently listed published version.
  const resolveCurrent = async (code) => {
    const published = await publishedFor(code);
    if (published.length === 0) return null;
    const cycles = await repository.listCycles({ schemeCode: code });
    const open = cycles
      .filter((c) => c.status === CYCLE_STATUSES.OPEN && published.some((s) => s.version === c.schemeVersion))
      .sort((a, b) => b.year - a.year);
    const version = open[0]?.schemeVersion;
    const scheme = (version && published.find((s) => s.version === version)) || published[published.length - 1];
    return { scheme, cycles };
  };

  return {
    async listSchemes() {
      const all = await repository.listSchemes();
      const codes = [...new Set(all.filter((s) => s.status === SCHEME_STATUSES.PUBLISHED).map((s) => s.code))];
      const result = [];
      for (const code of codes) {
        const { scheme, cycles } = await resolveCurrent(code);
        result.push({
          code: scheme.code,
          name: scheme.name,
          version: scheme.version,
          demoLabel: scheme.demoLabel,
          openCycles: cycles
            .filter((c) => c.status === CYCLE_STATUSES.OPEN)
            .map(({ id, year, status, opensOn, closesOn, schemeVersion }) => ({ id, year, status, opensOn, closesOn, schemeVersion })),
        });
      }
      return result;
    },

    async getScheme(rawCode) {
      const code = typeof rawCode === 'string' ? rawCode.toUpperCase() : '';
      if (!SCHEME_CODE_PATTERN.test(code)) throw schemeNotFound(String(rawCode));
      const current = await resolveCurrent(code);
      if (!current) throw schemeNotFound(code);
      const { scheme, cycles } = current;
      return {
        code: scheme.code,
        name: scheme.name,
        version: scheme.version,
        status: scheme.status,
        demoLabel: scheme.demoLabel,
        description: scheme.description,
        rules: scheme.rules,
        documentRequirements: scheme.documentRequirements,
        meritStrategy: scheme.meritStrategy,
        cycles: cycles.map(({ id, schemeVersion, year, status, opensOn, closesOn, ageAsOfDate }) => ({
          id, schemeVersion, year, status, opensOn, closesOn, ageAsOfDate,
        })),
      };
    },

    /** HTTP path: always evaluates the caller's DECLARED inputs. */
    async evaluateDeclared(rawCode, body) {
      const { cycleId, inputs } = validateEvaluateRequest(body);
      const code = typeof rawCode === 'string' ? rawCode.toUpperCase() : '';
      if (!SCHEME_CODE_PATTERN.test(code) || (await publishedFor(code)).length === 0) throw schemeNotFound(String(rawCode));

      const cycle = await repository.findCycle(cycleId);
      if (!cycle || cycle.schemeCode !== code) {
        throw new SchemeError(404, 'CYCLE_NOT_FOUND', `No cycle ${cycleId} for scheme ${code}`);
      }
      const scheme = await repository.findScheme(code, cycle.schemeVersion);
      if (!scheme) throw new SchemeError(500, 'SCHEME_VERSION_MISSING', 'Scheme configuration is unavailable');

      return evaluateEligibility({ scheme, cycle, inputs, inputSource: EVALUATION_INPUT_SOURCES.DECLARED, now });
    },

    /**
     * Internal (not HTTP): evaluate against the exact version an application
     * recorded. Used by M3 for submission checks (DECLARED) and M5 for
     * scrutiny (OFFICER_CONFIRMED). Pass the application's recorded
     * schemeVersion so a mismatch is caught instead of silently re-evaluated.
     */
    async evaluateForCycle({ cycleId, schemeVersion, inputs, inputSource }) {
      const { cycle, scheme } = await loadCycleScheme(cycleId, schemeVersion);
      return evaluateEligibility({ scheme, cycle, inputs, inputSource, now });
    },

    /**
     * Internal: frozen configuration of a cycle for M3 (required documents)
     * and M5 (merit strategy). configHash identifies the exact scheme content.
     */
    async getCycleConfiguration(cycleId) {
      const { cycle, scheme } = await loadCycleScheme(cycleId);
      return deepFreeze(structuredClone({
        cycleId: cycle.id,
        cycleStatus: cycle.status,
        schemeCode: scheme.code,
        schemeVersion: scheme.version,
        configHash: computeConfigHash(scheme),
        demoLabel: scheme.demoLabel,
        ageAsOfDate: cycle.ageAsOfDate,
        documentRequirements: scheme.documentRequirements,
        meritStrategy: scheme.meritStrategy,
      }));
    },

    /** Internal: rule IDs and source text for M4's AI snapshot / readRuleChecks. */
    async getRuleSources(cycleId) {
      const { scheme } = await loadCycleScheme(cycleId);
      return buildRuleSourceRegistry(scheme);
    },
  };

  async function loadCycleScheme(cycleId, expectedVersion) {
    const cycle = await repository.findCycle(cycleId);
    if (!cycle) throw new SchemeError(404, 'CYCLE_NOT_FOUND', `No cycle ${cycleId}`);
    if (expectedVersion !== undefined && expectedVersion !== cycle.schemeVersion) {
      throw new SchemeError(
        409,
        'SCHEME_VERSION_MISMATCH',
        `Cycle ${cycleId} uses scheme version ${cycle.schemeVersion}, not ${String(expectedVersion)}`,
      );
    }
    const scheme = await repository.findScheme(cycle.schemeCode, cycle.schemeVersion);
    if (!scheme) throw new SchemeError(500, 'SCHEME_VERSION_MISSING', 'Scheme configuration is unavailable');
    return { cycle, scheme };
  }
}
