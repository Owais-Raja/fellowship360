# AI and evidence panels (M6, Member 5)

Status: **D2 panels built against synthetic fixtures** (not yet against live API responses). Import them from the feature entry points:

```js
import { AiAnalysisPanel, deriveAiPanelState } from '../features/ai';
import { EvidencePanel } from '../features/ocr';
```

**Optional props added in D2 (beyond the agreed props; all optional, so the agreed calls still work):**
- `AiAnalysisPanel` `error`: the last `ApiError`, used for the failure message and retry. Already listed in the D1 contract below.
- `AiAnalysisPanel` `audience` (`'OFFICER'` | `'APPLICANT'`): wording only, used before any report exists. Once a report exists, `report.audience` wins.
- `EvidencePanel` `retrying`: disables the retry button while the parent's request runs.

**Preview (dev only):** run `npm run dev`, then open http://localhost:5173/src/features/ai/preview/index.html. It shows every fixture state with a callback log. It is not an app route and is not in the production build.

Both panels are **presentation only**. The parent screen fetches data, runs mutations and is responsible for authorization. Hiding a field in a panel is not a privacy control: applicant screens must pass the server-filtered applicant report.

## `AiAnalysisPanel`

```jsx
<AiAnalysisPanel
  report={report}        // AiReportData (openapi.yaml) or null
  state={state}          // AI_PANEL_STATE, use deriveAiPanelState()
  error={error}          // ApiError from the last POST, or null
  onRun={() => …}        // POST …/ai-check or …/ai-analysis with { expectedRevision }
  onRetry={() => …}      // same as onRun after a failure; may be omitted
  onUseDraft={(draft) => …}    // OFFICER screens only; fills your deficiency form. Not Send.
  onOpenTarget={(target) => …} // { field?, documentId? } from a validated finding; you scroll/link
/>
```

| `state` | When | Panel shows |
|---|---|---|
| `IDLE` | GET returned `data: null` | Run button |
| `LOADING` | POST in flight | Progress; Run disabled (no repeat clicks) |
| `READY` | Current `COMPLETED` report | Summary, checklist, rule checks, findings with evidence, limitations, drafts (officer) |
| `STALE` | `report.isStale === true` | Report with a stale banner; **Use draft disabled**; Run again |
| `UNAVAILABLE` | `AI_DISABLED`, `AI_UNAVAILABLE`, `AI_RATE_LIMITED` | Short message; manual review continues |
| `ERROR` | `AI_TIMEOUT`, `AI_INVALID_OUTPUT`, `AI_SOURCE_CHANGED`, 409, network, unknown | Short message + retry where `describeAiError().retryable` |

Helpers in `panelContract.js`:

- `deriveAiPanelState({ report, isRunning, error })`: precedence is running → error → no report → stale → failed → ready. If a rerun fails, the panel shows the failure, not the old report as if it were current.
- `describeAiError(error)`: fixed plain-text title/message per error code. Server messages are not shown verbatim.
- `canUseDraft({ report, state })`: true only for a `READY`, `COMPLETED`, non-stale **OFFICER** report.
- `isFixtureReport(report)`: mock reports use `provider: 'fixture'` and are labelled "Fixture — not live AI output".

Rules the D2 components will follow:

- Text is rendered as plain React text. No `dangerouslySetInnerHTML`, no model-supplied URLs. Links come from `onOpenTarget(target)`, built by the parent from validated targets.
- `cached: true` shows "Cached result" plus `generatedAt`.
- Applicant screens: do not pass `onUseDraft`. Applicant reports always have `correctionDrafts: []`.
- AI output is advisory. The panel never verifies documents, writes deficiencies or changes status.

### Officer wiring example (Member 4)

```jsx
const state = deriveAiPanelState({ report: analysis, isRunning: analyse.isPending, error: analyse.error });
<AiAnalysisPanel
  report={analysis}
  state={state}
  error={analyse.error}
  onRun={() => analyse.mutate(review.revision)}
  onRetry={() => analyse.mutate(review.revision)}
  onUseDraft={(draft) => fillCorrectionForm({
    field: draft.target.field, documentId: draft.target.documentId, reason: draft.message,
    aiProvenance: { analysisId: analysis.analysisId, sourceFingerprint: analysis.sourceFingerprint }
  })}
  onOpenTarget={scrollToTarget}
/>
```

## `EvidencePanel`

```jsx
<EvidencePanel
  document={document}     // { id, type, version, isCurrent, verificationStatus } (M5 review DTO)
  extraction={extraction} // GET /documents/:id/extraction data (Member 3's DTO), or null
  declared={{ percentage: 78 }} // optional: current declared values, keyed by candidate field
  onRetry={() => …}       // POST /documents/:id/extract; omit when the caller may not run OCR
/>
```

Shows the document type, version and verification status; the OCR status; one row per `candidates[]` entry (declared value, value read, the source line it came from, confidence); the server's `flags[]` (`LOW_CONFIDENCE`, `VALUE_MISMATCH` with the difference); the overall `meanConfidence`, engine and time; and the raw text, collapsed and labelled untrusted. A "synthetic fallback" note appears when `source` is `PREPROCESSED_SYNTHETIC`. `NOT_FOUND` and `AMBIGUOUS` candidates say "check manually"; no value is guessed. The panel does not compute flags.

An extraction is hidden if its `documentVersion` differs from `document.version` or if `isCurrentVersion` is `false`.

**Declared values.** Member 3's DTO includes a declared value only inside a `VALUE_MISMATCH` flag. For the other rows the parent passes `declared` (from the application it already loaded). If neither gives a value, the panel shows "Not provided".

**Extraction DTO:** Member 3's `ocrExtractionSchema` (`server/src/modules/ocr/contracts.js`), published on `feature/m4-ocr-worker-ai-endpoints`. **Not yet merged to `dev`.** `../ocr/tests/extractionFixtures.test.js` checks the fixtures against copied key lists and flag rules; once the schema is merged it should import `ocrExtractionSchema` directly.

## Fixtures

| Export | File | Covers |
|---|---|---|
| `aiReportFixtures` | `mocks/aiReportFixtures.js` | `applicantClean`, `officerMismatch`, `officerMismatchCached`, `officerMismatchStale`, `applicantMissingDocument`, `officerUnreadableOcr`, `officerAfterReplacement`, `officerPromptInjection` |
| `aiErrorFixtures` | same | 429 rate limited, 503 unavailable / disabled / invalid output, 504 timeout, 409 source changed / stale revision |
| `aiNoReportFixture` | same | GET with no report (`data: null`) |
| `extractionFixtures` | `../ocr/mocks/extractionFixtures.js` | clean, mismatch (Member 3's example values), exactly-1 boundary, low confidence, value not found, ambiguous value, processing, failed, not started, replacement pending, synthetic fallback |

The AI fixture snapshots are copied verbatim from the lead's `server/src/modules/ai/evaluation/cases/eval-suite.json`. `tests/fixtures.contract.test.js` checks that every report has exactly the `AiReportData` fields in `docs/openapi.yaml`, passes the lead's `validateReport()`, and still matches its eval case.

These are **mock** reports for UI development. They are not live AI output and must not be seeded or shown as live results.

## Open questions (need owner answers)

1. **Prop mismatch with PR #2 (Member 4).** `OfficerReviewApp` renders `<EvidencePanel document={document} />`, with the extraction nested in `document.extraction`, and `<AiAnalysisPanel analysis={analysis} />`. The brief agrees `EvidencePanel({ extraction, document, onRetry })` and `AiAnalysisPanel({ report, state, onRun, onRetry, onUseDraft, onOpenTarget })`. Proposal: Member 4 adopts the props above; the panel then owns the drafts list and Use draft gating.
2. **NFST field in AI eval cases (lead).** `eval-suite.json` uses `academics.qualifyingPercent` for NFST cases, but the NFST scheme config and M5 use `academics.pgPercent`. Rule check IDs (`r1`, `nfst-cat`) also differ from the scheme rule IDs (`NFST.CATEGORY_ST`, …). These fixtures mirror the eval suite until the lead decides.
3. **Rule explanation (lead / Member 3).** The report `ruleChecks` example has only `{ checkId, outcome }`. To show a rule explanation, the panel needs `field` (present in the eval snapshots and kept in these fixtures) and the configured rule text. Please confirm whether the API will include them.
4. **`status: FAILED` reports (Member 3).** Will GET ever return a report with `status: FAILED`, or are failures only error envelopes? The panel treats a FAILED report as `ERROR`.
5. **Applicant-visible evidence kinds (lead).** Checked against the real server (D4): `APPLICATION_FIELD`, `DOCUMENT`, `DEFICIENCY`, `OCR_FIELD`, `OCR_STATUS`, `CHECKLIST`. `REVIEW_NOTE` is officer-only.
