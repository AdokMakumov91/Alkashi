import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, RoomState, toApiError } from './api';
import { supabase } from './supabase';

export type Phase = 'lobby' | 'countdown' | 'playing' | 'finished' | 'closed';

export function computePhase(s: RoomState | null, nowMs: number): Phase {
  if (!s) return 'lobby';
  if (s.status === 'closed') return 'closed';
  if (s.status === 'finished') return 'finished';
  if (s.status === 'playing') {
    if (s.go_at && nowMs < Date.parse(s.go_at)) return 'countdown';
    return 'playing';
  }
  return 'lobby';
}

export function countdownSeconds(s: RoomState | null, nowMs: number): number {
  if (!s?.go_at) return 0;
  return Math.max(0, Math.ceil((Date.parse(s.go_at) - nowMs) / 1000));
}

/** Время сервера: локальные часы плюс поправка, чтобы все экраны считали по одним значениям. */
export function useServerNow(offset: number, tickMs = 100): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);
  return Date.now() + offset;
}

interface Options {
  /** Период запасного опроса базы, мс. 0 — не опрашивать. */
  pollMs?: number;
}

/**
 * Состояние комнаты: первый запрос, Realtime-подписка на изменения комнаты,
 * запасной опрос и повторный запрос после потери и возврата соединения.
 */
export function useRoomState(code: string | undefined, { pollMs = 3000 }: Options = {}) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [offline, setOffline] = useState(false);
  const [offset, setOffset] = useState(0);
  const failsRef = useRef(0);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (): Promise<RoomState | null> => {
    if (!code) return null;
    const t0 = Date.now();
    try {
      const s = await api.getRoomState(code);
      if (!aliveRef.current) return null;
      const t1 = Date.now();
      setOffset(Date.parse(s.server_now) - (t0 + t1) / 2);
      failsRef.current = 0;
      setOffline(false);
      setError(null);
      setState(s);
      return s;
    } catch (e) {
      if (!aliveRef.current) return null;
      const err = toApiError(e);
      if (err.code === 'network') {
        failsRef.current += 1;
        if (failsRef.current >= 2) setOffline(true);
      } else {
        setError(err);
      }
      return null;
    }
  }, [code]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!pollMs) return;
    const id = setInterval(() => void refresh(), pollMs);
    return () => clearInterval(id);
  }, [refresh, pollMs]);

  useEffect(() => {
    const onOnline = () => void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const roomId = state?.id;
  useEffect(() => {
    if (!roomId) return;
    const channel = supabase
      .channel(`room-${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        () => void refresh(),
      )
      .subscribe((status) => {
        // После (пере)подключения всегда запрашиваем актуальное состояние из базы.
        if (status === 'SUBSCRIBED') void refresh();
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [roomId, refresh]);

  return { state, setState, error, offline, offset, refresh };
}
