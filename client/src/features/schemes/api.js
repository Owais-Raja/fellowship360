// Data access for the scheme UI. The app should plug in the shared API client
// through <SchemesApiProvider request={...}>; the fetch-based request below is
// the fallback and is what the MSW handlers and tests exercise.
//
// A `request` function has the signature
//   request(path, { method?, body?, signal? }) -> Promise<data>
// and throws ApiError (or any error with status/code/message/fields/requestId).

export class ApiError extends Error {
  constructor({ status, code, message, fields, requestId }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (fields) this.fields = fields;
    if (requestId) this.requestId = requestId;
  }
}

const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

/**
 * @param {{ baseUrl?: string, getHeaders?: () => Record<string, string>, fetchImpl?: typeof fetch }} [options]
 *   getHeaders: e.g. () => ({ Authorization: `Bearer ${token}` }) from the shared auth state
 */
export function createFetchRequest({ baseUrl = '/api/v1', getHeaders = () => ({}), fetchImpl } = {}) {
  return async function request(path, { method = 'GET', body, signal } = {}) {
    const doFetch = fetchImpl ?? globalThis.fetch;
    let response;
    try {
      response = await doFetch(`${baseUrl}${path}`, {
        method,
        signal,
        credentials: 'same-origin',
        headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...getHeaders() },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Could not reach the server. Check your connection and try again.' });
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const requestId = response.headers.get('x-request-id') ?? payload?.meta?.requestId ?? undefined;

    if (!response.ok) {
      throw new ApiError({
        status: response.status,
        code: payload?.error?.code ?? 'HTTP_ERROR',
        message: payload?.error?.message ?? GENERIC_MESSAGE,
        fields: payload?.error?.fields,
        requestId,
      });
    }
    if (!payload || !('data' in payload)) {
      throw new ApiError({ status: response.status, code: 'INVALID_RESPONSE', message: GENERIC_MESSAGE, requestId });
    }
    return payload.data;
  };
}

/** Endpoint functions for /schemes (all paths relative to /api/v1). */
export function createSchemesApi(request) {
  return {
    listSchemes: ({ signal } = {}) => request('/schemes', { signal }),
    getScheme: (code, { signal } = {}) => request(`/schemes/${encodeURIComponent(code)}`, { signal }),
    evaluateEligibility: (code, { cycleId, inputs }) =>
      request(`/schemes/${encodeURIComponent(code)}/evaluate-eligibility`, { method: 'POST', body: { cycleId, inputs } }),
  };
}
