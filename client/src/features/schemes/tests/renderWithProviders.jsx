import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SchemesApiProvider } from '../SchemesApiContext.jsx';

/**
 * Renders `element` at `route` (matched by `path`) with a fresh QueryClient and
 * a fake `request` function in place of the shared API client. Retries are
 * instant (retryDelay 0); the feature's own retry policy still applies.
 */
export function renderWithProviders(element, { request, route = '/', path = '*' } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: 0 }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SchemesApiProvider request={request}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path={path} element={element} />
          </Routes>
        </MemoryRouter>
      </SchemesApiProvider>
    </QueryClientProvider>,
  );
}

/** A request function that answers from a { 'GET /schemes': data | Error | () => ... } table. */
export function fakeRequest(table) {
  const calls = [];
  const request = async (path, { method = 'GET', body } = {}) => {
    calls.push({ method, path, body });
    const entry = table[`${method} ${path}`];
    const value = typeof entry === 'function' ? entry({ body, calls }) : entry;
    if (value instanceof Error) throw value;
    if (value === undefined) throw new Error(`no fake for ${method} ${path}`);
    return value;
  };
  request.calls = calls;
  return request;
}
