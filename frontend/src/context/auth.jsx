/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined while loading, null when signed out

  const refresh = useCallback(async () => {
    try {
      setUser((await api.get('/auth/me')).user);
    } catch (error) {
      // A network failure is not a sign-out, but there is nothing to show without a user either.
      setUser((current) => (error.status === 401 ? null : (current ?? null)));
    }
  }, []);

  useEffect(() => {
    refresh();
    const signedOut = () => setUser(null);
    window.addEventListener('signed-out', signedOut);
    return () => window.removeEventListener('signed-out', signedOut);
  }, [refresh]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, refresh, logout }), [user, refresh, logout]);
  return <AuthContext value={value}>{children}</AuthContext>;
}
