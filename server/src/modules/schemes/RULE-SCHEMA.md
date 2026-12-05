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
