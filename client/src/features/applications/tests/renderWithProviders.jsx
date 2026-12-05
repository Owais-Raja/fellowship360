import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApplicationsApiProvider } from '../ApplicationsApiContext.jsx';
import { ApiError } from '../../../api/client.js';
import fixtures from '../mocks/applicationFixtures.json';
import * as Pages from '../index.js';

export { fixtures };

/** Renders the feature's routes at `route` with a fake request function in place of the shared API client. */
export function renderApp(route, { request, fetchContent = async () => new Blob(['synthetic']) }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: 0 }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApplicationsApiProvider request={request} fetchContent={fetchContent}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path="/applications" element={<Pages.MyApplicationsPage />} />
            <Route path="/applications/new" element={<Pages.NewApplicationPage />} />
            <Route path="/applications/:id" element={<Pages.ApplicationPage />} />
            <Route path="/schemes" element={<p>Schemes page</p>} />
          </Routes>
        </MemoryRouter>
      </ApplicationsApiProvider>
    </QueryClientProvider>
  );
}


/** Recorded server error body as the ApiError the shared client would throw. */
export function apiErrorFrom(status, recorded) {
  return new ApiError({ status, code: recorded.error.code, message: recorded.error.message, fields: recorded.error.fields ?? null, requestId: recorded.meta?.requestId ?? null });
}

/** A request function that answers from a { 'GET /path': data | Error | ({ body }) => value } table and records calls. */
export function fakeRequest(table) {
  const calls = [];
  const request = async (path, { method = 'GET', body } = {}) => {
    calls.push({ method, path, body });
    const entry = table[`${method} ${path}`];
    const value = typeof entry === 'function' ? await entry({ body, calls }) : entry;
    if (value instanceof Error) throw value;
    if (value === undefined) throw new Error(`no fake for ${method} ${path}`);
    return structuredClone(value);
  };
  request.calls = calls;
  return request;
}
