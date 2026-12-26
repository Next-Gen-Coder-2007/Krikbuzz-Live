import { useCallback, useEffect, useRef, useState } from "react";
import type { CommentaryItem, LiveBall, LiveInnings, MatchResult } from "./types.ts";

export type WsStatus = "disconnected" | "connecting" | "connected" | "reconnecting";

const MAX_SEEN_SEQUENCES = 1000;
const MAX_PENDING_BALLS = 200;
const GAP_RESYNC_DELAY_MS = 1500;
const MAX_RECOVERY_RETRIES = 4;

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

interface PendingBallEntry {
  ball: LiveBall;
  innings: LiveInnings | undefined;
  isReplay: boolean;
}

export interface CommentaryAudioReadyPayload {
  commentaryId: string;
  eventSequence: number;
  type: string;
  priority: number;
  audioUrl: string;
  generatedBy: "elevenlabs";
  createdAt: string;
}

export interface PublicSettingsPayload {
  elevenLabsVoiceEnabled?: boolean;
  geminiCommentaryEnabled?: boolean;
  geminiAskEnabled?: boolean;
  geminiSummaryEnabled?: boolean;
  geminiModerationEnabled?: boolean;
  chatEnabled?: boolean;
  maintenanceMode?: boolean;
}

interface UseMatchWebSocketOptions {
  matchId: string | null;
  ready?: boolean;
  onBall: (ball: LiveBall, innings?: LiveInnings, isReplay?: boolean) => void;
  onInningsUpdate: (innings: LiveInnings) => void;
  onCommentary?: (item: CommentaryItem) => void;
  onCommentaryAudio?: (audio: CommentaryAudioReadyPayload) => void;
  onMatchCompleted?: (result: MatchResult) => void;
  onPredictionsUpdated?: () => void;
  onChatMessage?: (message: ChatMessageItem) => void;
  onSettingsUpdated?: (settings: PublicSettingsPayload) => void;
  onSnapshot?: (innings: LiveInnings[], lastSequence: number, cycleId?: string) => void;
  onReset?: (cycleId: string) => void;
  onResyncRequired?: (latestSequence: number) => void | Promise<void>;
}

function getWsBaseUrl(): string {
  const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
  try {
    const parsed = new URL(apiUrl, window.location.origin);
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
  onCommentaryAudio,
  onMatchCompleted,
  onPredictionsUpdated,
  onChatMessage,
  onSettingsUpdated,
  onSnapshot,
  onReset,
  onResyncRequired,
}: UseMatchWebSocketOptions) {
  const [status, setStatus] = useState<WsStatus>("disconnected");
  const activeMatchIdRef = useRef<string | null>(matchId);
  const cycleIdRef = useRef<string | null>(null);
  // Contiguous sequence cursor: ONLY advances when every sequence <= cursor is processed
  const lastContiguousSeqRef = useRef<number>(0);
  // Bounded out-of-order buffer for deliveries that arrive ahead of a missing sequence
  const pendingBallsRef = useRef<Map<number, PendingBallEntry>>(new Map());
  const seenSeqRef = useRef<Set<number>>(new Set());
  const retryCountRef = useRef<number>(0);
  // Explicit recovering state: while REST recovery runs, incoming live WS events are buffered
  // instead of overlapping with REST recovery or bypassing the gap check with a zero cursor.
  const recoveringRef = useRef<boolean>(false);
  const [isRecovering, setIsRecovering] = useState(false);
  const recoverySafetyTimerRef = useRef<number | null>(null);
  const callbacksRef = useRef({
    onBall,
    onInningsUpdate,
    onCommentary,
    onCommentaryAudio,
    onMatchCompleted,
    onPredictionsUpdated,
    onChatMessage,
    onSettingsUpdated,
    onSnapshot,
    onReset,
    onResyncRequired,
  });

  callbacksRef.current = {
    onBall,
    onInningsUpdate,
    onCommentary,
    onCommentaryAudio,
    onMatchCompleted,
    onPredictionsUpdated,
    onChatMessage,
    onSettingsUpdated,
    onSnapshot,
    onReset,
    onResyncRequired,
  };
  activeMatchIdRef.current = matchId;

  const gapTimerRef = useRef<number | null>(null);

  const clearRecoverySafetyTimer = useCallback(() => {
    if (recoverySafetyTimerRef.current !== null) {
      window.clearTimeout(recoverySafetyTimerRef.current);
      recoverySafetyTimerRef.current = null;
    }
  }, []);
  const clearGapTimer = useCallback(() => {
    if (gapTimerRef.current !== null) {
      window.clearTimeout(gapTimerRef.current);
      gapTimerRef.current = null;
    }
  }, []);

  const finishRecovery = useCallback(() => {
    clearRecoverySafetyTimer();
    if (!recoveringRef.current) return;
    recoveringRef.current = false;
    setIsRecovering(false);

    // Flush any buffered live balls that now attach contiguously in ascending sequence order
    while (pendingBallsRef.current.has(lastContiguousSeqRef.current + 1)) {
      const nextSeq = lastContiguousSeqRef.current + 1;
      const entry = pendingBallsRef.current.get(nextSeq)!;
      pendingBallsRef.current.delete(nextSeq);
      addBoundedSeq(seenSeqRef.current, nextSeq);
      lastContiguousSeqRef.current = nextSeq;
      callbacksRef.current.onBall(entry.ball, entry.innings, entry.isReplay);
    }
  }, [clearRecoverySafetyTimer]);

  // Reset sequence tracking only when switching to a different match
  useEffect(() => {
    clearGapTimer();
    clearRecoverySafetyTimer();
    recoveringRef.current = false;
    setIsRecovering(false);
    lastContiguousSeqRef.current = 0;
    pendingBallsRef.current.clear();
    cycleIdRef.current = null;
    seenSeqRef.current = new Set();
    retryCountRef.current = 0;
  }, [matchId, clearGapTimer, clearRecoverySafetyTimer]);

  useEffect(() => {
    if (!matchId || !ready) {
      setStatus("disconnected");
      return;
    }

    const subscribedMatchId = matchId;
    let disposed = false;
    let activeSocket: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const resetSequenceState = () => {
      clearGapTimer();
      clearRecoverySafetyTimer();
      recoveringRef.current = false;
      setIsRecovering(false);
      seenSeqRef.current = new Set();
      pendingBallsRef.current.clear();
      lastContiguousSeqRef.current = 0;
    };

    const handleCycleChange = (incomingCycleId?: string) => {
      if (!incomingCycleId) return;
      if (cycleIdRef.current !== null && cycleIdRef.current !== incomingCycleId) {
        resetSequenceState();
        callbacksRef.current.onReset?.(incomingCycleId);
      }
      cycleIdRef.current = incomingCycleId;
    };

    const triggerResync = (targetSeq: number, attempt = 0) => {
      if (attempt === 0 && recoveringRef.current) return;
      clearGapTimer();
      clearRecoverySafetyTimer();
      recoveringRef.current = true;
      setIsRecovering(true);

      // Keep lastContiguousSeqRef intact (NEVER reset to 0) and keep pendingBallsRef ready to
      // buffer incoming live WS deliveries while REST recovery runs.
      const maybePromise = callbacksRef.current.onResyncRequired?.(targetSeq);
      if (maybePromise && typeof (maybePromise as Promise<void>).then === "function") {
        (maybePromise as Promise<void>)
          .then(() => {
            if (!disposed && activeMatchIdRef.current === subscribedMatchId) {
              finishRecovery();
            }
          })
          .catch(() => {
            if (disposed || activeMatchIdRef.current !== subscribedMatchId) return;
            // Failed REST recovery: STAY in recovering mode and retry with bounded exponential backoff
            if (attempt < MAX_RECOVERY_RETRIES) {
              const backoffMs = Math.min(8000, 1000 * 2 ** attempt);
              recoverySafetyTimerRef.current = window.setTimeout(() => {
                if (!disposed && activeMatchIdRef.current === subscribedMatchId) {
                  triggerResync(lastContiguousSeqRef.current, attempt + 1);
                }
              }, backoffMs);
            } else {
              // Recovery retries exhausted: close socket so reconnect replays from lastContiguousSeqRef
              pendingBallsRef.current.clear();
              recoveringRef.current = false;
              setIsRecovering(false);
              activeSocket?.close();
            }
          });
      } else {
        // Safety net for synchronous callers: auto-exit recovery after 5s if not explicitly completed
        recoverySafetyTimerRef.current = window.setTimeout(() => {
          if (!disposed && activeMatchIdRef.current === subscribedMatchId) {
            finishRecovery();
          }
        }, 5000);
      }
    };

    const drainPending = () => {
      let advanced = false;
      while (pendingBallsRef.current.has(lastContiguousSeqRef.current + 1)) {
        const nextSeq = lastContiguousSeqRef.current + 1;
        const entry = pendingBallsRef.current.get(nextSeq)!;
        pendingBallsRef.current.delete(nextSeq);
        addBoundedSeq(seenSeqRef.current, nextSeq);
        lastContiguousSeqRef.current = nextSeq;
        advanced = true;
        callbacksRef.current.onBall(entry.ball, entry.innings, entry.isReplay);
      }
      if (advanced && pendingBallsRef.current.size === 0) {
        clearGapTimer();
      }
    };

    const scheduleGapRecovery = (targetSeq: number) => {
      if (gapTimerRef.current !== null) return;
      gapTimerRef.current = window.setTimeout(() => {
        gapTimerRef.current = null;
        if (disposed || activeMatchIdRef.current !== subscribedMatchId) return;
        if (pendingBallsRef.current.size > 0) {
          // Request recovery from the caller without advancing past the missing sequence
          triggerResync(targetSeq);
        }
      }, GAP_RESYNC_DELAY_MS);
    };

    const connect = () => {
      if (disposed || activeMatchIdRef.current !== subscribedMatchId) return;

      // Always reconnect using the last CONTIGUOUSLY processed sequence so gaps are replayed
      const since = lastContiguousSeqRef.current;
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
            audio?: CommentaryAudioReadyPayload;
            result?: MatchResult;
            message?: ChatMessageItem;
            settings?: PublicSettingsPayload;
          };

          if (data.matchId && data.matchId !== subscribedMatchId) return;

          if (data.type === "reset" && data.cycleId) {
            resetSequenceState();
            cycleIdRef.current = data.cycleId;
            callbacksRef.current.onReset?.(data.cycleId);
            return;
          }

          if (data.type === "resync_required") {
            triggerResync(data.latestSequence ?? 0);
            return;
          }

          handleCycleChange(data.cycleId);

          if (data.type === "snapshot") {
            // Only advance the contiguous cursor from a snapshot when no gap is currently buffered
            if (
              pendingBallsRef.current.size === 0 &&
              typeof data.lastSequence === "number" &&
              data.lastSequence > lastContiguousSeqRef.current
            ) {
              lastContiguousSeqRef.current = data.lastSequence;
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
            if (seq <= lastContiguousSeqRef.current || seenSeqRef.current.has(seq)) {
              return;
            }

            const isReplay = data.type === "replay_ball" || Boolean(data.replayed);
            const inningsPayload =
              !isReplay && data.innings && !Array.isArray(data.innings)
                ? data.innings
                : undefined;

            // While REST recovery is running, buffer incoming live balls up to MAX_PENDING_BALLS.
            // NEVER delete the lowest pending event — if capacity is reached, close and reconnect
            // cleanly from lastContiguousSeqRef so MongoDB replays every missed ball in order.
            if (recoveringRef.current) {
              if (!pendingBallsRef.current.has(seq)) {
                if (pendingBallsRef.current.size >= MAX_PENDING_BALLS) {
                  pendingBallsRef.current.clear();
                  clearRecoverySafetyTimer();
                  recoveringRef.current = false;
                  setIsRecovering(false);
                  socket.close();
                  return;
                }
                pendingBallsRef.current.set(seq, {
                  ball: data.ball,
                  innings: inningsPayload,
                  isReplay,
                });
              }
              return;
            }

            // If we have no baseline cursor yet, start from this delivery only if it's contiguous
            if (lastContiguousSeqRef.current === 0 && seq > 1) {
              pendingBallsRef.current.set(seq, { ball: data.ball, innings: inningsPayload, isReplay });
              addBoundedSeq(seenSeqRef.current, seq);
              lastContiguousSeqRef.current = seq;
              pendingBallsRef.current.delete(seq);
              callbacksRef.current.onBall(data.ball, inningsPayload, isReplay);
              drainPending();
              return;
            }

            if (pendingBallsRef.current.has(seq)) {
              return;
            }

            if (seq === lastContiguousSeqRef.current + 1) {
              pendingBallsRef.current.set(seq, {
                ball: data.ball,
                innings: inningsPayload,
                isReplay,
              });
              drainPending();
            } else {
              // Gap detected: do NOT advance lastContiguousSeqRef past the missing sequence!
              // Stop accepting additional out-of-order events once capacity is reached and trigger recovery.
              if (pendingBallsRef.current.size >= MAX_PENDING_BALLS) {
                triggerResync(lastContiguousSeqRef.current);
              } else {
                pendingBallsRef.current.set(seq, {
                  ball: data.ball,
                  innings: inningsPayload,
                  isReplay,
                });
                scheduleGapRecovery(lastContiguousSeqRef.current);
              }
            }
          } else if (
            data.type === "innings_update" &&
            data.innings &&
            !Array.isArray(data.innings)
          ) {
            callbacksRef.current.onInningsUpdate(data.innings);
          } else if (data.type === "COMMENTARY_GENERATED" && data.commentary) {
            callbacksRef.current.onCommentary?.(data.commentary);
          } else if (data.type === "COMMENTARY_AUDIO_READY" && data.audio) {
            callbacksRef.current.onCommentaryAudio?.(data.audio);
          } else if (data.type === "match_completed" && data.result) {
            callbacksRef.current.onMatchCompleted?.(data.result);
          } else if (data.type === "predictions_updated") {
            callbacksRef.current.onPredictionsUpdated?.();
          } else if (data.type === "chat_message" && data.message) {
            callbacksRef.current.onChatMessage?.(data.message);
          } else if (data.type === "SETTINGS_UPDATED" && data.settings) {
            callbacksRef.current.onSettingsUpdated?.(data.settings);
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
      clearGapTimer();
      clearRecoverySafetyTimer();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (activeSocket) {
        activeSocket.close();
        activeSocket = null;
      }
      setStatus("disconnected");
    };
  }, [matchId, ready, clearGapTimer, clearRecoverySafetyTimer, finishRecovery]);

  const setLastSequence = useCallback(
    (seq: number) => {
      if (seq > lastContiguousSeqRef.current && pendingBallsRef.current.size === 0) {
        lastContiguousSeqRef.current = seq;
      }
    },
    [],
  );

  const markSequencesSeen = useCallback((seqs: number[]) => {
    const sorted = [...seqs].sort((a, b) => a - b);
    for (const seq of sorted) {
      addBoundedSeq(seenSeqRef.current, seq);
      // Only advance the contiguous cursor when there is no gap (or when initializing from 0)
      if (
        lastContiguousSeqRef.current === 0 ||
        seq === lastContiguousSeqRef.current + 1
      ) {
        lastContiguousSeqRef.current = seq;
      }
    }
    // Drain any buffered pending balls that now attach contiguously
    while (pendingBallsRef.current.has(lastContiguousSeqRef.current + 1)) {
      const nextSeq = lastContiguousSeqRef.current + 1;
      const entry = pendingBallsRef.current.get(nextSeq)!;
      pendingBallsRef.current.delete(nextSeq);
      addBoundedSeq(seenSeqRef.current, nextSeq);
      lastContiguousSeqRef.current = nextSeq;
      callbacksRef.current.onBall(entry.ball, entry.innings, entry.isReplay);
    }
  }, []);

  const resetSeenSequences = useCallback(() => {
    clearGapTimer();
    clearRecoverySafetyTimer();
    recoveringRef.current = false;
    setIsRecovering(false);
    seenSeqRef.current = new Set();
    pendingBallsRef.current.clear();
    lastContiguousSeqRef.current = 0;
  }, [clearGapTimer, clearRecoverySafetyTimer]);

  return {
    status,
    isRecovering,
    setLastSequence,
    markSequencesSeen,
    resetSeenSequences,
    completeRecovery: finishRecovery,
  };
}
