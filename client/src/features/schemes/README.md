# Scheme UI (M2, S4)

The scheme list, scheme detail and eligibility result UI. Every scheme value (rules, limits, documents, merit, demo label) comes from the API, so NFST and NOS share the same screens.

## Wiring (lead)

```jsx
import { schemesRoutes, SchemesApiProvider } from './features/schemes';

// Inside the signed-in layout route:
children: [...schemesRoutes /* /schemes, /schemes/:code */, ...]

// Plug in the shared API client: request(path, { method, body, signal }) -> data.
// It should throw errors carrying status/code/message/fields/requestId.
<SchemesApiProvider request={sharedClient.request}>…</SchemesApiProvider>
```

Without a provider, the feature falls back to `fetch('/api/v1…')` with no auth header. For local development without a backend, add `schemesHandlers` from `mocks/handlers.js` to the MSW worker. The mocks answer only the documented example requests and return 501 `MOCK_NOT_AVAILABLE` for any other evaluation; they never invent a result.

Dependencies used: `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`. Tests also use `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event` and `msw`. This feature was verified with react 19.3.1, react-router-dom 7.18.7, @tanstack/react-query 5.108.4, vitest 4.1.12, jsdom 29.1.1, @testing-library/react 16.3.3, msw 2.15.0 and @vitejs/plugin-react 6.3.1. Styling uses Tailwind utility classes.

## Using the result component (Member 2 / M3 and Member 4 / M5)

```jsx
import { EligibilityResult, useEvaluateEligibility, useScheme } from './features/schemes';

// M3: applicant summary (declared values)
const evaluate = useEvaluateEligibility();
evaluate.mutate({ code: 'NOS', cycleId: application.cycleId, inputs: savedDraftInputs });
<EligibilityResult
  result={evaluate.data}
  rules={scheme?.rules}                       // optional: show checks in configured order
  getFieldHref={(field) => `#field-${field}`} // optional: your form's field anchors
/>

// M5: officer view of a server-side evaluateForCycle(..., 'OFFICER_CONFIRMED') result
<EligibilityResult result={confirmedEvaluation} audience="OFFICER" />
```

- The component **only displays** the backend result; it never recalculates or changes outcomes. `audience` changes wording only.
- "Needs attention" lists only the checks that affect the outcome. An option inside an "any" group that another option already satisfies is marked "not needed".
- For the age check, `getFieldHref` is called with `profile.dateOfBirth`, because that is the field the applicant can fix.
- "Start application" links to `/applications/new?cycleId=…` by default. M3 can change this with `<SchemeDetailPage getStartApplicationHref={(cycle) => …} />`.

## Tests

`tests/` (Vitest + Testing Library): explanation text for every operator/outcome/reason, the result tree and relevance, all screen states (loading, empty, error with retry, 404), the fetch client against the MSW handlers, and a contract test that the mock fixtures still equal the server's output. If that contract test fails, regenerate `mocks/schemeFixtures.json` from the server.
