'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api';

export type Role = 'SYSTEM_ADMIN' | 'BUILDING_ADMIN' | 'RESIDENT';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  buildingId: string | null;
  building: { id: string; name: string; address: string; lockType: string } | null;
  units: { id: string; floor: string; number: string; memberRole: string }[];
}

interface SessionState {
  user: SessionUser | null;
  loading: boolean;
  /** Guarda el token, carga el usuario y devuelve la ruta de inicio según el perfil. */
  signIn: (accessToken: string) => Promise<string>;
  signOut: () => void;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

export function homeFor(role: Role) {
  if (role === 'SYSTEM_ADMIN') return '/plataforma';
  if (role === 'BUILDING_ADMIN') return '/admin';
  return '/residente';
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      setUser(await api<SessionUser>('/auth/me'));
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const signIn = useCallback(async (accessToken: string) => {
    setToken(accessToken);
    const me = await api<SessionUser>('/auth/me');
    setUser(me);
    return homeFor(me.role);
  }, []);

  const signOut = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  return (
    <SessionContext.Provider value={{ user, loading, signIn, signOut, refresh }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession tiene que usarse dentro de <SessionProvider>');
  return ctx;
}

/** Protege una sección: redirige a /ingresar si no hay sesión o al inicio propio si el perfil no corresponde. */
export function useRequireRole(...roles: Role[]) {
  const { user, loading } = useSession();
  const router = useRouter();
  const allowed = !!user && roles.includes(user.role);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/ingresar');
    else if (!roles.includes(user.role)) router.replace(homeFor(user.role));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user]);

  return { user: allowed ? user : null, ready: !loading && allowed };
}
