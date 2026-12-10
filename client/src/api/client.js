const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';
export const SESSION_STORAGE_KEY = 'fellowship360.session';
const SESSION_TTL_MS = 2 * 24 * 60 * 60 * 1000;

let accessToken = null;
let accessTokenExpiresAt = null;

function getStorage() {
  try {
    const storage = typeof window !== 'undefined' ? window.localStorage : null;
    if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function' && typeof storage.removeItem === 'function') {
      return storage;
    }
  } catch {
    // Storage unavailable (e.g. restricted browser privacy mode).
  }
  return null;
}

function parseJwtExpiry(token) {
  const fallback = Date.now() + SESSION_TTL_MS;
  if (typeof token !== 'string') return fallback;
  const parts = token.split('.');
  if (parts.length !== 3) return fallback;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp === 'number' && Number.isFinite(payload.exp)) {
      return payload.exp * 1000;
    }
  } catch {
    // Non-JWT test tokens or malformed payloads fall back to the 2-day client TTL.
  }
  return fallback;
}

export function clearAccessToken() {
  accessToken = null;
  accessTokenExpiresAt = null;
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors.
    }
  }
}

export function saveSession({ accessToken: token, user = null } = {}) {
  if (!token) {
    clearAccessToken();
    return;
  }
  const expiresAt = parseJwtExpiry(token);
  if (expiresAt <= Date.now()) {
    clearAccessToken();
    return;
  }
  accessToken = token;
  accessTokenExpiresAt = expiresAt;
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ accessToken: token, user, expiresAt }));
    } catch {
      // Fall back to in-memory session when storage quota is exceeded or blocked.
    }
  }
}

export function loadSession() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.accessToken || typeof parsed.accessToken !== 'string') {
      clearAccessToken();
      return null;
    }
    const expiresAt = typeof parsed.expiresAt === 'number' ? parsed.expiresAt : parseJwtExpiry(parsed.accessToken);
    if (expiresAt <= Date.now()) {
      clearAccessToken();
      return null;
    }
    accessToken = parsed.accessToken;
    accessTokenExpiresAt = expiresAt;
    return { accessToken: parsed.accessToken, user: parsed.user ?? null, expiresAt };
  } catch {
    clearAccessToken();
    return null;
  }
}

export function setAccessToken(token) {
  if (!token) {
    clearAccessToken();
    return;
  }
  const existing = loadSession();
  saveSession({ accessToken: token, user: existing?.user ?? null });
}

export function getAccessToken() {
  if (accessToken) {
    if (accessTokenExpiresAt && accessTokenExpiresAt <= Date.now()) {
      clearAccessToken();
      return null;
    }
    return accessToken;
  }
  return loadSession()?.accessToken ?? null;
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

  const token = getAccessToken();
  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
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
  const token = getAccessToken();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    if (response.status === 401 && token) {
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
