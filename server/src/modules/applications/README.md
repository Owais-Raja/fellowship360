# M3: applications, versioned documents, submit/resubmit (server core)

**Owner:** Sanvi (Member 2), issue #8. **Branch:** `feature/m3-applications-core`.
**Readers:** the lead (mounting), Gourav/M4 (OCR and AI ports), Shivangi/M5 (review ports and transition service), Akash/M6 (response shapes).
**Data:** synthetic only. The applicant screens (A4) are a separate, later PR.

## 1. What exists

| Area | Files | Covers |
|---|---|---|
| Request schemas | `applications.schemas.js` | Strict Zod bodies. Unknown keys (`status`, `revision`, `ownerId`, `derived`, …) are rejected. Declared data uses M2's field paths exactly |
| Service | `applications.service.js` | Drafts, revision checks, state machine, correction scope, uploads, submit/resubmit, M5 transition service, M4 read ports |
| Storage | `applications.models.js`, `applications.repository.{memory,mongoose}.js` | `applications` and `documents` collections. Both repositories pass one shared contract test |
| HTTP | `applications.routes.js`, `index.js` (`createApplicationsModule`) | The 8 M3 endpoints |
| Files | `../documents/fileType.js`, `storage.js`, `upload.js` | Magic-number type check, generated storage keys, disk and memory storage, Multer limits |

## 2. Lead: mounting (shared files; I did not edit them)

```js
// server/src/routes/index.js
import { createApplicationsModule } from '../modules/applications/index.js';

const applications = createApplicationsModule({ db: mongoose, env, schemes: schemes.service });
router.use(applications.router({ Router, authenticate: auth.authenticate }));
// M4: createOcrModule({ ..., ports: applications.aiPorts });
//     createAiModule({ ..., ports: { loadCase: applications.aiPorts.loadCase } });
// M5: pass applications.reviewPorts into createReviewService's ports (see §6).
```

- Mount at the `/api/v1` root. The routes use full paths (`/applications/...`, `/documents/...`), like M2 and M4.
- **Startup:** call `await applications.initialize()` once, which builds the unique indexes.
- **Client:** M2's `SchemeDetailPage` takes `getStartApplicationHref`. The applicant UI PR will provide the target route.
- **Transactions** need Atlas or a local replica set, the same requirement as registration.

## 3. Endpoints

All require `Authorization: Bearer <jwt>` and answer with `Cache-Control: no-store`. Errors use the shared envelope.

| Method and path | Who | Success | Main errors |
|---|---|---|---|
| `POST /applications` `{ schemeCode, cycleId }` | Applicant | 201 detail, `DRAFT`, `revision: 1` | 400 bad body or cycle/scheme mismatch; 404 `CYCLE_NOT_FOUND`; 409 duplicate or cycle not OPEN; 403 officer |
| `GET /applications/my` | Applicant | 200 list of summaries | 403 officer |
| `GET /applications/:id` | Owner | 200 detail | 403 not owner (officers read through M5); 404 |
| `PATCH /applications/:id` `{ expectedRevision, declaredData?, deficiencyResponses? }` | Owner | 200 detail, `revision + 1` | 400 invalid, protected or out-of-scope field; 409 stale revision or wrong status |
| `POST /applications/:id/submit` `{ expectedRevision }` | Owner | 200 detail, `SUBMITTED` | 400 with `fields` per missing field/document; 409 not DRAFT, stale, or cycle closed |
| `POST /applications/:id/resubmit` `{ expectedRevision }` | Owner | 200 detail, `RESUBMITTED` | 400 with `fields` per OPEN deficiency; 409 not NEEDS_CORRECTION or stale |
| `POST /applications/:id/documents` multipart `documentType`, `file`, `targetDeficiencyId?` | Owner | 201 `{ document, application: { id, status, revision } }` | 400 type/content/scope; 409 wrong status; 413 `PAYLOAD_TOO_LARGE` |
| `GET /documents/:id/content?version=N` | Owner; officer and admin once submitted (a DRAFT stays private, 404) | 200 binary; headers `Content-Type`, `X-Document-Version`, `Content-Disposition: inline` | 400 bad version; 403; 404 |

### Detail response (real output, NFST draft with all documents; trimmed to one document)

```json
{
  "data": {
    "id": "dbbddf58044c6f6ffe034a4f", "schemeCode": "NFST", "cycleId": "NFST-2026-27", "schemeVersion": "demo-v1",
    "status": "DRAFT", "revision": 7, "openDeficiencies": 0,
    "createdAt": "2026-12-06T10:00:01.000Z", "updatedAt": "2026-12-06T10:00:08.000Z", "submittedAt": null,
    "declaredData": {
      "profile": { "category": "ST", "dateOfBirth": "1998-01-20" },
      "academics": { "qualificationLevel": "PG", "pgPercent": 78 },
      "admission": { "programLevel": "PHD", "mode": "FULL_TIME" }
    },
    "evaluation": null,
    "documents": [{
      "id": "35d04fada2639c12bb45a171", "type": "MARKSHEET", "currentVersion": 1,
      "versions": [{ "version": 1, "isCurrent": true, "mediaType": "image/png", "sizeBytes": 20,
        "uploadedAt": "2026-12-06T10:00:07.000Z", "verificationStatus": "PENDING_REVIEW" }],
      "createdAt": "2026-12-06T10:00:07.000Z", "updatedAt": "2026-12-06T10:00:07.000Z"
    }],
    "deficiencies": [],
    "timeline": [{ "at": "2026-12-06T10:00:01.000Z", "from": null, "to": "DRAFT", "actorRole": "APPLICANT", "revision": 1 }],
    "requirements": {
      "demoLabel": "Demo configuration — official notification prevails.",
      "fields": ["profile.category", "academics.qualificationLevel", "admission.programLevel", "admission.mode", "academics.pgPercent"],
      "notRequiredWhen": [{ "field": "academics.pgPercent", "when": { "field": "academics.qualificationLevel", "equals": "UG" } }],
      "documents": [{ "type": "MARKSHEET", "label": "Postgraduate marksheet", "required": true,
        "documentId": "35d04fada2639c12bb45a171", "currentVersion": 1, "verificationStatus": "PENDING_REVIEW" }]
    },
    "editableFields": ["profile.category", "profile.dateOfBirth", "profile.familyIncome", "academics.qualificationLevel",
      "academics.qualifyingPercent", "academics.pgPercent", "admission.programLevel", "admission.mode", "admission.institutionQsRank"]
  },
  "meta": { "requestId": "…" }
}
```

- `requirements.notRequiredWhen` lists fields that are in `fields` but not needed for some answers. Today: the postgraduate percentage is not needed when the highest qualification is undergraduate (`UG`). The form applies it live; the submit check applies it on the server. An undergraduate can still submit: the NFST qualification rule records `FAIL` for the officer, it does not block (PROJECT-CONTEXT §5). A scheme without such a field returns `[]`.
- After submission, `evaluation` is `{ outcome, inputSource: "DECLARED", schemeVersion, evaluatedAt }`.
- A deficiency in the applicant view is `{ id, status, target: { field?, documentId?, documentVersion? }, reason, expectedAction, response: { note, documentId, documentVersion, respondedAt } | null, createdAt, resolvedAt }`. Officer identity is never included.
- `editableFields` lists all declared paths in DRAFT, only the targeted fields in NEEDS_CORRECTION, and none otherwise. The UI can use it to lock inputs.
- `GET /applications/my` items: `{ id, schemeCode, cycleId, schemeVersion, status, revision, openDeficiencies, createdAt, updatedAt, submittedAt }`.

### Submit blocked (real output, empty NOS draft)

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Complete the required fields and documents before submitting",
  "fields": { "declaredData.profile.category": "Required before submission", "declaredData.profile.familyIncome": "Required before submission",
    "declaredData.academics.qualifyingPercent": "Required before submission", "declaredData.admission.programLevel": "Required before submission",
    "declaredData.profile.dateOfBirth": "Required before submission", "declaredData.admission.institutionQsRank": "Required before submission",
    "documents.PHOTO": "Upload this document before submission", "documents.INCOME_CERTIFICATE": "Upload this document before submission" } },
  "meta": { "requestId": "…" } }
```

(Trimmed: the real response lists all six missing documents.)

## 4. Rules and decisions

- **Required fields are not hard-coded.** They are the fields referenced by the cycle's rules (`schemes.getRuleSources`) plus the merit sort keys. `derived.ageYears` maps to `profile.dateOfBirth`. Required documents come from `getCycleConfiguration().documentRequirements`.
- **Eligibility** runs through `schemes.evaluateForCycle` with the application's **recorded** `schemeVersion`, on submit and on resubmit. FAIL and UNKNOWN are stored and never block.
- **Revision.** Every applicant or officer write adds 1, including uploads. Each write is a conditional update on the revision that was read, so a concurrent write gets 409. A PATCH that changes nothing returns the same revision and writes nothing.
- **Repeat submit** returns 409 because the status is no longer DRAFT. It writes no second record or audit event.
- **Correction scope.** In NEEDS_CORRECTION, PATCH may change only fields targeted by OPEN or RESPONDED deficiencies. Anything else is 400 with `fields`. Changing a targeted field marks that deficiency RESPONDED. So does a `deficiencyResponses` note, or an upload with `targetDeficiencyId`, which is required in this state and must target that document. Resubmit requires no OPEN deficiency. Only the officer port resolves.
- **Documents.** One stable `id` per application and type, and a replacement adds `version` N+1. Each version keeps its own key, media type, size and `verificationStatus`, which always starts as `PENDING_REVIEW`; nothing is inherited. Old versions stay readable with `?version=N`. Content is detected by magic number (JPG, PNG, PDF). The client file name and `Content-Type` are ignored. Keys look like `<applicationId>/<uuid>.<ext>` and are relative to `UPLOAD_DIR`. If the database write fails, the file is deleted, unless a saved version already points to it (the commit may have succeeded).
- **Audit.** Every mutation writes its audit event in the same transaction: `DRAFT_SAVED`, `DOCUMENT_UPLOADED`, `CORRECTION_RESPONDED` (on APPLICATION or DEFICIENCY), `APPLICATION_SUBMITTED` and `APPLICATION_RESUBMITTED`. Events carry field names only, never values or file contents. A failed audit write rolls the change back; this is tested on a real MongoDB replica set.
- **Access.** Applicant routes are owner-only through `assertEntityAccess`, so another applicant gets **403**, as do officers. Unknown or invalid IDs get 404. Document content also allows officers and admins, but not for a DRAFT, matching `getCase`. The owner always comes from the database. Uploads check ID, owner and status **before** the file body is buffered.

## 5. M4 ports (`applications.aiPorts`): read-only, exactly the shapes in `docs/m4-ocr-ai-handoff.md` §3

```text
getDocumentContext(documentId) -> { document: { id, applicationId, type, version, mediaType },
                                   application: { id, ownerId, status, schemeCode, declared } } | null
readDocumentContent({ documentId, version }) -> Buffer   (404 AppError for an unknown version)
loadCase(applicationId) -> { application: { id, ownerId, status, revision, cycleId, schemeCode, schemeVersion, declared },
                             documents: [{ id, type, version, isCurrent: true, verificationStatus }],   // current versions only
                             deficiencies: [{ id, status, target: { field?, documentId? }, reason, expectedAction?, sourceDocumentVersion? }],
                             reviewNotes } | null
```

`reviewNotes` comes from an optional `loadReviewNotes(applicationId)` that the lead passes to `createApplicationsModule`. It is M5's data, and it defaults to `[]`.

## 6. M5 ports and transition service (`applications.reviewPorts`)

| Port | Behaviour |
|---|---|
| `listCases({ schemeCode?, status? })` | Non-DRAFT cases: `{ id, schemeCode, cycleId, status, revision, openDeficiencies, submittedAt, updatedAt }` |
| `getCase(id)` | `{ application, documents, deficiencies, documentRequirements, allowedFieldTargets, allowedConfirmedInputFields }`, or null for unknown or DRAFT. `documents` lists **every version** with `isCurrent`. M5 adds its own `review` |
| `getCaseByDocument(id)`, `getCaseByDeficiency(id)` | Resolve the application from the database |
| `transitionApplication({ applicationId, expectedRevision, to, actor, deficiencies?, session? })` | Officer/admin only. `to` ∈ UNDER_REVIEW, NEEDS_CORRECTION, APPROVED, REJECTED, checked against `ALLOWED_APPLICATION_TRANSITIONS`. NEEDS_CORRECTION needs 1–20 `{ target: { field?, documentId?, documentVersion? }, reason, expectedAction? }`. A stale `documentVersion` gets 409. APPROVED is refused while any deficiency is OPEN or RESPONDED. Returns the saved case |
| `resolveDeficiency({ deficiencyId, expectedRevision, actor, session? })` | UNDER_REVIEW only; RESPONDED → RESOLVED |
| `recordReviewConfirmation({ applicationId, expectedRevision, actor, session? })` | UNDER_REVIEW only; advances the application revision for an M5 confirmed-input save without changing status |
| `recordDocumentVerification({ documentId, documentVersion, status, expectedRevision, actor, session? })` | UNDER_REVIEW only; exact current version; `VERIFIED_BY_OFFICER` or `NEEDS_CORRECTION` |

- Each call increments `revision` once. A stale `expectedRevision` gets 409.
- Pass M5's transaction `session`; without one, M3 opens its own.
- **These ports write no audit event.** M5's `apply()` writes `REVIEW_STARTED`, `CORRECTION_REQUESTED`, `DOCUMENT_VERIFIED`, `CORRECTION_RESOLVED`, `INPUTS_CONFIRMED` or `SCRUTINY_*` in the same session, so nothing is logged twice.

## 7. Open questions (proposals: please confirm or correct)

1. **Lead + Shivangi:** M3 stores deficiencies on the application document, and M5 creates and resolves them through the ports above. This keeps a single owner of application state. Is that agreed?
2. **Shivangi:** the `transitionApplication` signature and "M5 audits officer actions" (§6).
3. **Shivangi:** invalidating confirmed inputs. M3 increments `revision` on every declared-data change, and M5 can compare confirmed values with `declaredData`. Do you need an explicit `changedFields` signal?
4. **Lead:** another applicant's record returns **403**, using the shared `assertEntityAccess`, which M4 already expects. Confirm, or switch to 404.
5. **Lead:** add the response shapes in §3 to `docs/openapi.yaml`. The old PATCH example uses `academics.qualifyingPercent` for NFST, but M2 uses `academics.pgPercent`.
6. **Lead:** the seed entrypoint for application and document fixtures (Applicant A/B/C) is still to do. It needs the guarded `UPLOAD_DIR` pairing.
7. **Lead:** dependency check. The code review flagged known denial-of-service issues in multer 1.x (the lockfile has `1.4.5-lts.2`) and suggested `multer@^2`. `npm audit` on this lockfile does not list multer, so please verify. `package.json` and the lockfile are yours, so I did not change them. The upload code needs no changes for 2.x.
8. **Lead:** pass `db: mongoose` (the default instance). The default `appendAudit` writes through the default connection, so a separate `createConnection` would need an audit writer bound to that connection.
9. **Shivangi:** a correction can target a field or an **existing** document. Asking for a document that was never uploaded (an optional one) is not supported yet. Is it needed for the demo?

## 8. Checks run (Node 23.7.0 locally; CI runs Node 22)

```bash
cd server && npx vitest run src/modules/applications src/modules/documents   # 7 files, 55 tests passed
npm run lint    # 0 errors; 2 warnings already present in M2 client files
npm test        # server Vitest 106 passed (51 existing + 55 new), M2 node tests 196 passed, client 51 passed
npm run build   # passed
```

Persistence tests run on a throwaway `mongodb-memory-server` replica set and never use `MONGODB_URI`.

**Not verified yet:**
- Atlas and the real mounting in `routes/index.js`. Both need the lead.
- Integration with M4's and M5's real modules. Their PRs are not merged.
- The applicant UI, which is the next PR.
