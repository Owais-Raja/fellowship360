// Data access for the applicant screens (M3). By default it uses the shared
// apiRequest (in-memory token, ApiError with code/fields/requestId). Tests and
// the lead can plug in another `request` through <ApplicationsApiProvider>.
//
// request(path, { method?, body?, signal? }) -> Promise<data>   (body may be FormData)
// fetchContent(path, { signal? }) -> Promise<Blob>             (document binaries are not JSON)

import { apiRequest, fetchDocumentContent } from '../../api/client.js';

export { fetchDocumentContent };

export const sharedRequest = async (path, options) => (await apiRequest(path, options)).data;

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
    // Deleted now, or only a request for the officer, depending on how far the review has gone: see the outcome.
    remove: (applicationId, { expectedRevision }) => request(`/applications/${id(applicationId)}?expectedRevision=${encodeURIComponent(expectedRevision)}`, { method: 'DELETE' }),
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
