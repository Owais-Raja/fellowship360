// Data access for the applicant screens (M3). By default it uses the shared
// apiRequest (in-memory token, ApiError with code/fields/requestId). Tests and
// the lead can plug in another `request` through <ApplicationsApiProvider>.
//
// request(path, { method?, body?, signal? }) -> Promise<data>   (body may be FormData)
// fetchContent(path, { signal? }) -> Promise<Blob>             (document binaries are not JSON)

import { ApiError, apiRequest, getAccessToken } from '../../api/client.js';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export const sharedRequest = async (path, options) => (await apiRequest(path, options)).data;

/** Streams an authorized document version as a Blob. The token goes in a header, never in the URL. */
export async function fetchDocumentContent(path, { signal } = {}) {
  const token = getAccessToken();
  const response = await fetch(`${API_BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiError({
      status: response.status,
      code: payload?.error?.code || 'REQUEST_FAILED',
      message: payload?.error?.message || 'The document could not be opened.',
      requestId: payload?.meta?.requestId || response.headers.get('x-request-id')
    });
  }
  return response.blob();
}

const id = (value) => encodeURIComponent(value);

export function createApplicationsApi(request = sharedRequest, { fetchContent = fetchDocumentContent } = {}) {
  return {
    listOpenSchemes: ({ signal } = {}) => request('/schemes', { signal }),
    listMine: ({ signal } = {}) => request('/applications/my', { signal }),
    get: (applicationId, { signal } = {}) => request(`/applications/${id(applicationId)}`, { signal }),
    create: ({ schemeCode, cycleId }) => request('/applications', { method: 'POST', body: { schemeCode, cycleId } }),
    save: (applicationId, { expectedRevision, declaredData, deficiencyResponses }) => request(`/applications/${id(applicationId)}`, {
      method: 'PATCH',
      body: {
        expectedRevision,
        ...(declaredData ? { declaredData } : {}),
        ...(deficiencyResponses ? { deficiencyResponses } : {})
      }
    }),
    submit: (applicationId, { expectedRevision }) => request(`/applications/${id(applicationId)}/submit`, { method: 'POST', body: { expectedRevision } }),
    resubmit: (applicationId, { expectedRevision }) => request(`/applications/${id(applicationId)}/resubmit`, { method: 'POST', body: { expectedRevision } }),
    upload: (applicationId, { documentType, file, targetDeficiencyId }) => {
      const form = new FormData();
      form.append('documentType', documentType);
      if (targetDeficiencyId) form.append('targetDeficiencyId', targetDeficiencyId);
      form.append('file', file);
      return request(`/applications/${id(applicationId)}/documents`, { method: 'POST', body: form });
    },
    openDocument: (documentId, version, { signal } = {}) =>
      fetchContent(`/documents/${id(documentId)}/content?version=${encodeURIComponent(version)}`, { signal }),
    // M4's applicant AI check. The server derives the audience; it is never sent.
    getAiCheck: (applicationId, { signal } = {}) => request(`/applications/${id(applicationId)}/ai-check`, { signal }),
    runAiCheck: (applicationId, { expectedRevision }) =>
      request(`/applications/${id(applicationId)}/ai-check`, { method: 'POST', body: { expectedRevision } })
  };
}
