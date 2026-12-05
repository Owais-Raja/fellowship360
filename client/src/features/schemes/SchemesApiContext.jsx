import { createContext, useContext, useMemo } from 'react';
import { createFetchRequest, createSchemesApi } from './api.js';

const defaultApi = createSchemesApi(createFetchRequest());
const SchemesApiContext = createContext(defaultApi);

/**
 * Plug the shared API client (with auth headers and error parsing) into the
 * scheme feature:
 *   <SchemesApiProvider request={sharedClient.request}>...</SchemesApiProvider>
 */
export function SchemesApiProvider({ request, children }) {
  const api = useMemo(() => createSchemesApi(request), [request]);
  return <SchemesApiContext.Provider value={api}>{children}</SchemesApiContext.Provider>;
}

export function useSchemesApi() {
  return useContext(SchemesApiContext);
}
