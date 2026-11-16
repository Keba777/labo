'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { api, setApiLab } from './api';
import type { LabMembership, Me, Notification } from './types';

interface SessionCtx {
  me: Me | undefined;
  loading: boolean;
  lab: LabMembership | undefined;
  setLab: (id: string) => void;
  can: (perm: string) => boolean;
  refetch: () => void;
}

const Ctx = createContext<SessionCtx | null>(null);
const LAB_KEY = 'labo.lab';

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data: me, isLoading, refetch } = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/auth/me', { lab: null }), staleTime: 5 * 60_000 });
  const [labId, setLabId] = useState<string | null>(null);

  // Restore lab selection; fall back to the first lab.
  useEffect(() => {
    if (!me) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(LAB_KEY);
    } catch {
      /* private mode */
    }
    // Default to the lab where the user has the most responsibility.
    const rank = ['admin', 'manager', 'technician', 'researcher', 'student', 'auditor'];
    const best = [...me.labs].sort((a, b) => rank.indexOf(a.role) - rank.indexOf(b.role))[0];
    const valid = me.labs.find((l) => l.id === stored) ?? best;
    if (valid && valid.id !== labId) {
      setApiLab(valid.id);
      setLabId(valid.id);
    }
  }, [me, labId]);

  const setLab = useCallback(
    (id: string) => {
      try {
        localStorage.setItem(LAB_KEY, id);
      } catch {
        /* ignore */
      }
      setApiLab(id);
      setLabId(id);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    },
    [qc],
  );

  const lab = me?.labs.find((l) => l.id === labId);
  const can = useCallback((perm: string) => !!lab?.permissions.includes(perm), [lab]);

  useRealtime(labId, !!me);

  const value = useMemo(() => ({ me, loading: isLoading || (!!me && !lab && me.labs.length > 0), lab, setLab, can, refetch }), [me, isLoading, lab, setLab, can, refetch]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/**
 * One socket per tab. Server events invalidate the matching React Query keys,
 * so every open screen updates live without bespoke socket code per page.
 */
let socket: Socket | null = null;
function useRealtime(labId: string | null, authed: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!authed) return;
    if (!socket) {
      const url = process.env.NEXT_PUBLIC_SOCKET_URL || undefined; // same origin behind nginx
      socket = io(url ?? '', { path: '/socket.io', withCredentials: true, transports: ['websocket', 'polling'] });
    }
    const s = socket;
    const join = () => labId && s.emit('lab:join', labId);
    join();
    s.on('connect', join);
    const inv = (keys: string[]) => () => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    const onBookings = inv(['bookings', 'dashboard', 'equipment-detail', 'board']);
    const onBoard = inv(['board', 'equipment', 'equipment-detail', 'dashboard']);
    const onBox = inv(['box', 'samples', 'locations']);
    const onNotif = (n: Notification) => {
      qc.invalidateQueries({ queryKey: ['notifications'] });
      const fn = n.tone === 'danger' ? toast.error : n.tone === 'success' ? toast.success : n.tone === 'warning' ? toast.warning : toast;
      fn(n.title, { description: n.body?.split('\n')[0] });
    };
    s.on('bookings:changed', onBookings);
    s.on('board:changed', onBoard);
    s.on('box:changed', onBox);
    s.on('notification', onNotif);
    return () => {
      s.off('connect', join);
      s.off('bookings:changed', onBookings);
      s.off('board:changed', onBoard);
      s.off('box:changed', onBox);
      s.off('notification', onNotif);
    };
  }, [labId, authed, qc]);
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
