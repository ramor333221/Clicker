'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api } from './api';
import { LIVE_MODE, POLL_MS, SOCKET_URL } from './config';
import type { GameSnapshot, HostAction } from './types';

export interface LiveGame {
  game: GameSnapshot | null;
  error: string | null;
  connected: boolean;
  /** Milliseconds left until the question closes, on the server's clock; still during a break. */
  msLeft: number | null;
  /** On a running trial game: milliseconds until it ends by itself; else null. */
  trialLeft: number | null;
  /**
   * One host action, or a few in a row (each on top of the one before). `position` goes with
   * OPEN_AT: the question to open.
   */
  act: (action: HostAction | HostAction[], position?: number) => Promise<void>;
  /** Loads the state again now, after a change made another way. */
  reload: () => Promise<void>;
  busy: boolean;
}

/** A question is open, or a break interrupted it: it goes on after the break. */
export const isAsking = (g: Pick<GameSnapshot, 'status' | 'pausedFrom'>) =>
  g.status === 'QUESTION_OPEN' || (g.status === 'PAUSED' && g.pausedFrom === 'QUESTION_OPEN');

/**
 * Follows one game live: loads it over REST, then applies the snapshots the server pushes.
 * After any reconnect it reloads the full state, so it never shows stale numbers.
 * In poll mode (serverless hosting) it reloads every POLL_MS instead, while the page is visible.
 */
export function useGame(gameId: string): LiveGame {
  const [game, setGame] = useState<GameSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const skew = useRef(0);

  const accept = useCallback((g: GameSnapshot) => {
    skew.current = new Date(g.serverNow).getTime() - Date.now();
    setGame((prev) => (prev && prev.version > g.version ? prev : g));
  }, []);

  const reload = useCallback(async () => {
    try {
      accept(await api<GameSnapshot>(`/api/games/${gameId}`));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [gameId, accept]);

  useEffect(() => {
    if (LIVE_MODE !== 'poll') return;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState === 'visible') {
        try {
          accept(await api<GameSnapshot>(`/api/games/${gameId}`));
          setError(null);
          setConnected(true);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
          setConnected(false);
        }
      }
      if (!stopped) timer = setTimeout(() => void tick(), POLL_MS);
    };
    let timer = setTimeout(() => void tick(), 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [gameId, accept]);

  useEffect(() => {
    if (LIVE_MODE === 'poll') return;
    void reload();
    const socket: Socket = io(SOCKET_URL || undefined, {
      path: '/ws/socket.io',
      withCredentials: true,
      transports: ['websocket'],
    });
    socket.on('connect', () => {
      setConnected(true);
      socket.emit('watch', { gameId });
      void reload();
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('game', (g: GameSnapshot) => {
      if (g.id === gameId) accept(g);
    });
    return () => {
      socket.disconnect();
    };
  }, [gameId, reload, accept]);

  // A quarter-second clock for the countdown.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const closeAt = game?.questionCloseAt ? new Date(game.questionCloseAt).getTime() : null;
  const stopped =
    game?.status === 'PAUSED' && game.pausedAt ? new Date(game.pausedAt).getTime() : null;
  const msLeft =
    game && isAsking(game) && closeAt
      ? Math.max(0, closeAt - (stopped ?? now + skew.current))
      : null;

  const trialLeft =
    game?.trialUntil && game.status !== 'ENDED'
      ? Math.max(0, new Date(game.trialUntil).getTime() - (now + skew.current))
      : null;

  // A question closes, and a trial ends, by time without any event: reload once it has.
  const timeUp = msLeft === 0 || trialLeft === 0;
  useEffect(() => {
    if (timeUp) void reload();
  }, [timeUp, reload]);

  const act = useCallback(
    async (action: HostAction | HostAction[], position?: number) => {
      if (!game) return;
      setBusy(true);
      try {
        let version = game.version;
        for (const a of [action].flat()) {
          const r = await api<{ version: number }>(`/api/games/${gameId}/actions`, {
            method: 'POST',
            body: { action: a, version, ...(a === 'OPEN_AT' && position ? { position } : {}) },
          });
          version = r.version;
        }
        await reload();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        await reload();
      } finally {
        setBusy(false);
      }
    },
    [game, gameId, reload],
  );

  return { game, error, connected, msLeft, trialLeft, act, reload, busy };
}
