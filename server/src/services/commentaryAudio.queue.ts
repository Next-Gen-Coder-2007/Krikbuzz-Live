import {
  broadcastCommentaryAudioReady,
  getMatchCycleId,
} from "../websocket/matchSocket.js";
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

// Synthesize ElevenLabs audio ONLY for broadcast-worthy moments (overs, wickets, boundaries, summaries, results)
// so ordinary dots/singles don't spam audio or burn API quota.
const VOICE_WORTHY_TYPES = new Set<CommentaryType>([
  "WICKET_ANNOUNCEMENT",
  "BOUNDARY_ANNOUNCEMENT",
  "OVER_SUMMARY",
  "INNINGS_SUMMARY",
  "MATCH_RESULT",
]);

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
const JOB_TTL_MS = 18_000;

const pendingJobs: AudioJob[] = [];
const seenIds = new Set<string>();
const latestSeqByMatch = new Map<string, number>();
let activeCount = 0;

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

function pumpQueue(): void {
  pruneJobs();

  while (activeCount < MAX_CONCURRENCY && pendingJobs.length > 0) {
    const job = pendingJobs.shift()!;
    activeCount += 1;

    void (async () => {
      try {
        const currentCycle = getMatchCycleId(job.matchId);
        if (job.cycleId && currentCycle && job.cycleId !== currentCycle) {
          recordDroppedStaleAudio();
          return;
        }

        const clip = await synthesizeCommentaryAudio({
          commentaryId: job.commentaryId,
          matchId: job.matchId,
          eventSequence: job.eventSequence,
          type: job.type,
          text: job.text,
        });

        // Re-check staleness after TTS latency so outdated audio is never broadcast
        const latestSeq = latestSeqByMatch.get(job.matchId) ?? 0;
        const afterCycle = getMatchCycleId(job.matchId);
        if (job.cycleId && afterCycle && job.cycleId !== afterCycle) {
          recordDroppedStaleAudio();
          return;
        }
        if (job.priority < 80 && latestSeq - job.eventSequence > 2) {
          recordDroppedStaleAudio();
          return;
        }

        broadcastCommentaryAudioReady(job.matchId, {
          commentaryId: clip.commentaryId,
          eventSequence: clip.eventSequence,
          type: job.type,
          priority: job.priority,
          audioUrl: `/matches/${job.matchId}/commentary/${clip.commentaryId}/audio`,
          generatedBy: "elevenlabs",
          createdAt: new Date(clip.createdAt).toISOString(),
        });
      } catch (err) {
        console.warn(
          `[ElevenLabs] Audio generation failed match=${job.matchId} seq=${job.eventSequence}:`,
          err instanceof Error ? err.message : err,
        );
      } finally {
        activeCount -= 1;
        pumpQueue();
      }
    })();
  }
}

/**
 * Schedules asynchronous ElevenLabs audio synthesis AFTER Gemini commentary is broadcast.
 * Never blocks, delays, or throws into the scoring or 2-second simulator pipeline.
 */
export function scheduleCommentaryAudio(
  matchId: string,
  commentary: FormattedCommentary,
): void {
  if (!isElevenLabsConfigured()) return;
  if (!VOICE_WORTHY_TYPES.has(commentary.type)) return;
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

  // Replace older waiting routine jobs so audio never lags behind the 2-second simulator
  if (priority <= 20) {
    for (let i = pendingJobs.length - 1; i >= 0; i -= 1) {
      if (pendingJobs[i]!.matchId === matchId && pendingJobs[i]!.priority <= 20) {
        pendingJobs.splice(i, 1);
        recordDroppedStaleAudio();
      }
    }
  }

  pendingJobs.push({
    commentaryId: commentary.id,
    matchId,
    eventSequence: commentary.eventSequence,
    type: commentary.type,
    text: commentary.commentary,
    priority,
    cycleId: getMatchCycleId(matchId),
    enqueuedAt: Date.now(),
  });

  // Sort by highest priority first, then newest sequence first
  pendingJobs.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.eventSequence - a.eventSequence;
  });

  while (pendingJobs.length > MAX_PENDING_JOBS) {
    pendingJobs.pop();
    recordDroppedStaleAudio();
  }

  pumpQueue();
}
