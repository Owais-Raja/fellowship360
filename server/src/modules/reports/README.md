# Reports / dashboards (M6, Member 5)

Status: **D2 routes built and tested with a synthetic record source. Not yet mounted, and not yet connected to real application records.**

## Mounting (lead, reserved M6 line in `server/src/routes/index.js`)

```js
import { createDashboardRouter } from '../modules/reports/index.js';
router.use(createDashboardRouter({ Router, requireAuth: auth.authenticate, source: dashboardSource }));
```

Leave `source` out until a real source exists: both routes then answer `503 DASHBOARD_UNAVAILABLE` rather than showing synthetic numbers as real. `createScenarioSource()` is for tests and local development only.

| Route | Who | Returns |
|---|---|---|
| `GET /dashboard/applicant` | APPLICANT only (others 403) | The caller's own applications |
| `GET /dashboard/officer` | OFFICER, ADMIN (others 403) | Counts over all submitted demo cases |

Both send `Cache-Control: no-store`. A malformed source record is a `500`, never a `400`.

## Record source (needs Member 2, with deficiency data from Member 4)

```js
{
  listApplicantRecords(userId) // records where ownerId === userId (filter in the query)
  listReviewerRecords()        // all records
}
// each record (dashboardRecordSchema in dashboard.service.js):
{ applicationId, ownerId, schemeCode, cycleId, status, revision, updatedAt,
  deficiencies: [{ status }],             // all deficiencies on the application
  currentDocuments: [{ verificationStatus }] } // current versions only
```

The applicant service filters by `ownerId` a second time, so a faulty source still cannot leak another applicant's record.

## Files

- `dashboard.contracts.js`: Zod schemas for both responses (strict: no extra fields).
- `dashboard.service.js`: pure counting functions and the record schema.
- `dashboard.routes.js`: the two routes (auth, role check, source, response).
- `sources/scenarioSource.js`: synthetic source built from the scenario matrix.
- `fixtures/dashboard-examples.json`: request/response examples, including empty, 401 and 403. Proposed for `docs/openapi.yaml`, which the lead owns.
- `../demo/scenarios.js`: the synthetic scenario matrix (15 cases across NFST/NOS and every application status) for the D3 seed module.

## Rules

- Counts come from server-side queries over records the caller is authorized to see.
- Applicant: own applications only. `openCorrections` counts OPEN deficiencies.
- Officer/admin: all submitted demo cases. **DRAFT is not counted** (proposal; lead to confirm). `cards[].queueFilter` uses the query parameters of `GET /officer/applications` (`schemeCode`, `status`), so a card links to the filtered queue.
- `workload.documentsPendingReview` counts current document versions in PENDING_REVIEW on SUBMITTED, RESUBMITTED and UNDER_REVIEW cases.

`tests/dashboard.contracts.test.js` recomputes the officer example from the scenario matrix, so the example counts always match what the seed will install. This is the starting point for the D5 "expected counts" check.

## Scenario matrix summary

| ID | Scheme | Status | Purpose |
|---|---|---|---|
| nfst-a-clean | NFST | APPROVED | Clear case; merit rank 1 (tie) |
| nfst-b-mismatch | NFST | DRAFT | Live demo: declared 78 vs OCR 72; prepared replacement v2 |
| nfst-c-correction | NFST | NEEDS_CORRECTION | Open marksheet deficiency |
| nfst-d-resubmitted | NFST | RESUBMITTED | Replacement v2 pending review; old AI report stale |
| nfst-e-unreadable | NFST | UNDER_REVIEW | OCR failed; manual review |
| nfst-f-injection | NFST | UNDER_REVIEW | Prompt-injection text in document |
| nfst-g-tied | NFST | APPROVED | Shares rank 1 with nfst-a |
| nfst-h-incomplete | NFST | APPROVED | Excluded from merit: no confirmed input |
| nfst-i-queued | NFST | SUBMITTED | Waiting in queue |
| nos-a-rank1 | NOS | APPROVED | QS 120 → rank 1 |
| nos-b-tied / nos-c-tied | NOS | APPROVED | QS 250, 72% → both rank 2 |
| nos-d-secondary-key | NOS | APPROVED | QS 250, 68% → rank 4 |
| nos-e-missing-income | NOS | DRAFT | Income certificate missing |
| nos-f-rejected | NOS | REJECTED | Income 750,000 above 600,000 limit |

Open item for the lead: the matrix lives in `server/src/modules/demo/` as the M6 "synthetic fixture/seed module". Please confirm this path; the lead owns `scripts/seed.js`, which will import it in D3. QS ranks and institutions are synthetic and must be labelled as such.
