import { createContext, useCallback, useContext, useState } from 'react';

const AuthContext = createContext(null);

const TOKEN_KEY = 'medislot_token';
const USER_KEY = 'medislot_user';

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || null);
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem(USER_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const role = user?.role || null;

  const login = useCallback((userData, authToken) => {
    const resolvedUser = authToken ? userData : userData?.user;
    const resolvedToken = authToken || userData?.token;

    if (!resolvedToken || !resolvedUser) return;

    localStorage.setItem(TOKEN_KEY, resolvedToken);
    localStorage.setItem(USER_KEY, JSON.stringify(resolvedUser));
    setToken(resolvedToken);
    setUser(resolvedUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, role, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
