import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client.ts";
import type { CommentaryAudioReadyPayload } from "../components/admin/live/useMatchWebSocket.ts";
import type { CommentaryItem, LiveBall, MatchResult } from "../components/admin/live/types.ts";
import {
  VOICE_PRIORITIES,
  type VoiceCommentaryItem,
  type VoiceEventType,
} from "../services/instantCommentary.service.ts";
import { VoiceCommentaryQueue } from "../services/voiceQueue.service.ts";

export type VoiceMode = "adaptive" | "instant" | "ai";
export type VoiceStatus = "unsupported" | "off" | "ready" | "speaking" | "paused";
export type VoiceEngine = "elevenlabs" | "browser" | null;

const STORAGE_KEY = "krikbuzz_voice_prefs_v1";

interface SavedPrefs {
  rate: number;
  volume: number;
}

interface ExtendedVoiceItem extends VoiceCommentaryItem {
  audioUrl: string;
}

function loadPrefs(): SavedPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { rate: 1, volume: 0.9 };
    const parsed = JSON.parse(raw) as Partial<SavedPrefs>;
    return {
      rate:
        typeof parsed.rate === "number"
          ? Math.min(1.2, Math.max(0.85, parsed.rate))
          : 1,
      volume:
        typeof parsed.volume === "number"
          ? Math.min(1, Math.max(0, parsed.volume))
          : 0.9,
    };
  } catch {
    return { rate: 1, volume: 0.9 };
  }
}

function savePrefs(prefs: SavedPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function mapCommentaryTypeToPriority(type: string): {
  eventType: VoiceEventType;
  priority: number;
  ttlMs: number;
} {
  const upper = type.toUpperCase();
  if (upper.includes("WICKET")) {
    return { eventType: "wicket", priority: VOICE_PRIORITIES.wicket, ttlMs: 30_000 };
  }
  if (upper.includes("RESULT") || upper.includes("MATCH_END")) {
    return { eventType: "match_result", priority: VOICE_PRIORITIES.match_result, ttlMs: 60_000 };
  }
  if (upper.includes("BOUNDARY") || upper.includes("SIX") || upper.includes("FOUR")) {
    return { eventType: "six", priority: VOICE_PRIORITIES.six, ttlMs: 20_000 };
  }
  if (upper.includes("INNINGS")) {
    return { eventType: "innings_summary", priority: VOICE_PRIORITIES.innings_summary, ttlMs: 35_000 };
  }
  return { eventType: "over_summary", priority: VOICE_PRIORITIES.over_summary, ttlMs: 25_000 };
}

/**
 * ElevenLabs-only broadcast voice player:
 * - Plays realistic ElevenLabs HD MP3 clips for wickets, boundaries, over summaries, innings summaries, and match results.
 * - Never falls back to robotic browser SpeechSynthesis voices.
 * - Automatically prioritizes, deduplicates, expires, and interrupts older audio.
 */
export function useVoiceCommentary(matchId: string | null) {
  const supported = typeof window !== "undefined" && typeof Audio !== "undefined";
  const initialPrefs = useRef<SavedPrefs>(loadPrefs()).current;

  const [enabled, setEnabled] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mode, setModeState] = useState<VoiceMode>("ai");
  const [rate, setRateState] = useState<number>(initialPrefs.rate);
  const [volume, setVolumeState] = useState<number>(initialPrefs.volume);
  const [voiceURI, setVoiceURIState] = useState<string | null>(null);
  const [currentItem, setCurrentItem] = useState<VoiceCommentaryItem | null>(null);
  const [currentEngine, setCurrentEngine] = useState<VoiceEngine>(null);

  const queueRef = useRef<VoiceCommentaryQueue>(new VoiceCommentaryQueue());
  const commentaryTextCacheRef = useRef<Map<string, string>>(new Map());
  const activeItemRef = useRef<ExtendedVoiceItem | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);
  const enabledRef = useRef(enabled);
  const pausedRef = useRef(paused);
  const mutedRef = useRef(muted);
  const rateRef = useRef(rate);
  const volumeRef = useRef(volume);
  const playbackTokenRef = useRef(0);

  enabledRef.current = enabled;
  pausedRef.current = paused;
  mutedRef.current = muted;
  rateRef.current = rate;
  volumeRef.current = volume;

  const cleanupAudioElement = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.src = "";
      audioElRef.current = null;
    }
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    savePrefs({ rate, volume });
  }, [rate, volume]);

  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.volume = muted ? 0 : volume;
      audioElRef.current.muted = muted;
    }
  }, [volume, muted]);

  const pumpNext = useCallback(() => {
    if (!supported || !enabledRef.current || pausedRef.current || mutedRef.current) return;
    if (activeItemRef.current !== null) return;

    const next = queueRef.current.dequeueNext() as ExtendedVoiceItem | null;
    if (!next || !next.audioUrl) {
      setCurrentItem(null);
      setCurrentEngine(null);
      return;
    }

    const token = ++playbackTokenRef.current;
    activeItemRef.current = next;
    setCurrentItem(next);
    setCurrentEngine("elevenlabs");

    const finishCurrent = () => {
      if (playbackTokenRef.current !== token) return;
      cleanupAudioElement();
      activeItemRef.current = null;
      setCurrentItem(null);
      setCurrentEngine(null);
      pumpNext();
    };

    void api
      .get<Blob>(next.audioUrl, { responseType: "blob" })
      .then(({ data }) => {
        if (playbackTokenRef.current !== token) return;
        if (!enabledRef.current || mutedRef.current) {
          finishCurrent();
          return;
        }
        const objectUrl = URL.createObjectURL(data);
        const audio = new Audio(objectUrl);
        audio.volume = mutedRef.current ? 0 : volumeRef.current;
        audio.playbackRate = Math.min(1.2, Math.max(0.85, rateRef.current));
        audioObjectUrlRef.current = objectUrl;
        audioElRef.current = audio;

        audio.onended = finishCurrent;
        audio.onerror = finishCurrent;

        if (pausedRef.current) return;
        void audio.play().catch(finishCurrent);
      })
      .catch(() => {
        // Stay silent cleanly on transient audio failure — never fall back to robotic browser speech
        finishCurrent();
      });
  }, [supported, cleanupAudioElement]);

  const stop = useCallback(() => {
    playbackTokenRef.current += 1;
    cleanupAudioElement();
    queueRef.current.clear();
    activeItemRef.current = null;
    setCurrentItem(null);
    setCurrentEngine(null);
    setPaused(false);
  }, [cleanupAudioElement]);

  useEffect(() => {
    stop();
    queueRef.current.resetMatch();
    commentaryTextCacheRef.current.clear();
    return () => {
      cleanupAudioElement();
    };
  }, [matchId, stop, cleanupAudioElement]);

  const enable = useCallback(() => {
    if (!supported) return;
    setEnabled(true);
    setPaused(false);
    setMuted(false);
  }, [supported]);

  const disable = useCallback(() => {
    setEnabled(false);
    stop();
  }, [stop]);

  const togglePause = useCallback(() => {
    if (!supported || !enabledRef.current) return;
    if (pausedRef.current) {
      setPaused(false);
      pausedRef.current = false;
      if (audioElRef.current) {
        void audioElRef.current.play().catch(() => {});
      } else {
        pumpNext();
      }
    } else {
      setPaused(true);
      pausedRef.current = true;
      audioElRef.current?.pause();
    }
  }, [supported, pumpNext]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (next) {
        playbackTokenRef.current += 1;
        cleanupAudioElement();
        activeItemRef.current = null;
        setCurrentItem(null);
        setCurrentEngine(null);
      } else if (enabledRef.current && !pausedRef.current) {
        pumpNext();
      }
      return next;
    });
  }, [pumpNext, cleanupAudioElement]);

  const skip = useCallback(() => {
    if (!supported) return;
    playbackTokenRef.current += 1;
    cleanupAudioElement();
    activeItemRef.current = null;
    setCurrentItem(null);
    setCurrentEngine(null);
    if (enabledRef.current && !pausedRef.current && !mutedRef.current) {
      pumpNext();
    }
  }, [supported, pumpNext, cleanupAudioElement]);

  const enqueueItem = useCallback(
    (item: ExtendedVoiceItem) => {
      if (!supported || !enabledRef.current || mutedRef.current) return;
      const { accepted, shouldInterrupt } = queueRef.current.enqueue(
        item,
        activeItemRef.current,
      );
      if (!accepted) return;

      if (shouldInterrupt) {
        playbackTokenRef.current += 1;
        cleanupAudioElement();
        activeItemRef.current = null;
      }

      if (!pausedRef.current) {
        pumpNext();
      }
    },
    [supported, pumpNext, cleanupAudioElement],
  );

  // Track latest sequence for staleness detection without speaking ordinary balls with local TTS
  const enqueueBall = useCallback(
    (ball: LiveBall, _isReplay: boolean, _playerName: (id: string | null) => string) => {
      queueRef.current.setLatestSequence(ball.sequence);
    },
    [],
  );

  // Cache commentary text so the player displays the exact spoken sentence when ElevenLabs MP3 arrives
  const enqueueAiCommentary = useCallback((item: CommentaryItem) => {
    if (item.id && item.commentary) {
      commentaryTextCacheRef.current.set(item.id, item.commentary.trim());
      if (commentaryTextCacheRef.current.size > 100) {
        const oldest = commentaryTextCacheRef.current.keys().next().value;
        if (oldest !== undefined) commentaryTextCacheRef.current.delete(oldest);
      }
    }
  }, []);

  const enqueueElevenLabsAudio = useCallback(
    (audio: CommentaryAudioReadyPayload) => {
      const meta = mapCommentaryTypeToPriority(audio.type);
      const cachedText =
        commentaryTextCacheRef.current.get(audio.commentaryId) ??
        "Playing broadcast commentary...";

      enqueueItem({
        id: `elevenlabs-${audio.commentaryId}`,
        text: cachedText,
        priority: Math.max(meta.priority, audio.priority || 0),
        source: "ai",
        eventType: meta.eventType,
        sequence: audio.eventSequence,
        createdAt: Date.now(),
        ttlMs: meta.ttlMs,
        audioUrl: audio.audioUrl,
      });
    },
    [enqueueItem],
  );

  const enqueueMatchResult = useCallback(
    (_matchIdValue: string, _result: MatchResult) => {
      // Match result audio arrives via ElevenLabs COMMENTARY_AUDIO_READY (never robotic browser speech)
    },
    [],
  );

  const setVolume = useCallback((nextVol: number) => {
    const clamped = Math.min(1, Math.max(0, nextVol));
    setVolumeState(clamped);
    if (clamped > 0 && mutedRef.current) {
      setMuted(false);
    }
  }, []);

  const status: VoiceStatus = !supported
    ? "unsupported"
    : !enabled
      ? "off"
      : paused
        ? "paused"
        : currentItem
          ? "speaking"
          : "ready";

  return {
    supported,
    enabled,
    status,
    paused,
    muted,
    mode,
    rate,
    volume,
    currentEngine,
    voiceURI,
    voices: [] as { uri: string; name: string; lang: string }[],
    currentItem,
    enable,
    disable,
    togglePause,
    toggleMute,
    skip,
    stop,
    setMode: setModeState,
    setRate: setRateState,
    setVolume,
    setVoiceURI: setVoiceURIState,
    enqueueBall,
    enqueueAiCommentary,
    enqueueElevenLabsAudio,
    enqueueMatchResult,
  };
}
