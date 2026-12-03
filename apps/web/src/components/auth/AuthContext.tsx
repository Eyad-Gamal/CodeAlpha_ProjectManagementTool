'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UserSummaryDTO } from '@pmt/shared';
import { apiRequest, getAccessToken, refreshSession, setAccessToken } from '@/lib/api';
import { connectSocket, disconnectSocket } from '@/lib/socket';

interface AuthContextValue {
  user: UserSummaryDTO | null;
  loading: boolean;
  setSession: (user: UserSummaryDTO, accessToken: string) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSummaryDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const setSession = useCallback((u: UserSummaryDTO, token: string) => {
    setAccessToken(token);
    setUser(u);
    connectSocket(token);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function restore() {
      const existingToken = getAccessToken();
      if (existingToken) {
        try {
          const res = await apiRequest<{ user: UserSummaryDTO }>('/api/v1/auth/me');
          if (mounted) {
            setUser(res.data.user);
            connectSocket(existingToken);
          }
          return;
        } catch {
          // fall through to refresh
        }
      }

      const refreshed = await refreshSession();
      if (mounted) {
        if (refreshed) {
          setUser(refreshed.user);
          connectSocket(refreshed.accessToken);
        } else {
          setUser(null);
        }
        setLoading(false);
      }
    }

    void restore().finally(() => {
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
    };
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST', skipAuthRetry: true });
    } catch {
      // ignore network error on logout
    } finally {
      setAccessToken(null);
      disconnectSocket();
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
