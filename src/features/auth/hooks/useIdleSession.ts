'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { SESSION_IDLE_TIMEOUT_MS } from '@/lib/session-constants';

const SESSION_CHANNEL_NAME = 'inkwell-auth-session';

export function useIdleSession(
  onExpired: () => void,
  userId: string | undefined,
) {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const setUser = useAppStore((state) => state.setUser);
  const setActiveView = useAppStore((state) => state.setActiveView);
  const setActiveTag = useAppStore((state) => state.setActiveTag);
  const setSearchQuery = useAppStore((state) => state.setSearchQuery);
  const setSelectedNoteId = useAppStore((state) => state.setSelectedNoteId);
  const setIsNewNoteMode = useAppStore((state) => state.setIsNewNoteMode);

  const clearSession = useCallback(() => {
    setUser(null);
    setActiveView('all');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
    onExpired();
  }, [onExpired, setActiveTag, setActiveView, setIsNewNoteMode, setSearchQuery, setSelectedNoteId, setUser]);

  const broadcastExpired = useCallback(() => {
    channelRef.current?.postMessage({ type: 'expired' });
  }, []);

  useEffect(() => {
    if (!userId) return;

    let lastActivityAt = Date.now();
    let lastHeartbeatAt = lastActivityAt;
    let lastBroadcastAt = lastActivityAt;
    let expired = false;
    let idleTimer: ReturnType<typeof setTimeout>;
    const channel = typeof BroadcastChannel === 'undefined'
      ? null
      : new BroadcastChannel(SESSION_CHANNEL_NAME);
    channelRef.current = channel;

    const expireSession = () => {
      if (expired) return;
      expired = true;
      channel?.postMessage({ type: 'expired' });
      void (async () => {
        try {
          const response = await fetch('/api/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'logout' }),
          });
          if (!response.ok) {
            console.error('Could not revoke the expired session:', response.status);
          }
        } catch (error) {
          console.error('Could not revoke the expired session:', error);
        } finally {
          clearSession();
        }
      })();
    };

    const scheduleExpiration = () => {
      clearTimeout(idleTimer);
      const remainingMs = SESSION_IDLE_TIMEOUT_MS - (Date.now() - lastActivityAt);
      idleTimer = setTimeout(expireSession, Math.max(0, remainingMs));
    };

    const resetIdleTimer = () => {
      lastActivityAt = Date.now();
      scheduleExpiration();

      if (channel && lastActivityAt - lastBroadcastAt >= 1_000) {
        lastBroadcastAt = lastActivityAt;
        channel.postMessage({ type: 'activity', at: lastActivityAt });
      }

      if (lastActivityAt - lastHeartbeatAt < 60_000) return;
      lastHeartbeatAt = lastActivityAt;
      void fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'session-activity' }),
      }).then((response) => {
        if (response.status === 401) {
          expireSession();
        } else if (!response.ok) {
          console.error('Could not refresh session activity:', response.status);
        }
      }).catch((error: unknown) => {
        console.error('Could not refresh session activity:', error);
      });
    };

    if (channel) {
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!event.data || typeof event.data !== 'object') return;
        const message = event.data as { type?: unknown; at?: unknown };
        if (message.type === 'expired') {
          expireSession();
        } else if (
          message.type === 'activity' &&
          typeof message.at === 'number' &&
          Number.isFinite(message.at) &&
          message.at > lastActivityAt
        ) {
          lastActivityAt = message.at;
          scheduleExpiration();
        }
      };
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastActivityAt >= SESSION_IDLE_TIMEOUT_MS) {
        expireSession();
      } else {
        resetIdleTimer();
      }
    };

    scheduleExpiration();
    window.addEventListener('pointerdown', resetIdleTimer);
    window.addEventListener('pointermove', resetIdleTimer);
    window.addEventListener('keydown', resetIdleTimer);
    window.addEventListener('scroll', resetIdleTimer, true);
    window.addEventListener('touchstart', resetIdleTimer);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearTimeout(idleTimer);
      window.removeEventListener('pointerdown', resetIdleTimer);
      window.removeEventListener('pointermove', resetIdleTimer);
      window.removeEventListener('keydown', resetIdleTimer);
      window.removeEventListener('scroll', resetIdleTimer, true);
      window.removeEventListener('touchstart', resetIdleTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (channelRef.current === channel) channelRef.current = null;
      channel?.close();
    };
  }, [clearSession, userId]);

  return { broadcastExpired };
}
