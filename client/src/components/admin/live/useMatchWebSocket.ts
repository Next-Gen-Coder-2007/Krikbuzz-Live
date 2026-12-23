import { useCallback, useEffect, useRef, useState } from "react";
import type { CommentaryItem, LiveBall, LiveInnings, MatchResult } from "./types.ts";

export type WsStatus = "disconnected" | "connecting" | "connected" | "reconnecting";

const MAX_SEEN_SEQUENCES = 1000;

export interface ChatMessageItem {
  id: string;
  matchId: string | null;
  userId: string;
  userName: string;
  userRole: "fan" | "admin";
  message: string;
  status: "visible" | "flagged" | "hidden";
  createdAt: string;
}

interface UseMatchWebSocketOptions {
  matchId: string | null;
  ready?: boolean;
  onBall: (ball: LiveBall, innings?: LiveInnings, isReplay?: boolean) => void;
  onInningsUpdate: (innings: LiveInnings) => void;
  onCommentary?: (item: CommentaryItem) => void;
  onMatchCompleted?: (result: MatchResult) => void;
  onPredictionsUpdated?: () => void;
  onChatMessage?: (message: ChatMessageItem) => void;
  onSnapshot?: (innings: LiveInnings[], lastSequence: number, cycleId?: string) => void;
  onReset?: (cycleId: string) => void;
  onResyncRequired?: (latestSequence: number) => void;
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

function addBoundedSeq(set: Set<number>, seq: number): void {
  set.add(seq);
  if (set.size > MAX_SEEN_SEQUENCES) {
    const oldest = set.values().next().value;
    if (oldest !== undefined) set.delete(oldest);
  }
}

export function useMatchWebSocket({
  matchId,
  ready = true,
  onBall,
  onInningsUpdate,
  onCommentary,
  onMatchCompleted,
  onPredictionsUpdated,
  onChatMessage,
  onSnapshot,
  onReset,
  onResyncRequired,
}: UseMatchWebSocketOptions) {
  const [status, setStatus] = useState<WsStatus>("disconnected");
  const activeMatchIdRef = useRef<string | null>(matchId);
  const cycleIdRef = useRef<string | null>(null);
  const lastSeqRef = useRef<number>(0);
  const seenSeqRef = useRef<Set<number>>(new Set());
  const retryCountRef = useRef<number>(0);
  const callbacksRef = useRef({
    onBall,
    onInningsUpdate,
    onCommentary,
    onMatchCompleted,
    onPredictionsUpdated,
    onChatMessage,
    onSnapshot,
    onReset,
    onResyncRequired,
  });

  callbacksRef.current = {
    onBall,
    onInningsUpdate,
    onCommentary,
    onMatchCompleted,
    onPredictionsUpdated,
    onChatMessage,
    onSnapshot,
    onReset,
    onResyncRequired,
  };
  activeMatchIdRef.current = matchId;

  // Reset sequence tracking only when switching to a different match
  useEffect(() => {
    lastSeqRef.current = 0;
    cycleIdRef.current = null;
    seenSeqRef.current = new Set();
    retryCountRef.current = 0;
  }, [matchId]);

  useEffect(() => {
    if (!matchId || !ready) {
      setStatus("disconnected");
      return;
    }

    const subscribedMatchId = matchId;
    let disposed = false;
    let activeSocket: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const handleCycleChange = (incomingCycleId?: string) => {
      if (!incomingCycleId) return;
      if (cycleIdRef.current !== null && cycleIdRef.current !== incomingCycleId) {
        seenSeqRef.current = new Set();
        lastSeqRef.current = 0;
        callbacksRef.current.onReset?.(incomingCycleId);
      }
      cycleIdRef.current = incomingCycleId;
    };

    const connect = () => {
      if (disposed || activeMatchIdRef.current !== subscribedMatchId) return;

      const since = lastSeqRef.current;
      const url = `${getWsBaseUrl()}?matchId=${encodeURIComponent(subscribedMatchId)}&since=${since}`;
      setStatus(retryCountRef.current > 0 ? "reconnecting" : "connecting");

      const socket = new WebSocket(url);
      activeSocket = socket;

      socket.onopen = () => {
        if (disposed || socket !== activeSocket) return;
        retryCountRef.current = 0;
        setStatus("connected");
      };

      socket.onmessage = (event) => {
        if (
          disposed ||
          socket !== activeSocket ||
          activeMatchIdRef.current !== subscribedMatchId
        ) {
          return;
        }
        try {
          const data = JSON.parse(event.data as string) as {
            type: string;
            matchId?: string;
            cycleId?: string;
            sequence?: number;
            replayed?: boolean;
            lastSequence?: number;
            latestSequence?: number;
            ball?: LiveBall;
            innings?: LiveInnings | LiveInnings[];
            commentary?: CommentaryItem;
            result?: MatchResult;
            message?: ChatMessageItem;
          };

          if (data.matchId && data.matchId !== subscribedMatchId) return;

          if (data.type === "reset" && data.cycleId) {
            seenSeqRef.current = new Set();
            lastSeqRef.current = 0;
            cycleIdRef.current = data.cycleId;
            callbacksRef.current.onReset?.(data.cycleId);
            return;
          }

          if (data.type === "resync_required") {
            seenSeqRef.current = new Set();
            lastSeqRef.current = 0;
            callbacksRef.current.onResyncRequired?.(data.latestSequence ?? 0);
            return;
          }

          handleCycleChange(data.cycleId);

          if (data.type === "snapshot") {
            if (typeof data.lastSequence === "number" && data.lastSequence > lastSeqRef.current) {
              lastSeqRef.current = data.lastSequence;
            }
            if (Array.isArray(data.innings)) {
              callbacksRef.current.onSnapshot?.(
                data.innings,
                data.lastSequence ?? 0,
                data.cycleId,
              );
            }
          } else if ((data.type === "ball" || data.type === "replay_ball") && data.ball) {
            const seq = data.ball.sequence;
            if (seenSeqRef.current.has(seq)) {
              return;
            }
            if (lastSeqRef.current > 0 && seq > lastSeqRef.current + 1) {
              seenSeqRef.current = new Set();
              lastSeqRef.current = 0;
              callbacksRef.current.onResyncRequired?.(seq);
              return;
            }
            const isReplay = data.type === "replay_ball" || Boolean(data.replayed);
            addBoundedSeq(seenSeqRef.current, seq);
            if (seq > lastSeqRef.current) lastSeqRef.current = seq;
            callbacksRef.current.onBall(
              data.ball,
              !isReplay && data.innings && !Array.isArray(data.innings)
                ? data.innings
                : undefined,
              isReplay,
            );
          } else if (
            data.type === "innings_update" &&
            data.innings &&
            !Array.isArray(data.innings)
          ) {
            callbacksRef.current.onInningsUpdate(data.innings);
          } else if (data.type === "COMMENTARY_GENERATED" && data.commentary) {
            callbacksRef.current.onCommentary?.(data.commentary);
          } else if (data.type === "match_completed" && data.result) {
            callbacksRef.current.onMatchCompleted?.(data.result);
          } else if (data.type === "predictions_updated") {
            callbacksRef.current.onPredictionsUpdated?.();
          } else if (data.type === "chat_message" && data.message) {
            callbacksRef.current.onChatMessage?.(data.message);
          }
        } catch {
          // Ignore malformed payloads
        }
      };

      socket.onclose = () => {
        if (disposed || socket !== activeSocket) return;
        const delay = Math.min(8000, 1000 * 2 ** retryCountRef.current);
        retryCountRef.current += 1;
        setStatus("reconnecting");
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (activeSocket) {
        activeSocket.close();
        activeSocket = null;
      }
      setStatus("disconnected");
    };
  }, [matchId, ready]);

  const setLastSequence = useCallback((seq: number) => {
    if (seq > lastSeqRef.current) {
      lastSeqRef.current = seq;
    }
  }, []);

  const markSequencesSeen = useCallback((seqs: number[]) => {
    for (const seq of seqs) {
      addBoundedSeq(seenSeqRef.current, seq);
      if (seq > lastSeqRef.current) {
        lastSeqRef.current = seq;
      }
    }
  }, []);

  const resetSeenSequences = useCallback(() => {
    seenSeqRef.current = new Set();
    lastSeqRef.current = 0;
  }, []);

  return { status, setLastSequence, markSequencesSeen, resetSeenSequences };
}
