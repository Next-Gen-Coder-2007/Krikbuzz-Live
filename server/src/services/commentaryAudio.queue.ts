import {
  broadcastCommentaryAudioReady,
  getMatchCycleId,
  getSharedMatchCycleId,
} from "../websocket/matchSocket.js";
import {
  enqueueBullMQAudio,
  isBullMQEnabled,
  type AudioJobData,
} from "../queues/bullmq.js";
import type { CommentaryType, FormattedCommentary } from "./commentary.types.js";
import {
  isElevenLabsConfigured,
  recordDroppedStaleAudio,
  synthesizeCommentaryAudio,
} from "./elevenlabs.service.js";

const AUDIO_PRIORITIES: Record<CommentaryType, number> = {
  WICKET_ANNOUNCEMENT: 100,
  MATCH_RESULT: 100,
  BOUNDARY_ANNOUNCEMENT: 80,
  INNINGS_SUMMARY: 75,
  OVER_SUMMARY: 65,
  PARTNERSHIP_UPDATE: 55,
  MATCH_SITUATION: 50,
  BALL_COMMENTARY: 20,
};

// Synthesize ElevenLabs audio ONLY for high-impact moments (wickets, sixes, match wrap-up)
// to minimize credit consumption (~75–85% savings per match vs voicing fours/over summaries).
const VOICE_WORTHY_TYPES = new Set<CommentaryType>([
  "WICKET_ANNOUNCEMENT",
  "BOUNDARY_ANNOUNCEMENT",
  "MATCH_RESULT",
]);

function isVoiceWorthyCommentary(commentary: FormattedCommentary): boolean {
  if (!VOICE_WORTHY_TYPES.has(commentary.type)) return false;
  if (commentary.type === "BOUNDARY_ANNOUNCEMENT") {
    return /\bsix\b|\bsixes\b|\bmaximum\b/i.test(commentary.commentary);
  }
  return true;
}

interface AudioJob {
  commentaryId: string;
  matchId: string;
  eventSequence: number;
  type: CommentaryType;
  text: string;
  priority: number;
  cycleId: string | null;
  enqueuedAt: number;
}

const MAX_CONCURRENCY = 2;
const MAX_PENDING_JOBS = 4;
const JOB_TTL_MS = 25_000;

const pendingJobs: AudioJob[] = [];
const seenIds = new Set<string>();
const latestSeqByMatch = new Map<string, number>();
let activeCount = 0;

/**
 * Worker-compatible ElevenLabs TTS job runner (shared by BullMQ worker and fallback queue).
 */
export async function runCommentaryAudioJob(data: AudioJobData): Promise<void> {
  if (!isElevenLabsConfigured()) return;

  const { matchId, commentary, cycleId, priority, enqueuedAt } = data;
  if (Date.now() - enqueuedAt > JOB_TTL_MS && priority < 90) {
    recordDroppedStaleAudio();
    return;
  }

  const currentCycle = await getSharedMatchCycleId(matchId);
  if (cycleId && currentCycle && cycleId !== currentCycle) {
    recordDroppedStaleAudio();
    return;
  }

  const clip = await synthesizeCommentaryAudio({
    commentaryId: commentary.id,
    matchId,
    eventSequence: commentary.eventSequence,
    type: commentary.type,
    text: commentary.commentary,
  });

  // Re-check staleness after TTS latency so outdated audio is never broadcast
  const latestSeq = latestSeqByMatch.get(matchId) ?? 0;
  const afterCycle = await getSharedMatchCycleId(matchId);
  if (cycleId && afterCycle && cycleId !== afterCycle) {
    recordDroppedStaleAudio();
    return;
  }
  if (priority < 80 && latestSeq > 0 && latestSeq - commentary.eventSequence > 3) {
    recordDroppedStaleAudio();
    return;
  }

  broadcastCommentaryAudioReady(matchId, {
    commentaryId: clip.commentaryId,
    eventSequence: clip.eventSequence,
    type: commentary.type,
    priority,
    audioUrl: `/matches/${matchId}/commentary/${clip.commentaryId}/audio`,
    generatedBy: "elevenlabs",
    createdAt: new Date(clip.createdAt).toISOString(),
  });
}

function pruneJobs(): void {
  const now = Date.now();
  for (let i = pendingJobs.length - 1; i >= 0; i -= 1) {
    const job = pendingJobs[i]!;
    const latestSeq = latestSeqByMatch.get(job.matchId) ?? 0;
    const expired = now - job.enqueuedAt > JOB_TTL_MS;
    const tooOldForRoutine = job.priority < 65 && latestSeq - job.eventSequence > 1;
    if (expired || tooOldForRoutine) {
      pendingJobs.splice(i, 1);
      recordDroppedStaleAudio();
    }
  }
}

function pumpFallbackQueue(): void {
  pruneJobs();

  while (activeCount < MAX_CONCURRENCY && pendingJobs.length > 0) {
    const job = pendingJobs.shift()!;
    activeCount += 1;

    void runCommentaryAudioJob({
      matchId: job.matchId,
      commentary: {
        id: job.commentaryId,
        matchId: job.matchId,
        innings: 1,
        over: 0,
        ball: 0,
        eventSequence: job.eventSequence,
        type: job.type,
        commentary: job.text,
        generatedBy: "fallback",
        status: "published",
        model: null,
        createdAt: new Date(job.enqueuedAt).toISOString(),
      },
      cycleId: job.cycleId,
      priority: job.priority,
      enqueuedAt: job.enqueuedAt,
    })
      .catch((err) => {
        console.warn(
          `[ElevenLabs] Audio generation failed match=${job.matchId} seq=${job.eventSequence}:`,
          err instanceof Error ? err.message : err,
        );
      })
      .finally(() => {
        activeCount -= 1;
        pumpFallbackQueue();
      });
  }
}

/**
 * Schedules asynchronous ElevenLabs audio synthesis AFTER Gemini commentary is broadcast.
 * Uses BullMQ when Redis is configured; falls back cleanly to the in-memory queue otherwise.
 * Never blocks, delays, or throws into the scoring or 2-second simulator pipeline.
 */
export function scheduleCommentaryAudio(
  matchId: string,
  commentary: FormattedCommentary,
): void {
  if (!isElevenLabsConfigured()) return;
  if (!isVoiceWorthyCommentary(commentary)) return;
  if (!commentary.commentary?.trim()) return;
  if (seenIds.has(commentary.id)) return;

  const prevLatest = latestSeqByMatch.get(matchId) ?? 0;
  if (commentary.eventSequence > prevLatest) {
    latestSeqByMatch.set(matchId, commentary.eventSequence);
  }

  seenIds.add(commentary.id);
  if (seenIds.size > 500) {
    const oldest = seenIds.values().next().value;
    if (oldest !== undefined) seenIds.delete(oldest);
  }

  const priority = AUDIO_PRIORITIES[commentary.type] ?? 20;
  const jobData: AudioJobData = {
    matchId,
    commentary,
    cycleId: getMatchCycleId(matchId),
    priority,
    enqueuedAt: Date.now(),
  };

  if (isBullMQEnabled()) {
    void enqueueBullMQAudio(jobData).catch((err) => {
      console.warn(
        `[BullMQ:audio] Failed to enqueue commentaryId=${commentary.id}; using fallback:`,
        err instanceof Error ? err.message : err,
      );
      enqueueFallback(jobData);
    });
    return;
  }

  enqueueFallback(jobData);
}

function enqueueFallback(data: AudioJobData): void {
  pendingJobs.push({
    commentaryId: data.commentary.id,
    matchId: data.matchId,
    eventSequence: data.commentary.eventSequence,
    type: data.commentary.type,
    text: data.commentary.commentary,
    priority: data.priority,
    cycleId: data.cycleId,
    enqueuedAt: data.enqueuedAt,
  });

  pendingJobs.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.eventSequence - a.eventSequence;
  });

  while (pendingJobs.length > MAX_PENDING_JOBS) {
    pendingJobs.pop();
    recordDroppedStaleAudio();
  }

  pumpFallbackQueue();
}
