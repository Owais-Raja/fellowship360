import { fetchDocumentContent } from '../../api/client.js';

const id = (value) => encodeURIComponent(value);

// Pass the shared apiRequest function. It owns auth headers and error parsing.
export function createOfficerReviewApi(request, { fetchContent = fetchDocumentContent } = {}) {
  const data = async (path, options) => (await request(path, options)).data;
  return {
    queue: (filters = {}) => data(`/officer/applications?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString()}`),
    review: (applicationId) => data(`/officer/applications/${id(applicationId)}/review`),
    start: (applicationId, expectedRevision) => data(`/officer/applications/${id(applicationId)}/start-review`, { method: 'POST', body: { expectedRevision } }),
    latestAnalysis: (applicationId) => data(`/officer/applications/${id(applicationId)}/ai-analysis`),
    analyse: (applicationId, expectedRevision) => data(`/officer/applications/${id(applicationId)}/ai-analysis`, { method: 'POST', body: { expectedRevision } }),
    getExtraction: (documentId) => data(`/documents/${id(documentId)}/extraction`),
    extract: (documentId, body = {}) => data(`/documents/${id(documentId)}/extract`, { method: 'POST', body }),
    openDocument: (documentId, version, { signal } = {}) =>
      fetchContent(`/documents/${id(documentId)}/content?version=${encodeURIComponent(version)}`, { signal }),
    deficiency: (applicationId, expectedRevision, items) => data(`/officer/applications/${id(applicationId)}/deficiencies`, { method: 'POST', body: { expectedRevision, items } }),
    resolve: (deficiencyId, expectedRevision, resolutionNote) => data(`/officer/deficiencies/${id(deficiencyId)}/resolve`, { method: 'POST', body: { expectedRevision, resolutionNote } }),
    verify: (documentId, body) => data(`/officer/documents/${id(documentId)}/verification`, { method: 'POST', body }),
    confirm: (applicationId, expectedRevision, confirmedInputs) => data(`/officer/applications/${id(applicationId)}/confirmed-inputs`, { method: 'PUT', body: { expectedRevision, confirmedInputs } }),
    answerDeletion: (applicationId, expectedRevision, decision) => data(`/officer/applications/${id(applicationId)}/deletion-request`, { method: 'POST', body: { expectedRevision, decision } }),
    decide: (applicationId, expectedRevision, decision, reason) => data(`/officer/applications/${id(applicationId)}/decision`, { method: 'POST', body: { expectedRevision, decision, reason } }),
    merit: (cycleId) => data(`/officer/cycles/${id(cycleId)}/merit-preview`, { method: 'POST' }),
    schemes: () => data('/schemes'),
    deleteApplication: (applicationId) => data(`/admin/applications/${id(applicationId)}`, { method: 'DELETE' })
  };
}
