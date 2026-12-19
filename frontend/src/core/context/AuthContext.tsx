// frontend/src/core/context/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect } from 'react';
import type { User } from '../types';
import { setAccessToken, getAccessToken } from '../api/client';
import { authService } from '../../features/auth/services/authService';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    role?: 'CITIZEN' | 'AUTHORITY';
    jurisdiction?: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const onExpired = () => clearSession();
    window.addEventListener('civicfix:session-expired', onExpired);
    return () => window.removeEventListener('civicfix:session-expired', onExpired);
  }, []);

  // Back/forward cache restores a stale logged-in page: re-check the session
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  useEffect(() => {
    const initAuth = async () => {
      const token = getAccessToken();

      if (!token) {
        try {
          await authService.refreshToken();
        } catch (err: any) {
          if (err?.status === 401 || err?.status === 403) {
            clearSession();
          }
          setLoading(false);
          return;
        }
      }

      const maxRetries = 3;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const res = await authService.getMe();
          if (res.data) {
            setUser(res.data);
            if (typeof window !== 'undefined') {
              localStorage.setItem('civicfix_user', JSON.stringify(res.data));
            }
          }
          setLoading(false);
          return;
        } catch (err: any) {
          if (err?.status === 401 || err?.status === 403) {
            clearSession();
            setLoading(false);
            return;
          }
          if (attempt < maxRetries) {
            await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
          }
        }
      }

      // Network/5xx persisted: keep cached user if present instead of logging out
      try {
        const saved = typeof window !== 'undefined' ? localStorage.getItem('civicfix_user') : null;
        if (saved) setUser(JSON.parse(saved));
      } catch {
        // ignore
      }
      setLoading(false);
    };

    initAuth();
  }, []);

  const clearSession = () => {
    setAccessToken(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('civicfix_refresh_token');
      localStorage.removeItem('civicfix_user');
    }
  };

  const login = async (email: string, password: string): Promise<User> => {
    try {
      const res = await authService.login({ email, password });
      if (res.data?.user && res.data?.accessToken) {
        setUser(res.data.user);
        if (typeof window !== 'undefined') {
          localStorage.setItem('civicfix_user', JSON.stringify(res.data.user));
        }
        return res.data.user;
      }
      throw new Error(res.error || 'Login failed');
    } catch (err) {
      clearSession();
      throw err;
    }
  };

  const register = async (payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    role?: 'CITIZEN' | 'AUTHORITY';
    jurisdiction?: string;
  }): Promise<User> => {
    try {
      const res = await authService.register(payload);
      if (res.data?.user && res.data?.accessToken) {
        setUser(res.data.user);
        if (typeof window !== 'undefined') {
          localStorage.setItem('civicfix_user', JSON.stringify(res.data.user));
        }
        return res.data.user;
      }
      throw new Error(res.error || 'Registration failed');
    } catch (err) {
      clearSession();
      throw err;
    }
  };

  const logout = async () => {
    // Clear local session immediately so Back/refresh can never show a logged-in UI
    clearSession();
    try {
      await authService.logout();
    } catch {
      // ignore
    }
  };

  const refreshUser = async () => {
    try {
      const res = await authService.getMe();
      if (res.data) {
        setUser(res.data);
        if (typeof window !== 'undefined') {
          localStorage.setItem('civicfix_user', JSON.stringify(res.data));
        }
      }
    } catch {
      // silently ignore refresh failure
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
