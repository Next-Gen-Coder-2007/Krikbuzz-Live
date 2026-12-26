import { createHash } from "node:crypto";
import type { CommentaryType } from "./commentary.types.js";
import { getRedisAudioClip, setRedisAudioClip } from "../config/redis.js";
import { getCachedRuntimeSettings } from "./settings.service.js";

export interface ElevenLabsVoiceSettings {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
  speed: number;
}

export interface CachedAudioClip {
  buffer: Buffer;
  contentType: string;
  commentaryId: string;
  matchId: string;
  eventSequence: number;
  createdAt: number;
}

interface ElevenLabsMetrics {
  requests: number;
  successes: number;
  failures: number;
  cacheHits: number;
  droppedStale: number;
  lastLatencyMs: number | null;
  lastError: string | null;
  quotaExceededUntil: number | null;
}

const DEFAULT_MODEL_ID = "eleven_flash_v2_5";
// Default male English voice ID (override via ELEVENLABS_VOICE_ID in server/.env with your preferred Indian English male voice)
const DEFAULT_VOICE_ID = "pNInz6obpgDQGcFmaJgB";
const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_CACHE_ENTRIES = 60;
const CACHE_TTL_MS = 10 * 60 * 1000;
const LIVE_REDIS_TTL_SEC = 10 * 60; // 10 minutes
const RESULT_REDIS_TTL_SEC = 24 * 60 * 60; // 24 hours

const audioCache = new Map<string, CachedAudioClip>();
// Phrase-level cache keyed by normalized speech text so repeated hype lines cost 0 credits
const phraseCache = new Map<string, { buffer: Buffer; contentType: string; createdAt: number }>();
// Coalesce concurrent synthesis requests for the same commentaryId to avoid duplicate ElevenLabs billing
const inFlightSynthesis = new Map<string, Promise<CachedAudioClip>>();

const QUOTA_COOLDOWN_MS = 10 * 60 * 1000; // Pause TTS calls for 10 min after quota_exceeded

const metrics: ElevenLabsMetrics = {
  requests: 0,
  successes: 0,
  failures: 0,
  cacheHits: 0,
  droppedStale: 0,
  lastLatencyMs: null,
  lastError: null,
  quotaExceededUntil: null,
};

export function isElevenLabsConfigured(): boolean {
  if (!getCachedRuntimeSettings().elevenLabsVoiceEnabled) return false;
  const flag = process.env.ELEVENLABS_ENABLED?.trim().toLowerCase();
  if (flag === "false" || flag === "0") return false;
  if (metrics.quotaExceededUntil && Date.now() < metrics.quotaExceededUntil) return false;
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim());
}

export function getElevenLabsConfig() {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim() || "";
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim() || DEFAULT_VOICE_ID;
  const modelId = process.env.ELEVENLABS_MODEL_ID?.trim() || DEFAULT_MODEL_ID;
  const timeoutRaw = Number.parseInt(process.env.ELEVENLABS_TIMEOUT_MS || String(DEFAULT_TIMEOUT_MS), 10);
  const timeoutMs = Number.isFinite(timeoutRaw)
    ? Math.min(20_000, Math.max(2_000, timeoutRaw))
    : DEFAULT_TIMEOUT_MS;
  return { apiKey, voiceId, modelId, timeoutMs };
}

export function getElevenLabsMetrics() {
  pruneExpiredCache();
  const cfg = getElevenLabsConfig();
  return {
    configured: isElevenLabsConfigured(),
    modelId: cfg.modelId,
    cachedClips: audioCache.size,
    ...metrics,
  };
}

export function recordDroppedStaleAudio(): void {
  metrics.droppedStale += 1;
}

/**
 * Dynamic emotional expression profiles for one consistent male commentator voice:
 * - Wickets: dramatic, intense
 * - Sixes / boundaries: excited, energetic
 * - Over / innings / result summaries: warm, authoritative broadcast tone
 * - Ordinary deliveries: calm, conversational
 */
export function getVoiceSettingsForEvent(type: CommentaryType): ElevenLabsVoiceSettings {
  switch (type) {
    case "WICKET_ANNOUNCEMENT":
      return {
        stability: 0.30,
        similarity_boost: 0.80,
        style: 0.65,
        use_speaker_boost: true,
        speed: 1.05,
      };
    case "BOUNDARY_ANNOUNCEMENT":
      return {
        stability: 0.38,
        similarity_boost: 0.80,
        style: 0.55,
        use_speaker_boost: true,
        speed: 1.04,
      };
    case "MATCH_RESULT":
      return {
        stability: 0.58,
        similarity_boost: 0.85,
        style: 0.35,
        use_speaker_boost: true,
        speed: 0.90,
      };
    case "INNINGS_SUMMARY":
      return {
        stability: 0.50,
        similarity_boost: 0.82,
        style: 0.38,
        use_speaker_boost: true,
        speed: 0.96,
      };
    case "OVER_SUMMARY":
    case "PARTNERSHIP_UPDATE":
    case "MATCH_SITUATION":
      return {
        stability: 0.55,
        similarity_boost: 0.78,
        style: 0.25,
        use_speaker_boost: true,
        speed: 1.0,
      };
    case "BALL_COMMENTARY":
    default:
      return {
        stability: 0.68,
        similarity_boost: 0.75,
        style: 0.15,
        use_speaker_boost: true,
        speed: 0.98,
      };
  }
}

/**
 * Improves cricket pronunciation and natural breathing/pauses for ElevenLabs TTS.
 */
export function prepareCricketSpeechText(raw: string, type: CommentaryType): string {
  let text = raw
    .trim()
    .replace(/\b(\d+)\/(\d+)\b/g, "$1 for $2")
    .replace(/\bRR\b/g, "run rate")
    .replace(/\bRRR\b/g, "required run rate")
    .replace(/\bCRR\b/g, "current run rate")
    .replace(/\b(\d+\.\d+)\s*ov\b/gi, "$1 overs")
    .replace(/\b(\d+)\s*ov\b/gi, "$1 overs")
    .replace(/^\d+\.\d+\s*:\s*/, "");

  if (type === "WICKET_ANNOUNCEMENT" && !text.startsWith("...")) {
    text = text.replace(/^WICKET!/i, "Wicket! ...");
  } else if (type === "BOUNDARY_ANNOUNCEMENT") {
    text = text.replace(/^SIX!/i, "Six! ...").replace(/^FOUR!/i, "Four! ...");
  }

  return text.slice(0, type === "MATCH_RESULT" ? 450 : 140);
}

function pruneExpiredCache(): void {
  const now = Date.now();
  for (const [key, clip] of audioCache.entries()) {
    if (now - clip.createdAt > CACHE_TTL_MS) {
      audioCache.delete(key);
    }
  }
  for (const [key, entry] of phraseCache.entries()) {
    if (now - entry.createdAt > RESULT_REDIS_TTL_SEC * 1000) {
      phraseCache.delete(key);
    }
  }
}

function storeLocalCache(clip: CachedAudioClip): void {
  pruneExpiredCache();
  audioCache.set(clip.commentaryId, clip);
  while (audioCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey !== undefined) audioCache.delete(oldestKey);
  }
}

export async function getCachedCommentaryAudio(
  commentaryId: string,
): Promise<CachedAudioClip | null> {
  pruneExpiredCache();
  const local = audioCache.get(commentaryId);
  if (local) {
    metrics.cacheHits += 1;
    return local;
  }

  const fromRedis = await getRedisAudioClip(commentaryId);
  if (fromRedis) {
    metrics.cacheHits += 1;
    storeLocalCache(fromRedis);
    return fromRedis;
  }

  return null;
}

export function deleteCachedAudioForMatch(matchId: string): void {
  for (const [key, clip] of audioCache.entries()) {
    if (clip.matchId === matchId) {
      audioCache.delete(key);
    }
  }
}

export async function synthesizeCommentaryAudio(params: {
  commentaryId: string;
  matchId: string;
  eventSequence: number;
  type: CommentaryType;
  text: string;
}): Promise<CachedAudioClip> {
  const existing = await getCachedCommentaryAudio(params.commentaryId);
  if (existing) {
    return existing;
  }

  const inflight = inFlightSynthesis.get(params.commentaryId);
  if (inflight) {
    return inflight;
  }

  const run = (async (): Promise<CachedAudioClip> => {
    const config = getElevenLabsConfig();
    if (!config.apiKey) {
      throw new Error("ELEVENLABS_API_KEY is not configured.");
    }

    const speechText = prepareCricketSpeechText(params.text, params.type);
    const phraseKey = createHash("sha256")
      .update(`${params.type}:${speechText.toLowerCase().trim()}`)
      .digest("hex")
      .slice(0, 24);
    const cachedPhrase = phraseCache.get(phraseKey);
    if (cachedPhrase) {
      const reused: CachedAudioClip = {
        buffer: cachedPhrase.buffer,
        contentType: cachedPhrase.contentType,
        commentaryId: params.commentaryId,
        matchId: params.matchId,
        eventSequence: params.eventSequence,
        createdAt: Date.now(),
      };
      storeLocalCache(reused);
      const ttlSeconds =
        params.type === "MATCH_RESULT" ? RESULT_REDIS_TTL_SEC : LIVE_REDIS_TTL_SEC;
      await setRedisAudioClip(reused, ttlSeconds);
      metrics.cacheHits += 1;
      return reused;
    }

    const voiceSettings = getVoiceSettingsForEvent(params.type);
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(config.voiceId)}?output_format=mp3_44100_128`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    timer.unref?.();

    const startedAt = performance.now();
    metrics.requests += 1;

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "xi-api-key": config.apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: speechText,
          model_id: config.modelId,
          voice_settings: voiceSettings,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        if (errBody.includes("quota_exceeded")) {
          metrics.quotaExceededUntil = Date.now() + QUOTA_COOLDOWN_MS;
          console.warn(
            "[ElevenLabs] Monthly quota exceeded; pausing TTS synthesis for 10 minutes.",
          );
        }
        throw new Error(
          `ElevenLabs API ${response.status}: ${errBody.slice(0, 180) || response.statusText}`,
        );
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (buffer.length === 0) {
        throw new Error("ElevenLabs returned an empty audio stream.");
      }

      const clip: CachedAudioClip = {
        buffer,
        contentType: "audio/mpeg",
        commentaryId: params.commentaryId,
        matchId: params.matchId,
        eventSequence: params.eventSequence,
        createdAt: Date.now(),
      };

      phraseCache.set(phraseKey, {
        buffer,
        contentType: "audio/mpeg",
        createdAt: Date.now(),
      });
      while (phraseCache.size > MAX_CACHE_ENTRIES) {
        const oldestKey = phraseCache.keys().next().value;
        if (oldestKey !== undefined) phraseCache.delete(oldestKey);
      }

      storeLocalCache(clip);
      const ttlSeconds =
        params.type === "MATCH_RESULT" ? RESULT_REDIS_TTL_SEC : LIVE_REDIS_TTL_SEC;
      await setRedisAudioClip(clip, ttlSeconds);

      metrics.successes += 1;
      metrics.lastLatencyMs = Math.round(performance.now() - startedAt);
      metrics.lastError = null;
      metrics.quotaExceededUntil = null;
      return clip;
    } catch (err) {
      metrics.failures += 1;
      metrics.lastLatencyMs = Math.round(performance.now() - startedAt);
      metrics.lastError = err instanceof Error ? err.message.slice(0, 240) : "Unknown TTS error";
      throw err;
    } finally {
      clearTimeout(timer);
    }
  })();

  inFlightSynthesis.set(params.commentaryId, run);
  try {
    return await run;
  } finally {
    inFlightSynthesis.delete(params.commentaryId);
  }
}
