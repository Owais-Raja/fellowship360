import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { SESSION_STORAGE_KEY, apiRequest, clearAccessToken, getAccessToken, loadSession, saveSession } from '../api/client.js';
import { clearAllOnboardingData } from '../features/onboarding/persistence.js';
import { AuthContext } from './AuthContext.js';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => loadSession()?.user ?? null);
  const queryClient = useQueryClient();
  function signOut() {
    clearAccessToken();
    clearAllOnboardingData();
    setUser(null);
    queryClient.clear();
  }
  useEffect(() => {
    const expire = () => { clearAccessToken(); clearAllOnboardingData(); setUser(null); queryClient.clear(); };
    const syncStorage = (event) => {
      if (event.key === SESSION_STORAGE_KEY && !event.newValue) {
        clearAccessToken();
        clearAllOnboardingData();
        setUser(null);
        queryClient.clear();
      }
    };
    window.addEventListener('auth:expired', expire);
    window.addEventListener('storage', syncStorage);
    return () => {
      window.removeEventListener('auth:expired', expire);
      window.removeEventListener('storage', syncStorage);
    };
  }, [queryClient]);
  useEffect(() => {
    const session = loadSession();
    if (!session?.accessToken) return;
    let active = true;
    apiRequest('/auth/me')
      .then(({ data }) => {
        if (!active || !data || getAccessToken() !== session.accessToken) return;
        saveSession({ accessToken: session.accessToken, user: data });
        setUser(data);
      })
      .catch(() => {
        // 401 responses already clear the session via auth:expired; keep cached session on transient failures.
      });
    return () => { active = false; };
  }, []);
  async function signIn(mode, input) {
    const { data } = await apiRequest(`/auth/${mode}`, { method: 'POST', body: input });
    queryClient.clear();
    saveSession({ accessToken: data.accessToken, user: data.user });
    setUser(data.user);
  }
  /** Keeps the header and saved session in step after the person changes their own name or phone. */
  function updateUser(next) {
    const token = getAccessToken();
    if (token) saveSession({ accessToken: token, user: next });
    setUser(next);
  }
  return <AuthContext.Provider value={{ user, signIn, signOut, updateUser }}>{children}</AuthContext.Provider>;
}
