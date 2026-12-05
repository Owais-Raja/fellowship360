import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiRequest, clearAccessToken, setAccessToken } from '../api/client.js';
import { AuthContext } from './AuthContext.js';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const queryClient = useQueryClient();
  function signOut() {
    clearAccessToken();
    setUser(null);
    queryClient.clear();
  }
  useEffect(() => {
    const expire = () => { clearAccessToken(); setUser(null); queryClient.clear(); };
    window.addEventListener('auth:expired', expire);
    return () => window.removeEventListener('auth:expired', expire);
  }, [queryClient]);
  async function signIn(mode, input) {
    const { data } = await apiRequest(`/auth/${mode}`, { method: 'POST', body: input });
    queryClient.clear();
    setAccessToken(data.accessToken);
    setUser(data.user);
  }
  return <AuthContext.Provider value={{ user, signIn, signOut }}>{children}</AuthContext.Provider>;
}
