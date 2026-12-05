import { createContext, useContext, useMemo } from 'react';
import { createApplicationsApi } from './api.js';

const ApplicationsApiContext = createContext(createApplicationsApi());

/**
 * Optional: the feature already uses the shared apiRequest. Tests (or the lead)
 * can supply another request/fetchContent pair:
 *   <ApplicationsApiProvider request={fake} fetchContent={fakeBlob}>…</ApplicationsApiProvider>
 */
export function ApplicationsApiProvider({ request, fetchContent, children }) {
  const api = useMemo(() => createApplicationsApi(request, fetchContent ? { fetchContent } : undefined), [request, fetchContent]);
  return <ApplicationsApiContext.Provider value={api}>{children}</ApplicationsApiContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApplicationsApi() {
  return useContext(ApplicationsApiContext);
}
