# Dashboard screens (M6, Member 5)

Two screens that show server-computed counts. All data is synthetic.

| Screen | Who | Server route | Shows |
|---|---|---|---|
| `ApplicantDashboard` | Applicant | `GET /dashboard/applicant` | Own applications, status, corrections waiting, link to each application |
| `OfficerDashboard` | Officer, admin | `GET /dashboard/officer` | Workload numbers and one count card per scheme and status; each card links to the filtered review queue |

The screens only display what the server returns. Who may see what is decided on the server (the applicant route returns only the caller's own applications), not by hiding things here.

## Mounting (lead: `client/src/routes/AppRouter.jsx` and `Layout.jsx`, both lead-owned)

```jsx
import { ApplicantDashboard, OfficerDashboard, createDashboardApi } from '../features/dashboard';
const dashboardApi = createDashboardApi(apiRequest);

<Route element={<RequireAuth roles={['APPLICANT']} />}>
  <Route path="/dashboard" element={<ApplicantDashboard api={dashboardApi} />} />
</Route>
<Route element={<RequireAuth roles={['OFFICER', 'ADMIN']} />}>
  <Route path="/officer/dashboard" element={<OfficerDashboard api={dashboardApi} />} />
</Route>
```

Add a "Dashboard" link in the header for each role, pointing at the route above.

## Cards link to the filtered queue

A card links to `/officer/review?schemeCode=NFST&status=SUBMITTED`. The names are the ones the server's `queueFilter` uses (and `GET /officer/applications` accepts). **Member 4:** `OfficerReviewApp` keeps its filters in React state, so it ignores these query parameters today. To make the link land on the filtered list, start its `filters` state from `useSearchParams()` (`schemeCode`, `status`). Until then a card opens the unfiltered queue.

## Checks

`tests/dashboard.test.jsx` (13) renders both screens from the published server examples (`server/src/modules/reports/fixtures/dashboard-examples.json`): totals, status, corrections, link targets, empty, loading, error and retry (a 4xx is not retried, a 5xx is retried twice), plain-text rendering, and the card links.
