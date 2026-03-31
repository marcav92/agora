import { useState, useEffect, useRef, useCallback } from 'react';
import type { AgentSession, Activity } from '../types/session';

type ServerMessage =
  | { type: 'session_created'; requestId: string; session: AgentSession }
  | { type: 'activity_added'; threadId: string; activity: Activity }
  | { type: 'session_status'; threadId: string; status: AgentSession['status'] }
  | { type: 'session_removed'; threadId: string }
  | { type: 'session_list'; sessions: AgentSession[] }
  | { type: 'error'; requestId?: string; message: string };

let reqCounter = 0;
function nextRequestId() {
  return `req-${++reqCounter}-${Date.now()}`;
}

export function useWebSocket(url: string) {
  const [sessions, setSessions] = useState<AgentSession[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      console.log('[agora] Connected to server');
    };

    ws.onclose = () => {
      setIsConnected(false);
      wsRef.current = null;
      // Reconnect after 2 seconds
      reconnectTimer.current = setTimeout(connect, 2000);
    };

    ws.onerror = () => {
      ws.close();
    };

    ws.onmessage = (event) => {
      const msg: ServerMessage = JSON.parse(event.data);

      switch (msg.type) {
        case 'session_list':
          setSessions(msg.sessions);
          break;

        case 'session_created':
          setSessions((prev) => {
            if (prev.some((s) => s.id === msg.session.id)) return prev;
            return [...prev, msg.session];
          });
          break;

        case 'activity_added':
          setSessions((prev) =>
            prev.map((s) => {
              if (s.id !== msg.threadId) return s;
              // Avoid duplicates
              if (s.activities.some((a) => a.id === msg.activity.id)) return s;
              return { ...s, activities: [...s.activities, msg.activity] };
            })
          );
          break;

        case 'session_status':
          setSessions((prev) =>
            prev.map((s) =>
              s.id === msg.threadId ? { ...s, status: msg.status } : s
            )
          );
          break;

        case 'session_removed':
          setSessions((prev) => prev.filter((s) => s.id !== msg.threadId));
          break;

        case 'error':
          console.error('[agora] Server error:', msg.message);
          break;
      }
    };
  }, [url]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);

  const send = useCallback((data: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }, []);

  const createSession = useCallback((name: string, prompt: string, cwd?: string) => {
    send({ type: 'create_session', requestId: nextRequestId(), name, prompt, cwd });
  }, [send]);

  const sendMessage = useCallback((threadId: string, prompt: string) => {
    send({ type: 'send_message', requestId: nextRequestId(), threadId, prompt });
  }, [send]);

  const forkSession = useCallback((sourceThreadId: string, activityId: string, prompt: string) => {
    send({ type: 'fork_session', requestId: nextRequestId(), sourceThreadId, activityId, prompt });
  }, [send]);

  const removeSession = useCallback((threadId: string) => {
    send({ type: 'remove_session', requestId: nextRequestId(), threadId });
  }, [send]);

  return {
    sessions,
    isConnected,
    createSession,
    sendMessage,
    forkSession,
    removeSession,
  };
}
