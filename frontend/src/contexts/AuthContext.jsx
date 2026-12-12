import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, TOKEN_KEY } from '../services/api';
import { invalidateMeetingGroupsCache } from '../hooks/useMeetingGroups';
import { AuthContext } from './authContext';

const USER_KEY = 'eltor_coptic_user';
const FOCUS_REFRESH_THROTTLE_MS = 30_000;

const removeStorage = (key) => {
  try {
    localStorage.removeItem(key);
  } catch {
    // The live in-memory session still works when storage is unavailable.
  }
};

const notifyAuthChange = (hasSession) => {
  try {
    if (hasSession) localStorage.setItem(USER_KEY, String(Date.now()));
    else localStorage.removeItem(USER_KEY);
  } catch {
    // The live in-memory session still works when storage is unavailable.
  }
};

export function AuthProvider({ children }) {
  const authVersion = useRef(0);
  const lastRefreshAt = useRef(0);
  const [user, setUser] = useState(null);
  const userRef = useRef(null);
  const [ready, setReady] = useState(() => typeof window === 'undefined');

  const setUserState = useCallback((nextUser) => {
    userRef.current = nextUser;
    setUser(nextUser);
  }, []);

  const refreshSession = useCallback(async (signal) => {
    if (typeof window === 'undefined') return;
    const version = authVersion.current;
    lastRefreshAt.current = Date.now();
    try {
      const { user: currentUser } = await api.me({ signal });
      if (version !== authVersion.current) return;
      setUserState(currentUser);
      notifyAuthChange(Boolean(currentUser));
    } catch (error) {
      if (error?.name === 'AbortError') return;
      // /auth/me returns 403 for a disabled account. Treat that as an invalid
      // session so stale state cannot keep the account in the app.
      if (version === authVersion.current && [401, 403].includes(error?.status)) {
        invalidateMeetingGroupsCache();
        removeStorage(TOKEN_KEY);
        removeStorage(USER_KEY);
        setUserState(null);
      }
    } finally {
      if (version === authVersion.current) setReady(true);
    }
  }, [setUserState]);

  useEffect(() => {
    removeStorage(TOKEN_KEY);
    const controller = new AbortController();
    void refreshSession(controller.signal);

    const handleFocus = () => {
      if (!userRef.current) return;
      if (Date.now() - lastRefreshAt.current < FOCUS_REFRESH_THROTTLE_MS) return;
      void refreshSession();
    };

    const handleStorage = (event) => {
      if (event.key !== USER_KEY) return;
      authVersion.current += 1;
      if (!event.newValue) {
        invalidateMeetingGroupsCache();
        removeStorage(TOKEN_KEY);
        setUserState(null);
        setReady(true);
        return;
      }
      void refreshSession();
    };

    const handleUnauthorized = () => {
      authVersion.current += 1;
      invalidateMeetingGroupsCache();
      removeStorage(TOKEN_KEY);
      removeStorage(USER_KEY);
      setUserState(null);
      setReady(true);
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => {
      controller.abort();
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
    };
  }, [refreshSession, setUserState]);

  const saveSession = useCallback((session) => {
    authVersion.current += 1;
    invalidateMeetingGroupsCache();
    // Browser authentication is carried by the HttpOnly session cookie.
    removeStorage(TOKEN_KEY);
    notifyAuthChange(Boolean(session?.user));
    setUserState(session.user);
    setReady(true);
    return session.user;
  }, [setUserState]);

  const login = useCallback(async (name, password) => saveSession(await api.login(name, password)), [saveSession]);
  const updateUser = useCallback((updatedUser) => {
    authVersion.current += 1;
    notifyAuthChange(Boolean(updatedUser));
    setUserState(updatedUser);
  }, [setUserState]);
  const logout = useCallback(async () => {
    authVersion.current += 1;
    invalidateMeetingGroupsCache();
    // Clear the cookie before the next login so a late logout response cannot
    // remove the new session cookie.
    try {
      await api.logout();
    } catch {
      // Still clear local state if the API is temporarily unavailable.
    }
    removeStorage(TOKEN_KEY);
    removeStorage(USER_KEY);
    setUserState(null);
    setReady(true);
  }, [setUserState]);
  const value = useMemo(
    () => ({ user, ready, login, logout, saveSession, updateUser, refreshSession }),
    [user, ready, login, logout, saveSession, updateUser, refreshSession],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
