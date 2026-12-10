# TribalScholar AI (`fellowship360`)

Role-based scholarship application and scrutiny prototype covering **NFST** and **NOS** with versioned scheme rules, document versioning, Tesseract.js OCR extraction, bounded read-only AI explanations, and explainable merit previews.

> **Prototype notice:** Demo configuration — official notification prevails. All seed and test records use synthetic data only.

## Runtime & Package Manager

- **Pinned Node LTS:** Node `22.x` (see `.nvmrc`; `engines.node >= 20.18.0`)
- **Package Manager:** `npm` (v10+, with committed `package-lock.json`)

## Quick Start

```bash
cp .env.example .env
npm install
npm run dev
```

- Client dev server: `http://localhost:5173` (proxies `/api` to `http://localhost:5000`)
- API health check: `GET http://localhost:5000/api/v1/health`

## Root Commands

| Command | Purpose |
|---|---|
| `npm install` | Install all root, `server`, and `client` workspace dependencies |
| `npm run dev` | Run Express API and Vite React client concurrently |
| `npm run lint` | Run ESLint across `server` and `client` |
| `npm run test` | Run Vitest suites across `server` and `client` |
| `npm run build` | Build `client` production bundle and verify `server` syntax/entry |
| `npm run seed` | Run guarded demo seed (`server/scripts/seed.js`) |

## Environment Variables

Configure these in a local ignored `.env` file (never commit secrets; never place DB or AI secrets in `VITE_*` variables):

| Variable | Description | Default / Example |
|---|---|---|
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | `development` |
| `PORT` | Express API port | `5000` |
| `CLIENT_ORIGIN` | Allowed CORS origin for the Vite client | `http://localhost:5173` |
| `MONGODB_URI` | MongoDB connection string (isolated DB per dev/env) | `tribalscholar_dev_<member>` |
| `SEED_CONFIRM_DB` | Exact target database name required before demo-user seeding | `""` |
| `SEED_OFFICER_PASSWORD` | Local demo officer password; 12 characters minimum, 72 UTF-8 bytes maximum | `""` |
| `SEED_ADMIN_PASSWORD` | Local demo admin password; same limits as officer password | `""` |
| `JWT_SECRET` | Backend-only JWT signing secret | Local dev placeholder |
| `JWT_EXPIRES_IN` | Access token lifetime | `2d` |
| `UPLOAD_DIR` | Local upload directory paired with the target DB | `server/uploads` |
| `MAX_UPLOAD_MB` | Maximum document upload size in MB | `5` |
| `OCR_ENABLED` | Enable Tesseract.js OCR extraction | `true` |
| `OCR_LANG` | Tesseract language code | `eng` |
| `AI_ENABLED` | Enable live AI calls (set `false` until key/test passes) | `false` |
| `AI_PROVIDER` | Active AI provider (`groq` primary, `gemini` eval fallback) | `groq` |
| `AI_MODEL` | Verified model ID configured after Day 1 provider check | `""` |
| `AI_API_KEY` | Backend-only provider API key | `""` |
| `AI_TIMEOUT_MS` | Total deadline in milliseconds for one AI analysis run | `30000` |
| `AI_MAX_MODEL_CALLS` | Hard limit on model invocations per AI analysis run | `3` |
| `VITE_API_BASE_URL` | API base path used by the client | `/api/v1` |

### Database & Upload Pairing

Each database and upload folder form one environment pair:
- Individual development: `tribalscholar_dev_<member>` + local `server/uploads/`
- Merged integration: `tribalscholar_integration` + lead-controlled persistent `UPLOAD_DIR`
- Presentation demo: `tribalscholar_demo` + stable seeded `UPLOAD_DIR`

## Repository Structure

- `server/` — Express API (`src/config`, `src/db`, `src/middleware`, `src/shared`, `src/routes`, `src/modules/*`, `scripts/seed.js`)
- `client/` — React + Vite + Tailwind + TanStack Query + React Router frontend
- `docs/openapi.yaml` — Shared `/api/v1` HTTP contract

## Day 1 Setup Status & Blockers

### Authentication implemented

- `POST /api/v1/auth/register`: creates an applicant account with a bcrypt password hash; public signup cannot assign officer/admin roles.
- `POST /api/v1/auth/login`: returns an access token and safe user profile.
- `GET /api/v1/auth/me`: validates the token and checks the current account status.
- `/login`: sign-in and registration forms; `/account`: authenticated account page with sign-out.
- Sessions are persisted in `localStorage` across page reloads until explicit sign-out or token expiration (`JWT_EXPIRES_IN`, default `2d`). Sign-out clears the stored session and query cache.
- Configure a working `MONGODB_URI` and replace the example `JWT_SECRET` before using authentication. Missing database connectivity or a missing/template secret returns `503 AUTH_UNAVAILABLE`. Startup initializes the unique email index.
- `npm run seed` creates `officer.demo@example.test` and `admin.demo@example.test` using the local seed password variables. Set `SEED_CONFIRM_DB` to the exact configured database name first. It inserts missing demo users only, never resets passwords or promotes existing applicant accounts; conflicting roles/statuses abort the transaction. No collection is deleted.
- Auth tests use an injected repository and real password hashing/JWT verification. Live MongoDB persistence still needs verification against a configured development database.
- This remains a prototype: email verification, password recovery, shared rate limiting, and server-side session revocation are not implemented.

### L2 lead implementation and handoff

Authentication now includes a server-owned `profile` field, reusable entity access checks, protected client routing, and audited registration. Profile editing is not a new public endpoint.

- **Server access:** `createAuth({ env, users, getDbStatus }).authenticate` loads the current active user. Use `requireRoles(...roles)` for role checks. `assertEntityAccess({ user, ownerId, allowReviewers })` requires an applicant's own persisted owner ID; officer/admin access is explicitly enabled with `allowReviewers: true`. The async `requireEntityAccess({ loadEntity, ownerOf, allowReviewers })` stores an authorized record in `res.locals.authorizedEntity`. Application/document owners still enforce edit state and revision rules.
- **Client access:** nest routes under `<RequireAuth />`, or `<RequireAuth roles={['OFFICER', 'ADMIN']} />`. Server authorization remains mandatory.
- **Audit:** `appendAudit(event, { session })` accepts only the metadata defined in `server/src/modules/audit/audit.js`. It records actor/entity/action, changed field names, reason code, revision/version and time; it rejects passwords, tokens, arbitrary payloads and field values. A review's free-text reason stays on its owned business record. Business services must pass their MongoDB transaction session and propagate audit failures. Registration and demo-user seeding do so. The API exposes no audit update/delete interface; this is not tamper-proof storage.
- **MongoDB requirement:** atomic user/audit writes require Atlas or a local replica set. A standalone local MongoDB is insufficient. The automated persistence tests mock transactions; they do not prove database rollback/index behavior. Live registration, uniqueness, audit rollback and seed reruns remain integration checks once Atlas is available.

The lead-owned `analyseSnapshot({ snapshot, audience, provider, signal, limits })` now invokes an explicitly supplied `provider.generate`; it never silently returns a fixture. Missing providers fail with `AI_UNAVAILABLE`.

- Hard ceilings: 3 model calls, 2 tool rounds, 6 total tool invocations, 30 seconds total. Supplied limits can lower these ceilings. Caller cancellation is honored; the engine also stops waiting when a provider ignores cancellation. The provider adapter must cancel its underlying request using the supplied signal.
- Only `readEvidence({ evidenceIds })` and `readRuleChecks({ checkIds })` exist. They read IDs from a cloned authorized snapshot, reject unknown IDs/extra arguments, and never access DBs, files or URLs. Tool traces contain tool names and source IDs only.
- Audience prompts treat OCR/tool contents as untrusted. Final output must match `aiReportContentSchema`; fabricated references, disallowed targets, extra report fields and applicant correction drafts fail closed with `AI_INVALID_OUTPUT`. These structural checks do not prove semantic correctness.
- **Provider handoff:** requests contain `{ messages, tools, signal }`. Initial messages use `{ role, content }`; assistant tool turns use `{ role: 'assistant', toolCalls: [{ id, name, arguments }] }`; results use `{ role: 'tool', toolCallId, name, content }` where content is JSON text. Tool definitions have `name`, `description`, and JSON Schema `parameters`. Member 3's adapter translates this normalized format to the selected provider protocol. Responses follow `normalizedProviderResponseSchema` in `analysis/contracts.js` and the Day 1 examples. There are no engine retries.
- **Snapshot handoff:** Member 3 supplies authorized, audience-filtered `evidence`, `ruleChecks`, and `allowedTargets: { fields, documentIds }`, plus scheme/revision/checklist context. During correction, allowed targets must already reflect the editable correction scope. Evidence uses `id`; checks use `checkId`. This contract still needs joint confirmation; no live provider compatibility is claimed.
- **L3 remains:** expand semantic/evidence validation cases, review contracts with Member 3, and integrate application/OCR/review modules and AI endpoints. This change does not implement teammates' provider transport, persistence, snapshots or workflow modules.

### AI Provider & Model Verification (Day 1)

- **Selected provider/model:** `AI_PROVIDER=groq`, `AI_MODEL=openai/gpt-oss-120b` (131,072 context window; observed account limits: 1,000 requests/day, 8,000 tokens/minute).
- **Live check:** Tested `analyseSnapshot` end-to-end against live Groq with synthetic `officerMismatchExample` (`readEvidence` + `readRuleChecks` tool calls, 3,293 total tokens, 3.17s) and `applicantPreflightExample` (`readEvidence` tool call, 1,774 total tokens, 1.54s). Both passed `aiReportContentSchema` and target/evidence ID validation.
- **Groq adapter note for Member 3:** Groq rejects `response_format: { type: 'json_object' }` when `tools` are supplied on the same request (`json mode cannot be combined with tool/function calling`). Use tool calling (`tool_choice: 'auto'`) without `response_format` when tools are attached. Note also that `openai/gpt-oss-120b` can occasionally emit a pseudo-tool call `"json"` on Groq (returning `400 tool_use_failed` on the provider transport); map that cleanly to `AI_UNAVAILABLE` / `AI_INVALID_OUTPUT` or omit `tools` once the run reaches its final model-call budget (`maxModelCalls - 1`).
- **xAI/Grok key check:** Returned `403 permission-denied` (monthly spending limit / credits exhausted), so Groq is configured as the active provider.

### Pending setup and verification

Team names, GitHub Project link, kickoff/demo dates and Atlas cluster provisioning are awaiting the lead's confirmation. No Atlas cluster has been provisioned yet. Unit tests use synthetic fixtures and mocked storage/provider boundaries. L1/L2 are not marked reviewed/merged/Done by these local checks.

- **MongoDB Atlas:** Pending cluster provisioning and scoped per-developer credentials (local host MongoDB on `127.0.0.1:27017` is currently standalone `setName: null`, which is insufficient for transactional `npm run seed` and `POST /auth/register`).

## Lead L2 interfaces and setup

- `server/src/modules/auth/access.js` exports `assertEntityAccess` and `requireEntityAccess`. Consumers supply the entity loader and persisted owner ID. Applicant access is owner-only; officer/admin access requires explicit `allowReviewers: true`. Apply authentication before this middleware.
- `server/src/modules/audit/audit.js` exports an append-only writer accepting allowlisted event metadata, never passwords, tokens or document contents. Registration and its audit event share a MongoDB transaction. Business modules must pass their transaction session when pairing a mutation with an audit event.
- Registration and demo seeding require a transaction-capable MongoDB deployment (Atlas or a local replica set). A standalone local MongoDB server is insufficient. Live persistence and rollback still require verification against the configured development database.
- To seed privileged synthetic users, configure the two seed passwords and set `SEED_CONFIRM_DB` to the database name in `MONGODB_URI`, then run `npm run seed`. This creates `officer.demo@example.test` and `admin.demo@example.test`. It preserves existing passwords, refuses conflicting roles/statuses, and does not reset data or seed the full application journey.
- `server/src/modules/ai/analysis/analyseSnapshot.js` runs the supplied provider with audience prompts, snapshot-only read tools, and ceilings of three model calls, two tool rounds, six tool invocations and 30 seconds. Caller limits may lower these ceilings. Both cancellation and elapsed time are checked; exhausted budgets never return a successful report.
- Member 3 supplies the authorized, audience-filtered snapshot, normalized provider adapter and cancellation signal. Member 3 also owns HTTP endpoints, freshness checks and persistence. The engine performs no database writes or provider transport itself.
- Automated AI checks use explicit provider fixtures. Passing these checks does not establish live-model quality, end-to-end AI availability or completion of L3 report/evidence validation.

## Schemes integration (5 December 2026)

Integrated locally from `origin/feature/m1-schemes-rules` at `ac595ee`. The existing uncommitted lead scaffold is preserved; this is not a merge or push to shared `dev`/`main`.

- Signed-in users can open `/schemes` and `/schemes/NFST` or `/schemes/NOS`. The UI uses the shared authenticated API client. Application creation remains unavailable until the applications module is integrated.
- All three scheme API routes require an enabled authenticated user. The list returns an array with `openCycles`; eligibility requires `{ cycleId, inputs }` and returns `outcome` (PASS/FAIL/UNKNOWN). Public HTTP evaluation always uses DECLARED inputs. OpenAPI includes the actual fixtures and field names.
- The guarded `npm run seed` now also publishes the two demo scheme versions and creates their cycles. It is additive and repeatable, and refuses changed content under an existing version. It still does not seed applications/documents or reset any database.
- Fixed a persistence defect: Mongoose adds timestamp operators to cycle updates; the immutability guard now accepts those while rejecting configuration changes and upserts. Scheme errors include the shared request ID in the body and header.
- `npm test` runs both the lead's Vitest tests and Member 1's Node test suite, then client Vitest tests. `mongodb-memory-server` runs persistence tests against a throwaway local database; first use downloads a MongoDB binary. These tests never target `MONGODB_URI`.
- Verification: 47 lead/API tests, 196 scheme tests including real disposable MongoDB, and 51 client tests passed (294 total). Lint passed with two Fast Refresh warnings in the submitted UI; production build passed. Checks ran on the available Node 25 runtime; CI remains the Node 22 check.
- Atlas deployment, configured-database seeding, browser visual review and the full application workflow remain unverified. No teammate branch was changed remotely.
