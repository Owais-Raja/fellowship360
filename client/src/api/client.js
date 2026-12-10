const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

// In-memory access token only (re-login required on page reload).
let accessToken = null;

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

export function clearAccessToken() {
  accessToken = null;
}

export class ApiError extends Error {
  constructor({ status, code, message, fields = null, requestId = null }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.requestId = requestId;
  }
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {}, signal } = options;
  const requestHeaders = { ...headers };

  if (accessToken) {
    requestHeaders.Authorization = `Bearer ${accessToken}`;
  }

  let requestBody = body;
  if (body && !(body instanceof FormData) && typeof body === 'object') {
    requestHeaders['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: requestHeaders,
    body: requestBody,
    signal
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && accessToken) {
      clearAccessToken();
      window.dispatchEvent(new Event('auth:expired'));
    }
    const errInfo = payload?.error || {};
    throw new ApiError({
      status: response.status,
      code: errInfo.code || 'REQUEST_FAILED',
      message: errInfo.message || `Request failed with status ${response.status}`,
      fields: errInfo.fields || null,
      requestId: payload?.meta?.requestId || response.headers.get('x-request-id')
    });
  }

  return payload;
}

export function getHealth() {
  return apiRequest('/health');
}

/** Streams an authorized document version as a Blob. The token goes in a header, never in the URL. */
export async function fetchDocumentContent(path, { signal } = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    signal
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    if (response.status === 401 && accessToken) {
      clearAccessToken();
      window.dispatchEvent(new Event('auth:expired'));
    }
    throw new ApiError({
      status: response.status,
      code: payload?.error?.code || 'REQUEST_FAILED',
      message: payload?.error?.message || 'The document could not be opened.',
      requestId: payload?.meta?.requestId || response.headers.get('x-request-id')
    });
  }
  return response.blob();
}

/** Opens a Blob returned by `loadBlob` in a new tab using a popup-safe synchronous window. */
export async function openDocumentInNewTab(loadBlob) {
  // Open the tab synchronously (inside the click) so pop-up blockers allow it, then load the file.
  const tab = window.open('', '_blank');
  try {
    const blob = await loadBlob();
    const url = URL.createObjectURL(blob);
    if (tab) tab.location.href = url;
    else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (caught) {
    tab?.close();
    throw caught;
  }
}
