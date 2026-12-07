# Applicant screens (M3, A4 and A5)

**Owner:** Sanvi (Member 2), issue #8. **Branch:** `feature/m3-applicant-screens`, stacked on #14, which provides the server API these screens call.

The screens let an applicant start a draft from M2's **Start application** link, save it explicitly, upload versioned documents, submit, follow the status timeline and answer corrections. Every scheme value (required fields, documents, demo label) comes from the API.

## Lead: wiring (shared files; I did not edit them)

```jsx
// client/src/routes/AppRouter.jsx
import { ApplicationPage, MyApplicationsPage, NewApplicationPage } from '../features/applications';

<Route element={<RequireAuth roles={['APPLICANT']} />}>
  <Route path="/applications" element={<MyApplicationsPage />} />
  <Route path="/applications/new" element={<NewApplicationPage />} />
  <Route path="/applications/:id" element={<ApplicationPage />} />
</Route>

// Turn on M2's link (its default already points to /applications/new?cycleId=…):
<Route path="/schemes/:code" element={<SchemeDetailPage />} />   // instead of getStartApplicationHref={null}
```

- Optional: a "My applications" link to `/applications` in `components/Layout.jsx`.
- No provider is required. The feature uses the shared `apiRequest` (in-memory token) and fetches document files with the token in a header, never in a URL.
- `<ApplicationsApiProvider request fetchContent>` exists for tests.

## Screens

| Route | Shows |
|---|---|
| `/applications` | The applicant's applications with status and open-correction count; empty, loading and error states |
| `/applications/new?cycleId=…` | Scheme, cycle and demo label. **Create draft** is an explicit click, so a reload never creates one. A duplicate (409) links to the existing application |
| `/applications/:id` | Status and help text, demo label, corrections panel, a 3-step view (details, documents, review and submit), and the timestamped timeline |

### Behaviour

- **Saving:**
  - Save is explicit, with a "Saved at …" confirmation.
  - Unsaved edits show a banner and a browser leave-page prompt. Submit is disabled until they are saved.
  - Only changed fields are sent. Numbers are sent as numbers (M2 does not convert `"78"`), and an emptied field is sent as `null`.
  - Client checks run first (number ranges); server field errors appear next to each field.
  - A stale revision (409) keeps the edits and offers **Reload latest version**.
- **Documents:** one row per scheme requirement, showing version and review status, plus version history with **View** for each exact version.
  - Uploads are checked for JPG/PNG/PDF and ≤ 5 MB before sending; the server checks the real bytes again.
  - A replacement becomes a new version.
- **Submitting:** a "still needed" checklist links to each field or document, then a confirmation step. If the server refuses, its blockers are listed. After submission the recorded rule outcome is shown, worded as "not a decision".
- **Corrections:** each request shows its exact target (field, document or both), the reason and what to do, with links to the item.
  - Only the targeted fields are editable, and only the targeted document has an upload, which sends `targetDeficiencyId`.
  - An optional note goes through `PATCH deficiencyResponses`.
  - Resubmit stays disabled while any correction is OPEN.
- **Links** to a field or document (corrections, checklist, AI findings) open the step that shows it and focus the item.
- **Final states** are read-only. APPROVED is labelled "Scrutiny approved" and explained as not a scholarship award.

## Check my application (A5)

Shown on **Review and submit** while the application is DRAFT or NEEDS_CORRECTION. It calls M4's endpoints:
- `GET /applications/:id/ai-check`: the latest report or `null`.
- `POST /applications/:id/ai-check` with `{ expectedRevision }`. `audience` is never sent.

- **Optional and advisory:**
  - The check never edits fields and never blocks Submit; every message says the applicant can submit without it.
  - The panel states and their order follow M6's `AiAnalysisPanel` contract: running > error > none > stale > failed > ready (`aiCheck.js`, `components/CheckMyApplicationPanel.jsx`).
  - Once M6's panel is merged, the page can render it with the same `report`, `state`, `error`, `onRun` and `onOpenTarget` values, and this panel can be removed.
- **Runs on the saved revision:**
  - The button is disabled while there are unsaved edits and while a check is running.
  - Every save, upload or note refetches the GET, so the server's `isStale` drives a "results may be out of date" banner.
- **Errors:** each AI error code has fixed wording, and the server's text is not shown. `CONFLICT` and `AI_SOURCE_CHANGED` offer **Reload application**. A failed run is shown only for the revision it ran on.
- **Safety:**
  - Model text is rendered as plain React text.
  - Links come only from the finding's `target`.
  - Evidence is described in plain words; a missing value is shown as "unknown", never 0.
  - Mock reports carry `provider: 'fixture'` and are labelled "Fixture — not live AI output".
- **Correction mode:** a banner explains the scope. A finding about an item outside the correction request gets no edit link; it tells the applicant to mention it in the note to the officer.

## Mocks and tests

- `mocks/applicationFixtures.json` is **recorded from the real M3 server code** by `mocks/buildFixtures.js`. `tests/mocks.contract.test.js` fails if the two drift apart. To regenerate, run `node client/src/features/applications/mocks/writeFixtures.mjs`.
- `mocks/handlers.js` contains MSW handlers that serve only recorded responses. Any other write returns 501 `MOCK_NOT_AVAILABLE`, so the mocks never invent a result.
- `mocks/aiCheckFixtures.js` contains applicant AI reports. M4 is not merged, so they cannot be recorded from the server. Instead `tests/aiCheckFixtures.contract.test.js` checks each report against:
  - the server's own `validateReport` (APPLICANT audience)
  - the OpenAPI `AiReportData` required fields
  - the recorded application they refer to (same ID, revision, scheme version and document IDs)
- Tests: `aiCheck.test.jsx` (check logic, panel states, correction mode and step links), `fields.test.js` (form logic), `api.test.js` (paths, bodies, multipart), `pages.test.jsx` (the screens, driven by the recorded fixtures) and `mocks.contract.test.js`.

## Not in this PR

- M6's shared `AiAnalysisPanel` is not used yet: it is still on an unmerged branch.
- The optional OCR "Extract fields" button (`/documents/:id/extract`) is not included.
- No browser visual review yet. The routes are not wired until the lead edits `AppRouter.jsx`.
