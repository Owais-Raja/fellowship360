# Member 4 review handoff (R1–R5 module)

This branch is synced with `dev`, including the shared starter scaffold, `docs/openapi.yaml`, auth/audit and M2 schemes. This module supplies review operations, all nine officer route handlers, a service, and synthetic ports without creating a second production application status store.

`review.mjs` prepares version-checked review actions for an authorized officer/admin. The integration layer must persist each action and its audit event together, and call Member 2's application transition service for `start-review` and correction requests. Reads must use `officerReviewSnapshot` without writes. Route handlers must authenticate and authorize before loading cases or files; these pure functions provide a second guard, not complete HTTP access control.

The `validateAnalysis` callback must verify AI provenance against the current officer analysis, case, audience and source fingerprint. Without that callback, AI-assisted deficiency submission fails closed. A manual deficiency does not need AI provenance. Applicant correction responses should use `applicantDeficiencies`, which leaves out internal review details.

Deficiency targets may contain a field, a document, or both, matching the approved AI target and OpenAPI shapes. Any document target must include the exact current `documentVersion`. The HTTP adapter maps internal review validation failures to the shared `VALIDATION_ERROR` code and state/version conflicts to `CONFLICT`.

`decisions.mjs` provides the scrutiny approval gate and merit preview. The eligibility callback must invoke Member 1's deterministic evaluator on current confirmed values. The merit preview reads the published scheme's `sortKeys`, checks current verified source versions, ranks exact ties by competition rank, and gives explicit exclusion reasons. Production persistence and mounting in the shared route registry remain integration work.

## Required ports

`createReviewService({ ports, clock })` takes these functions:

| Port | Required behavior |
| --- | --- |
| `listCases({ schemeCode, status })` | Return officer queue DTOs without writes. |
| `getCase(id)` | Return `{ application, documents, deficiencies, review, documentRequirements, allowedFieldTargets, allowedConfirmedInputFields }` or null. Application has `id`, `revision`, `status`, `cycleId`, `schemeCode`, `schemeVersion`; documents carry exact `version`, `isCurrent`, `verificationStatus`; review carries `confirmedInputs`. Allowed fields come from the published scheme and current correction scope. |
| `getCaseByDocument(id)`, `getCaseByDeficiency(id)` | Resolve the owning case or null; never trust an application ID supplied by the client. |
| `getCycleCases(cycleId)` | Return `{ schemeVersion, meritStrategy, cases }` for the published cycle. |
| `getAnalysis(id)` | Return the current officer analysis with `applicationId`, `audience`, `sourceFingerprint`, `current`, or null. |
| `evaluateConfirmed(caseRecord, inputs)` | Call M2's deterministic evaluator using current confirmed values and the case's immutable scheme version; return `PASS`, `FAIL`, or `UNKNOWN`. |
| `apply(command)` | Atomically recheck `expectedRevision`, current document versions, AI provenance and application state; persist review change and safe audit event; invoke M3's transition service for `START_REVIEW`, `REQUEST_CORRECTIONS`, and `DECIDE`. Return the saved case. Never return success before persistence completes. |

`command` is `{ type, applicationId, expectedRevision, payload, actorId, at }`. Types are `START_REVIEW`, `REQUEST_CORRECTIONS`, `VERIFY_DOCUMENT`, `RESOLVE_DEFICIENCY`, `CONFIRM_INPUTS`, and `DECIDE`. The synthetic `fixtures/memoryPorts.mjs` adapter is only a contract/test fixture. It must never be used as the production store.

Mount `createOfficerRouter({ Router, authenticate, service })` under `/api/v1/officer` from the lead-owned route registry. `authenticate` must populate `req.user` from the backend token. The router and service both reject applicants. The client exposes `createOfficerReviewApi(sharedApiRequest)` and `OfficerReviewApp`; the lead-owned AppRouter can mount the page under an officer-only route. Pass Member 5's `EvidencePanel` and `AiAnalysisPanel` when available. The client can use a plain fallback while those panels are unfinished.

The officer page supports queue filters, explicit start review, AI analysis, editable draft correction, manual correction, exact-version verification, responded deficiency resolution, confirmed inputs, scrutiny decisions, and illustrative merit preview. AI failure leaves the manual forms available. The AI draft action only populates the correction form; the separate Send correction button invokes the normal deficiency endpoint.

The synthetic examples in `fixtures/api-examples.json` follow the current OpenAPI request shapes. One contract detail remains to agree: this module requires `expectedAction` for an applicant-useful correction, while OpenAPI currently only requires `target` and `reason`. The shared contract still needs approval of exact response fields, IDs, the transition interface, the document handle, audit persistence, and AI snapshot lookup. A passing fixture suite proves the module contract, not MongoDB persistence, real AI, or the full application journey.
