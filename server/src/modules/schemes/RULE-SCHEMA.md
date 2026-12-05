# M2 Rule Schema and Scheme Contract — Proposal (S1)

Status: **proposal for lead review**. Intended to move to `docs/rule-schema.md` and
`docs/openapi.yaml` once approved. All scheme values are illustrative demo
configuration: *Demo configuration — official notification prevails.*

## 1. Rule DSL

A rule is a tree of **group** and **condition** nodes. Every node has a stable `id`.

```json
{ "id": "NOS.ROOT", "all": [
  { "id": "NOS.INCOME_MAX", "field": "profile.familyIncome", "op": "lte", "value": 600000,
    "source": { "text": "Total family income must not exceed INR 6,00,000 per year (demo rule)." } }
]}
```

| Node | Required keys | Notes |
|---|---|---|
| Group | `id`, exactly one of `all` / `any` | Non-empty array of children; max depth 5 |
| Condition | `id`, `field`, `op`, `source.text`; `value` except for `exists` | No other keys allowed |

**Extension to the PROJECT-CONTEXT example:** `id` and `source` are added so that rule
checks have stable IDs and source text for the AI snapshot (`readRuleChecks`) and the UI.

### Operators and value types

| op | value | PASS when (S2) |
|---|---|---|
| `equals` | string, number or boolean | actual `===` value |
| `gte` / `lte` | finite number | numeric actual `>=` / `<=` value |
| `in` | non-empty array of primitives | actual is one of the values |
| `exists` | *(none)* | actual is not `undefined`, `null` or `""`; `0` and `false` are present |

### Outcome semantics (implemented in S2: `rules/evaluateRule.js`)

- Missing comparison input (absent, `null`, `NaN`, blank string, empty array/object) → `UNKNOWN`, `reason: "MISSING_INPUT"`.
- Wrong type (e.g. the string `"55"` for `gte`; no coercion) → `UNKNOWN`, `reason: "INVALID_TYPE"`.
- `exists` on a missing value → `FAIL`, `reason: "MISSING_INPUT"`. Otherwise `reason` is `null`.
- Every node is evaluated (no short-circuit) so the full evidence list is always returned.
- Only own properties are read; inherited/prototype values are treated as missing.
- `all`: any FAIL → FAIL; else any UNKNOWN → UNKNOWN; else PASS.
- `any`: any PASS → PASS; else any UNKNOWN → UNKNOWN; else FAIL.

### Rejected at validation time

Empty groups; a node with both `all` and `any`; unknown keys; unsupported operators;
wrong value types; duplicate or malformed IDs (`^[A-Z][A-Z0-9_]*(\.[A-Z][A-Z0-9_]*)*$`);
missing source text; nesting deeper than 5; fields that are not safe dotted
identifiers (`__proto__`, `constructor`, `prototype`, brackets and empty segments are rejected)
or that are not in the allowlist below. Rules are never executed with `eval`.

Implementation: `rules/ruleSchema.js` (`validateRule`, `isSafeFieldPath`).

## 2. Rule input field paths (proposed contract with M3)

| Path | Type | Used by |
|---|---|---|
| `profile.category` | enum string: `ST`, `PVTG`, … | NFST, NOS |
| `profile.dateOfBirth` | ISO date `YYYY-MM-DD` | input to `derived.ageYears` |
| `profile.familyIncome` | number (INR per year) | NOS |
| `academics.qualificationLevel` | `UG` / `PG` | NFST |
| `academics.qualifyingPercent` | number 0–100 | NOS rule + NOS merit |
| `academics.pgPercent` | number 0–100 | NFST merit |
| `admission.programLevel` | `MASTERS` / `MPHIL` / `PHD` | NFST, NOS |
| `admission.mode` | `FULL_TIME` / `PART_TIME` | NFST |
| `admission.institutionQsRank` | positive integer (synthetic demo rank) | NOS rule + NOS merit |
| `derived.ageYears` | integer, **server-derived** | NOS |

`derived.*` is computed by M2 (S3) from `profile.dateOfBirth` at the cycle's fixed
`ageAsOfDate`, never from the runtime date, and is never accepted from a client.

## 3. Stored shapes (Mongoose models once the scaffold exists)

**schemes** (one document per immutable version; unique on `code + version`):
`code`, `name`, `version`, `status` (`DRAFT`/`PUBLISHED`/`RETIRED`), `demoLabel`,
`description`, `rules`, `documentRequirements[] {type, label, required}`,
`meritStrategy {id, description, inputSource: OFFICER_CONFIRMED, tieMethod: COMPETITION, sortKeys[] {field, direction: ASC|DESC}}`.
A `PUBLISHED` version is never mutated; changes create a new version used by a new cycle.

**applicationCycles**: `id`, `schemeCode`, `schemeVersion`, `year`, `status`
(`UPCOMING`/`OPEN`/`CLOSED`), `opensOn`, `closesOn`, `ageAsOfDate`, `quota {demoOnly, seats, note}`.

Fixtures: `fixtures/nfst.demo-v1.json`, `fixtures/nos.demo-v1.json`, `fixtures/cycles.demo.json`.

## 4. API (prefix `/api/v1`)

Full request/response examples: `fixtures/api-examples.json`.

| Endpoint | Auth (proposal) | Notes |
|---|---|---|
| `GET /schemes` | any signed-in user | Published schemes with open cycles; `[]` when none |
| `GET /schemes/:code` | any signed-in user | Scheme version, rules, documents, merit strategy, cycles; 404 `SCHEME_NOT_FOUND` |
| `POST /schemes/:code/evaluate-eligibility` | any signed-in user | Body `{cycleId, inputs}`; evaluates against the cycle's scheme version; 400 `VALIDATION_ERROR`, 404 `SCHEME_NOT_FOUND`/`CYCLE_NOT_FOUND` |

Evaluation result: `schemeCode`, `schemeVersion`, `cycleId`, `ageAsOfDate`, `inputSource`,
`outcome`, `derived`, `demoLabel`, `evaluatedAt`, `groups[] {checkId, type, parentId, outcome}`,
`checks[] {checkId, parentId, field, operator, expected, actual, outcome, reason, source}`.
The result object is deeply frozen, so no caller (including AI code) can change an outcome after evaluation.
Same inputs and version give the same result; only `evaluatedAt` differs.

Internal interfaces (S2) for M3/M5:
- `schemesService.evaluateForCycle({ cycleId, inputs, inputSource: 'DECLARED' | 'OFFICER_CONFIRMED' })` evaluates against the exact scheme version the cycle references.
- `evaluateEligibility({ scheme, cycle, inputs, inputSource })` in `rules/evaluateEligibility.js` is the pure function behind it.

The HTTP endpoint always uses `DECLARED`; a client cannot ask for `OFFICER_CONFIRMED`. Service: `schemes.service.js`; typed errors: `schemes.errors.js` (`SchemeError.status/code/message/fields`, `toResponse()`).
The same engine is used for declared and officer-confirmed inputs. AI output can never set or overwrite these results.

## 5. Proposed shared changes (for the lead)

1. Add `DOCUMENT_TYPES` (`PHOTO`, `DOB_PROOF`, `CATEGORY_CERTIFICATE`, `MARKSHEET`, `INCOME_CERTIFICATE`, `ADMISSION_LETTER`) and `ELIGIBILITY_OUTCOMES` to central constants.
2. Adopt the field paths in §2 in M3's application DTO.
3. Encode §4 and `fixtures/api-examples.json` in `docs/openapi.yaml`.
4. Confirm ESM (`"type": "module"`) in the server `package.json`; this module is written as ESM.
5. Error codes `SCHEME_NOT_FOUND`, `CYCLE_NOT_FOUND` (404), `VALIDATION_ERROR` (400), and `SCHEME_VERSION_MISSING` / `SCHEME_CYCLE_MISMATCH` (500, configuration faults).
6. Shared error middleware should map `SchemeError` (`err.status`, `err.toResponse()`) to the standard envelope.

## 6. Versioning, seeds and hand-offs (S3)

**Version rules** (enforced by `schemes.repository.memory.js`; the Mongoose repository must keep the same interface and rules):

- A published scheme version (`code` + `version`) is immutable. Republishing identical content is a no-op; different content → 409 `SCHEME_VERSION_CONFLICT`. Only `PUBLISHED` versions are stored (400 `INVALID_SCHEME_CONFIG` otherwise).
- `configHash` (`rules/configHash.js`) = `sha256:` + SHA-256 of key-sorted JSON of the version. It identifies the exact configuration (suggested input to M4's source fingerprint).
- A cycle references one published version for life. Re-creating it with different content → 409 `CYCLE_CONFLICT`; a reference to an unpublished version → 400 `INVALID_CYCLE_CONFIG`. A new version is used only by a new cycle.
- Cycle status moves `UPCOMING → OPEN → CLOSED` only (409 `INVALID_CYCLE_TRANSITION`).
- The repository has no update or delete operations.
- `GET /schemes` and `GET /schemes/:code` show the version of the latest **open** cycle; older cycles keep evaluating against their own version.

**Repository interface:** `listSchemes()`, `findScheme(code, version)`, `listCycles({ schemeCode })`, `findCycle(id)`, `publishSchemeVersion(scheme) → { created, configHash }`, `createCycle(cycle) → { created }`, `setCycleStatus(id, status)`.

**Seeds** (`seeds/schemes.seed.js`): `seedSchemes(repository)` publishes the demo versions and creates the demo cycles. Additive and idempotent, never deletes; edited seed data for an existing version fails with 409 rather than overwriting. The lead's `scripts/seed.js` calls it after verifying the target database.

**Internal service hand-offs** (`schemes.service.js`):

| Consumer | Call | Returns |
|---|---|---|
| M3 (submission), M5 (scrutiny) | `evaluateForCycle({ cycleId, schemeVersion, inputs, inputSource })` | Frozen evaluation result; 409 `SCHEME_VERSION_MISMATCH` if the application's recorded version is not the cycle's |
| M3 (required documents), M5 (merit) | `getCycleConfiguration(cycleId)` | `{ cycleId, cycleStatus, schemeCode, schemeVersion, configHash, demoLabel, ageAsOfDate, documentRequirements, meritStrategy }` |
| M4 (AI snapshot) / lead (`readRuleChecks`) | `getRuleSources(cycleId)` | `{ schemeCode, schemeVersion, configHash, checks[] }`: each check has `checkId`, `parentId`, `kind`, `field`/`operator`/`expected` for conditions, and `sourceText`. No outcomes; those come only from the evaluator |

Applications should record `cycleId` and `schemeVersion` at draft creation (M3) and pass both on every evaluation.

## 7. Regression locks and the AI integrity boundary (S5)

**Regression suite** (`tests/regression.test.js`):

- `tests/regression/scenarios.json`: 19 synthetic scenarios with **hand-derived** expected outcomes for every group and condition, including demo applicants A (NFST clean), B (NFST, declared 78) and C (NOS Ph.D.).
- `tests/regression/golden.json`:
  - `configHashes` lock the published `demo-v1` content. If this test fails, a published fixture was edited: revert it and add a new version and cycle instead.
  - `resultHashes` lock each scenario's full evaluation output. Update one only for an intentional, reviewed change.
- Group semantics are checked exhaustively (all 27 three-child combinations for each of `all` and `any`) and against 300 seeded random nested trees, using a reference written from PROJECT-CONTEXT §9.

**AI integrity hand-off for M4 and the lead** (`rules/ruleCheckIntegrity.js`):

- `toRuleCheckSummaries(evaluation)` returns `{ schemeCode, schemeVersion, outcome, ruleChecks: [{ checkId, outcome }] }`. This is the backend-authored `ruleChecks` for the AI report contract. Copy it from the evaluation; never take it from the model.
- `findRuleCheckDiscrepancies(claimed, evaluation, { requireAll })` returns `[]` only if every claimed `{ checkId, outcome }` matches. Otherwise it lists `OUTCOME_MISMATCH`, `UNKNOWN_CHECK`, `DUPLICATE_CHECK`, `MISSING_CHECK` or `MALFORMED`. Suggested use in report validation: reject the report (`AI_INVALID_OUTPUT`) if the list is non-empty.

## 8. Persistence and HTTP wiring (for the lead)

The module imports neither mongoose nor express itself; the app passes them in, so there is exactly one instance of each.

```js
import express from 'express';
import mongoose from 'mongoose';
import { createSchemesModule, seedSchemes } from './modules/schemes/index.js';

const schemes = createSchemesModule({ db: mongoose });          // or a mongoose Connection
app.use(express.json({ limit: '100kb' }));
app.use('/api/v1', schemes.router({ Router: express.Router, requireAuth }));  // requireAuth: shared auth middleware
// Other modules: schemes.service.evaluateForCycle / getCycleConfiguration / getRuleSources
// scripts/seed.js only, after verifying the target database: await seedSchemes(schemes.repository);
```

- **Models** (`schemes.models.js`): `SchemeVersion` → collection `schemes` (unique `code + version`, `configHash`, `publishedAt`), and `ApplicationCycle` → collection `applicationCycles` (`_id` = cycle id; dates are ISO strings so `ageAsOfDate` never shifts with time zones). `strict: 'throw'`.
- **Database-level guards** back up the repository rules. Published versions can't be updated, replaced or deleted (`ImmutableRecordError`). Cycles accept only `{ $set: { status } }` updates.
- **Repository** (`schemes.repository.mongoose.js`): same interface and rules as the in-memory one (`schemes.repository.rules.js`); returns frozen plain objects in the fixture shape. A duplicate-key race resolves to the same no-op/409 behaviour. Status changes are conditional on the status that was read (409 `CYCLE_STATUS_CHANGED`).
- **Router** (`schemes.routes.js`): requires `requireAuth`; no write endpoints exist. Its error handler maps `SchemeError` to `{ error }` with the request ID in `X-Request-Id`, and hides rule-configuration faults behind 500 `SCHEME_CONFIG_INVALID`. Anything else, including malformed JSON from the body parser, goes to the shared error middleware.
- **Request ID** is read from `req.requestId`, `req.id` or `res.locals.requestId` (set by the shared request-id middleware); otherwise a UUID is generated.
- **Dependencies the lead needs to add:** `express`, `mongoose` and, as a devDependency, `mongodb-memory-server` (for `tests/repository.mongoose.test.js`). These tests were verified with express 5.3.0, mongoose 9.13.2 and mongodb-memory-server 11.4.0. Without them, the Mongo and HTTP suites skip with a reason.
