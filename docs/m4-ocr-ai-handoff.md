# M4 handoff: OCR worker, AI infrastructure and evaluation runner (O2–O5)

**For:** the lead (integration), M3/Sanvi (ports to implement), M5/Shivangi (`getAnalysis` port), M6/Akash (response shapes for the panels).
**Branch:** `feature/m4-ocr-worker-ai-endpoints`, stacked on `feature/m4-ocr-ai-spike` (PR #12, which has the O1 contracts).
**Data:** synthetic only. **Live AI:** not yet run, because no `AI_API_KEY` is configured. See §7.

## 1. What exists

| Area | Files (all M4-owned) | Covers |
|---|---|---|
| OCR worker | `server/src/modules/ocr/ocr.worker.js` | One long-lived Tesseract.js worker, started on first use. `reset()` never waits on a stalled start |
| OCR service | `server/src/modules/ocr/ocr.service.js` | Auth and state rules, version binding, 202 + polling, bounded queue (one job at a time), job time limit, retryable failures, restart recovery, orphan clean-up |
| OCR storage | `ocr.repository.{memory,mongoose}.js` | `ocrExtractions` collection. Unique key `(documentId, documentVersion, extractionVersion)` |
| OCR HTTP | `ocr.routes.js`, `index.js` (`createOcrModule`) | `POST /documents/:id/extract`, `GET /documents/:id/extraction` |
| Groq adapter | `server/src/modules/ai/providers/groq.js`, `index.js` | `provider.generate` transport. No retries, signal passed to fetch, typed errors, `retryAfterMs` |
| Snapshot | `ai/snapshots/buildSnapshot.js`, `fingerprint.js` | Filtered per audience, no identity data, version-bound evidence IDs, SHA-256 source fingerprint |
| Analysis service | `ai/services/analysis.service.js` | Auth, audience decided by the server, state and revision checks, cache, de-duplication of identical in-flight runs, concurrency limit, rate-limit cooldown, 30 s deadline, source re-check (409), stored report, the `getAnalysis` port for M5 |
| AI storage | `ai/models/analysis.repository.{memory,mongoose}.js` | `aiAnalyses` collection |
| AI HTTP | `ai/routes/ai.routes.js`, `ai/controllers/ai.controller.js`, `ai/index.js` (`createAiModule`) | The four §10A endpoints |
| Evaluation runner (O5) | `ai/evaluation/runs/runEvaluation.js`, `cli.js` | Runs the lead's `eval-suite.json` against the live model and grades evidence, targets and limitations |

## 2. Lead: mounting and startup (shared files; I did not edit them)

```js
// server/src/routes/index.js
import { createOcrModule } from '../modules/ocr/index.js';
import { createAiModule } from '../modules/ai/index.js';

const ocr = createOcrModule({ db: mongoose, env, ports: m3DocumentPorts });
const ai = createAiModule({ db: mongoose, env, ports: { loadCase }, schemes: schemes.service, ocr: ocr.service });
router.use(ocr.router({ Router, authenticate: auth.authenticate }));
router.use(ai.router({ Router, authenticate: auth.authenticate }));
// Pass ai.getAnalysis to M5's createReviewService ports as getAnalysis.
```

- **Startup** (`server.js`): `await ocr.service.recoverInterrupted()` once before listening, and initialise the two models: `defineOcrModels(mongoose).OcrExtraction.init()` and `defineAnalysisModels(mongoose).AiAnalysis.init()`.
- **Shutdown:** `await ocr.shutdown()`.
- The routes use full paths (`/documents/...`, `/applications/:id/ai-check`, `/officer/applications/:id/ai-analysis`), so mount at the `/api/v1` root. They share the `/officer` prefix with M5's router; the paths do not overlap.

## 3. M3: ports to implement

```text
getDocumentContext(documentId) -> { document: { id, applicationId, type, version, mediaType },
                                   application: { id, ownerId, status, schemeCode, declared } } | null
readDocumentContent({ documentId, version }) -> Buffer of that exact stored version
loadCase(applicationId) -> { application: { id, ownerId, status, revision, cycleId, schemeCode, schemeVersion, declared },
                             documents: [{ id, type, version, isCurrent, verificationStatus }],
                             deficiencies: [{ id, status, target: { field?, documentId? }, reason, expectedAction?, sourceDocumentVersion? }],
                             reviewNotes: [{ id, text }] } | null
```

- `document.version` is the **current** version. A replacement keeps the same document `id` and raises `version`.
- `declared` uses M2's field paths (`profile.*`, `academics.*`, `admission.*`; `RULE-SCHEMA.md` §2). NFST percentage is `academics.pgPercent`.
- `ownerId` must come from the database, never from the request.
- These ports must only read. The OCR and AI code never writes application, document, deficiency or decision state.
- `reviewNotes` and `deficiencies` come from M5's review data. The applicant audience never receives `reviewNotes`.

## 4. M5: `getAnalysis(analysisId)`

This returns `{ analysisId, applicationId, audience, sourceFingerprint, current }`, or `null`. `current` is recomputed from today's sources. It becomes `false` after a replacement, edit, new extraction or note change, so an old draft cannot be sent. This matches M5's README port exactly.

## 5. M6: response shapes

- **Extraction:** `OcrExtraction` in `server/src/modules/ocr/contracts.js`; example in `ocr/fixtures/extraction-example.json`.
  - `status` is one of PROCESSING, COMPLETED or FAILED. Poll every `pollAfterMs`.
  - `candidates[].status` is FOUND, NOT_FOUND or AMBIGUOUS. **Show unknown values as unknown, never as 0.**
  - `flags` are worked out for the current declared values.
  - `error.retryable` drives the Retry button.
- **AI report:** exactly the §10A / OpenAPI `AiReportData` fields.
  - Evidence IDs look like `field:academics.pgPercent`, `doc:<id>`, `ocr:<docId>:v<ver>:x<extVer>:<field>`, `ocrstatus:…`, `def:<id>` and `note:<id>` (officer only).
  - Build links from `target.field` / `target.documentId`, never from model text.
  - Render `sourceText` and all model text as **plain text** (OCR text is untrusted).
  - `isStale: true` → show the stale banner and disable **Use draft**.

## 6. Errors (shared envelope)

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Bad body (including a client-supplied `audience`), or a PDF/unsupported type for OCR ("remains available for manual review") |
| 403 / 404 | `FORBIDDEN` / `NOT_FOUND` | Not the owner, wrong role or audience; unknown case or document |
| 409 | `CONFLICT` | Wrong lifecycle state, stale `expectedRevision`, stale `documentVersion` |
| 409 | `AI_SOURCE_CHANGED` | The case changed while the model was running; nothing is saved |
| 429 | `AI_RATE_LIMITED` / `OCR_BUSY` | With a `Retry-After` header |
| 503 | `AI_DISABLED` / `AI_UNAVAILABLE` / `AI_INVALID_OUTPUT` / `OCR_DISABLED` | Manual review stays available |
| 504 | `AI_TIMEOUT` | 30 s total deadline |

**Request to lead:** `OCR_DISABLED` and `OCR_BUSY` are new codes. Add them to `ERROR_CODES` and OpenAPI. The audit writer has no AI or OCR actions, so I did not write audit events. The stored `ocrExtractions` and `aiAnalyses` records keep who ran what and when; add audit actions if you want them in the audit log too.

## 7. Commands and what is not verified yet

```bash
cd server
npx vitest run src/modules/ocr src/modules/ai            # offline: fake recognizer/fetch, throwaway MongoDB
OCR_LIVE_TEST=1 npx vitest run src/modules/ocr/tests/ocr.worker.test.js   # real Tesseract on the fixture
node scripts/ocr-spike.js                                 # re-measure OCR on the 3 synthetic marksheets
node src/modules/ai/evaluation/runs/cli.js --write        # LIVE eval (needs AI_* in .env); writes results/
```

Not verified yet:
- **Live Groq:** the adapter is tested against recorded wire shapes only. Run the eval CLI once a key is in `.env`, then commit `results/`.
- **Real M3 data and mounting in the shared router:** they need M3's code and the lead's registry edit.
- **Multi-process deployments:** the queue, the de-duplication of in-flight runs and the cooldown live in one process. That is the agreed demo setup (one backend).
