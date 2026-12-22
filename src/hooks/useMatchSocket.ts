import { useEffect, useRef, useState } from 'react';
import type {
  BroadcastGraphicEvent,
  HighlightClip,
  Match,
  StreamSession,
  Team,
} from '../shared/types.ts';

export type SocketConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';

interface UseMatchSocketOptions {
  matchId: string | null;
  role: 'studio' | 'viewer';
  onMatchState?: (match: Match) => void;
  onInitPayload?: (payload: {
    match: Match;
    teams: Team[];
    highlights: HighlightClip[];
    streamSession: StreamSession;
  }) => void;
  onGraphic?: (graphic: BroadcastGraphicEvent) => void;
  onStreamStatus?: (session: StreamSession) => void;
  onHighlightCreated?: (clip: HighlightClip) => void;
  onViewerCount?: (count: number) => void;
}

export function useMatchSocket(options: UseMatchSocketOptions) {
  const { matchId, role } = options;
  const [status, setStatus] = useState<SocketConnectionState>('connecting');
  const wsRef = useRef<WebSocket | null>(null);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  useEffect(() => {
    if (!matchId) {
      setStatus('offline');
      return;
    }

    let closedByCleanup = false;
    let reconnectTimer: number | null = null;
    let attempts = 0;

    const connect = () => {
      if (closedByCleanup) return;
      setStatus(attempts === 0 ? 'connecting' : 'reconnecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          attempts = 0;
          setStatus('connected');
          ws.send(JSON.stringify({ type: 'join', matchId, role }));
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            switch (msg.event) {
              case 'match:init':
                if (msg.payload) callbacksRef.current.onInitPayload?.(msg.payload);
                break;
              case 'match:state':
                if (msg.payload?.match) callbacksRef.current.onMatchState?.(msg.payload.match);
                break;
              case 'match:graphic':
                if (msg.payload) callbacksRef.current.onGraphic?.(msg.payload);
                break;
              case 'stream:status':
                if (msg.payload) callbacksRef.current.onStreamStatus?.(msg.payload);
                break;
              case 'highlight:created':
                if (msg.payload) callbacksRef.current.onHighlightCreated?.(msg.payload);
                break;
              case 'viewer:count':
                if (typeof msg.payload?.viewerCount === 'number') {
                  callbacksRef.current.onViewerCount?.(msg.payload.viewerCount);
                }
                break;
              default:
                break;
            }
          } catch {
            // Ignore malformed socket packet
          }
        };

        ws.onclose = () => {
          if (closedByCleanup) return;
          setStatus('reconnecting');
          attempts += 1;
          const delay = Math.min(8000, 1000 * Math.pow(1.4, attempts));
          reconnectTimer = window.setTimeout(connect, delay);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        setStatus('offline');
      }
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [matchId, role]);

  const sendGraphic = (graphic: BroadcastGraphicEvent) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'graphic', graphic }));
    }
  };

  return { status, sendGraphic };
}
