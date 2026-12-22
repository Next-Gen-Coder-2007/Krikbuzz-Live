import { useEffect, useRef, useState } from "react";
import type { LiveBall, LiveInnings } from "./types.ts";

export type WsStatus = "disconnected" | "connecting" | "connected" | "reconnecting";

interface UseMatchWebSocketOptions {
  matchId: string | null;
  onBall: (ball: LiveBall, innings?: LiveInnings, isReplay?: boolean) => void;
  onInningsUpdate: (innings: LiveInnings) => void;
  onSnapshot?: (innings: LiveInnings[], lastSequence: number) => void;
}

function getWsBaseUrl(): string {
  const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
  try {
    const parsed = new URL(apiUrl);
    const protocol = parsed.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${parsed.host}/ws`;
  } catch {
    return "ws://localhost:5000/ws";
  }
}

export function useMatchWebSocket({
  matchId,
  onBall,
  onInningsUpdate,
  onSnapshot,
}: UseMatchWebSocketOptions) {
  const [status, setStatus] = useState<WsStatus>("disconnected");
  const lastSeqRef = useRef<number>(0);
  const seenSeqRef = useRef<Set<number>>(new Set());
  const retryCountRef = useRef<number>(0);
  const callbacksRef = useRef({ onBall, onInningsUpdate, onSnapshot });

  callbacksRef.current = { onBall, onInningsUpdate, onSnapshot };

  useEffect(() => {
    lastSeqRef.current = 0;
    seenSeqRef.current = new Set();
    retryCountRef.current = 0;

    if (!matchId) {
      setStatus("disconnected");
      return;
    }

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (disposed) return;

      const since = lastSeqRef.current;
      const url = `${getWsBaseUrl()}?matchId=${encodeURIComponent(matchId)}&since=${since}`;
      setStatus(retryCountRef.current > 0 ? "reconnecting" : "connecting");

      socket = new WebSocket(url);

      socket.onopen = () => {
        if (disposed) return;
        retryCountRef.current = 0;
        setStatus("connected");
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const data = JSON.parse(event.data as string) as {
            type: string;
            sequence?: number;
            lastSequence?: number;
            ball?: LiveBall;
            innings?: LiveInnings | LiveInnings[];
          };

          if (data.type === "snapshot") {
            if (typeof data.lastSequence === "number" && data.lastSequence > lastSeqRef.current) {
              lastSeqRef.current = data.lastSequence;
            }
            if (Array.isArray(data.innings)) {
              callbacksRef.current.onSnapshot?.(data.innings, data.lastSequence ?? 0);
            }
          } else if (data.type === "replay_ball" && data.ball) {
            const seq = data.ball.sequence;
            if (!seenSeqRef.current.has(seq)) {
              seenSeqRef.current.add(seq);
              if (seq > lastSeqRef.current) lastSeqRef.current = seq;
              callbacksRef.current.onBall(data.ball, undefined, true);
            }
          } else if (data.type === "ball" && data.ball) {
            const seq = data.ball.sequence;
            if (!seenSeqRef.current.has(seq)) {
              seenSeqRef.current.add(seq);
              if (seq > lastSeqRef.current) lastSeqRef.current = seq;
              callbacksRef.current.onBall(
                data.ball,
                data.innings && !Array.isArray(data.innings) ? data.innings : undefined,
                false,
              );
            }
          } else if (data.type === "innings_update" && data.innings && !Array.isArray(data.innings)) {
            callbacksRef.current.onInningsUpdate(data.innings);
          }
        } catch {
          // Ignore malformed payloads
        }
      };

      socket.onclose = () => {
        if (disposed) return;
        const delay = Math.min(8000, 1000 * 2 ** retryCountRef.current);
        retryCountRef.current += 1;
        setStatus("reconnecting");
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      socket?.close();
      setStatus("disconnected");
    };
  }, [matchId]);

  const setLastSequence = (seq: number) => {
    if (seq > lastSeqRef.current) {
      lastSeqRef.current = seq;
    }
  };

  return { status, setLastSequence };
}
