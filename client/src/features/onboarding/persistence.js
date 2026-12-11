// Saving tour progress. The server is the source of truth; this browser keeps a copy per user only so that
// a refresh or a dropped connection does not lose the place. Nothing is shared between users: the copy is
// keyed by user id and removed on sign-out.

const CACHE_PREFIX = 'fellowship360.onboarding.';
const KEY = (userId) => `${CACHE_PREFIX}${userId}`;

const storage = () => {
  try { return typeof window !== 'undefined' && window.localStorage?.getItem ? window.localStorage : null; } catch { return null; }
};

export function createOnboardingApi(request) {
  return {
    list: async ({ signal } = {}) => (await request('/onboarding', { signal })).data,
    save: async (tourId, body) => (await request(`/onboarding/${encodeURIComponent(tourId)}`, { method: 'PUT', body })).data
  };
}

const isRecord = (value) => value && typeof value === 'object' && typeof value.status === 'string' && Number.isInteger(value.currentStep);

/** Accepts only a well-formed { tours } answer; anything else (an error page, an old server) is "unknown". */
export function parseTours(data) {
  if (!data || typeof data !== 'object' || !data.tours || typeof data.tours !== 'object' || Array.isArray(data.tours)) return null;
  return Object.fromEntries(Object.entries(data.tours).filter(([, record]) => isRecord(record)));
}

export function readCache(userId) {
  try {
    const raw = storage()?.getItem(KEY(userId));
    return raw ? parseTours({ tours: JSON.parse(raw).tours }) : null;
  } catch { return null; }
}

export function writeCache(userId, tours) {
  try { storage()?.setItem(KEY(userId), JSON.stringify({ tours })); } catch { /* storage full or blocked: the server copy still stands */ }
}

export function clearCache(userId) {
  try { storage()?.removeItem(KEY(userId)); } catch { /* nothing to clear */ }
}

/** Removes every saved tour copy in this browser (all users) and the open-tour marker. Called on sign-out and session expiry. */
export function clearAllOnboardingData() {
  try {
    const store = storage();
    if (store) [...Array(store.length).keys()].map((i) => store.key(i)).filter((key) => key?.startsWith(CACHE_PREFIX)).forEach((key) => store.removeItem(key));
    window.sessionStorage.removeItem('fellowship360.onboarding.active');
  } catch { /* nothing to clear */ }
}

/** A tab-lifetime marker: "a tour was open in this tab", so a refresh resumes it without asking. */
const ACTIVE_KEY = 'fellowship360.onboarding.active';
export const activeMarker = {
  set(userId, tourId) { try { window.sessionStorage.setItem(ACTIVE_KEY, JSON.stringify({ userId, tourId })); } catch { /* ignore */ } },
  get(userId) {
    try { const value = JSON.parse(window.sessionStorage.getItem(ACTIVE_KEY)); return value?.userId === userId ? value.tourId : null; } catch { return null; }
  },
  clear() { try { window.sessionStorage.removeItem(ACTIVE_KEY); } catch { /* ignore */ } }
};

/**
 * Writes progress to the server and keeps the latest unsent write per tour, retrying when the connection
 * returns. A failed save never reaches the person: the tour carries on and the next save tries again.
 */
export function createProgressSaver({ api, onResult }) {
  const pending = new Map();
  let flushing = false;

  async function flush() {
    if (flushing) return;
    flushing = true;
    try {
      for (const [tourId, body] of [...pending]) {
        try {
          const result = await api.save(tourId, body);
          if (pending.get(tourId) === body) pending.delete(tourId);
          onResult?.(tourId, result);
        } catch (error) {
          // 4xx means the write can never succeed (bad input, signed out): drop it. Anything else is retried later.
          if (error?.status >= 400 && error?.status < 500) pending.delete(tourId);
          else break;
        }
      }
    } finally { flushing = false; }
  }

  return {
    save(tourId, body) { pending.set(tourId, body); return flush(); },
    flush,
    hasPending: () => pending.size > 0,
    clear: () => pending.clear()
  };
}
