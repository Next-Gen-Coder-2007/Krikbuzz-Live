import { Queue, type JobsOptions } from "bullmq";
import { Redis } from "ioredis";
import type { CommentaryType, FormattedCommentary } from "../services/commentary.types.js";

export const BULLMQ_QUEUE_NAMES = {
  commentary: "krikbuzz-commentary",
  audio: "krikbuzz-audio",
  matchSummary: "krikbuzz-match-summary",
  push: "krikbuzz-push",
} as const;

export interface PushJobData {
  eventId: string;
  matchId: string;
  title: string;
  body: string;
  url: string;
}

export interface CommentaryJobData {
  matchId: string;
  eventSequence: number;
  type: CommentaryType;
  cycleId: string | null;
  ball: Record<string, unknown>;
  innings: Record<string, unknown>;
  enqueuedAt: number;
}

export interface AudioJobData {
  matchId: string;
  commentary: FormattedCommentary;
  cycleId: string | null;
  priority: number;
  enqueuedAt: number;
}

export interface MatchSummaryJobData {
  matchId: string;
  result: { summary?: string; endReason?: string | null } & Record<string, unknown>;
  enqueuedAt: number;
}

/**
 * BullMQ priority mapping (lower number = HIGHER priority in BullMQ).
 */
export const BULLMQ_PRIORITY: Record<CommentaryType, number> = {
  WICKET_ANNOUNCEMENT: 1,
  MATCH_RESULT: 1,
  BOUNDARY_ANNOUNCEMENT: 2,
  INNINGS_SUMMARY: 3,
  OVER_SUMMARY: 4,
  PARTNERSHIP_UPDATE: 5,
  MATCH_SITUATION: 6,
  BALL_COMMENTARY: 10,
};

let queueConnection: Redis | null = null;
let commentaryQueue: Queue<CommentaryJobData> | null = null;
let audioQueue: Queue<AudioJobData> | null = null;
let matchSummaryQueue: Queue<MatchSummaryJobData> | null = null;
let pushQueue: Queue<PushJobData> | null = null;
let initialized = false;

export function isBullMQEnabled(): boolean {
  const flag = process.env.BULLMQ_ENABLED?.trim().toLowerCase();
  if (flag === "false" || flag === "0") return false;
  return Boolean(process.env.REDIS_URL?.trim());
}

/**
 * Creates a dedicated ioredis connection compatible with BullMQ (`maxRetriesPerRequest: null`).
 * Never shares connections with Redis Pub/Sub or rate-limiter clients.
 */
export function createBullMQConnection(label: string): Redis {
  const url = process.env.REDIS_URL?.trim();
  if (!url) {
    throw new Error("REDIS_URL must be set to create a BullMQ connection.");
  }
  const conn = new Redis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
  conn.on("error", (err: Error) => {
    console.warn(`[BullMQ:${label}] ${err.message}`);
  });
  return conn;
}

const DEFAULT_JOB_OPTS: JobsOptions = {
  removeOnComplete: { age: 600, count: 200 },
  removeOnFail: { age: 3600, count: 200 },
  attempts: 3,
  backoff: {
    type: "exponential",
    delay: 1000,
  },
};

export function initBullMQQueues(): boolean {
  if (initialized) return Boolean(commentaryQueue && audioQueue && matchSummaryQueue);
  initialized = true;

  if (!isBullMQEnabled()) {
    return false;
  }

  queueConnection = createBullMQConnection("queues");
  commentaryQueue = new Queue<CommentaryJobData>(BULLMQ_QUEUE_NAMES.commentary, {
    connection: queueConnection,
    defaultJobOptions: DEFAULT_JOB_OPTS,
  });
  audioQueue = new Queue<AudioJobData>(BULLMQ_QUEUE_NAMES.audio, {
    connection: queueConnection,
    defaultJobOptions: {
      ...DEFAULT_JOB_OPTS,
      attempts: 2,
      backoff: { type: "exponential", delay: 800 },
    },
  });
  matchSummaryQueue = new Queue<MatchSummaryJobData>(BULLMQ_QUEUE_NAMES.matchSummary, {
    connection: queueConnection,
    defaultJobOptions: {
      ...DEFAULT_JOB_OPTS,
      attempts: 3,
      backoff: { type: "exponential", delay: 1500 },
    },
  });
  pushQueue = new Queue<PushJobData>(BULLMQ_QUEUE_NAMES.push, {
    connection: queueConnection,
    defaultJobOptions: {
      ...DEFAULT_JOB_OPTS,
      attempts: 2,
      backoff: { type: "exponential", delay: 1000 },
    },
  });

  console.log("BullMQ queues initialized (commentary, audio, match-summary, push).");
  return true;
}

export async function enqueueBullMQPush(data: PushJobData): Promise<boolean> {
  if (!initBullMQQueues() || !pushQueue) return false;
  const jobId = `push__${data.eventId.replace(/:/g, "_")}`;
  await pushQueue.add("WICKET_PUSH", data, {
    jobId,
    priority: 1,
    attempts: 2,
    backoff: { type: "exponential", delay: 1000 },
  });
  return true;
}

export async function enqueueBullMQCommentary(data: CommentaryJobData): Promise<boolean> {
  if (!initBullMQQueues() || !commentaryQueue) return false;
  const priority = BULLMQ_PRIORITY[data.type] ?? 10;
  // Deterministic jobId provides built-in Redis deduplication per match event & type
  const jobId = `commentary__${data.matchId}__${data.eventSequence}__${data.type}`;
  await commentaryQueue.add(data.type, data, {
    jobId,
    priority,
    attempts: 2,
    backoff: { type: "exponential", delay: 1000 },
  });
  return true;
}

export async function enqueueBullMQAudio(data: AudioJobData): Promise<boolean> {
  if (!initBullMQQueues() || !audioQueue) return false;
  const bullPriority = BULLMQ_PRIORITY[data.commentary.type] ?? 10;
  const jobId = `audio__${data.commentary.id}`;
  await audioQueue.add(data.commentary.type, data, {
    jobId,
    priority: bullPriority,
    attempts: 2,
    backoff: { type: "exponential", delay: 800 },
  });
  return true;
}

export async function enqueueBullMQMatchSummary(
  data: MatchSummaryJobData,
  delayMs = 1500,
): Promise<boolean> {
  if (!initBullMQQueues() || !matchSummaryQueue) return false;
  const jobId = `wrapup__${data.matchId}`;
  await matchSummaryQueue.add("MATCH_RESULT", data, {
    jobId,
    delay: delayMs,
    priority: 1,
    attempts: 3,
    backoff: { type: "exponential", delay: 1500 },
  });
  return true;
}

export async function getBullMQMetrics() {
  if (!isBullMQEnabled() || !commentaryQueue || !audioQueue || !matchSummaryQueue) {
    return {
      enabled: false,
      queues: null,
    };
  }

  try {
    const [commentary, audio, matchSummary] = await Promise.all([
      commentaryQueue.getJobCounts("waiting", "active", "completed", "failed", "delayed"),
      audioQueue.getJobCounts("waiting", "active", "completed", "failed", "delayed"),
      matchSummaryQueue.getJobCounts("waiting", "active", "completed", "failed", "delayed"),
    ]);
    return {
      enabled: true,
      queues: {
        commentary,
        audio,
        matchSummary,
      },
    };
  } catch (err) {
    return {
      enabled: true,
      error: err instanceof Error ? err.message : "Failed to fetch BullMQ metrics",
      queues: null,
    };
  }
}

export interface BullMQJobPreview {
  id: string;
  name: string;
  attemptsMade: number;
  failedReason: string | null;
  durationMs: number | null;
  timestamp: number;
  finishedOn: number | null;
}

async function inspectQueueDetails(queue: Queue) {
  const [counts, failedJobs, completedJobs, waitingJobs] = await Promise.all([
    queue.getJobCounts("waiting", "active", "completed", "failed", "delayed"),
    queue.getJobs(["failed"], 0, 4, false),
    queue.getJobs(["completed"], 0, 4, false),
    queue.getJobs(["waiting"], 0, 0, true),
  ]);
  const oldestWaiting = waitingJobs[0];
  const oldestWaitingAgeMs =
    oldestWaiting && typeof oldestWaiting.timestamp === "number"
      ? Math.max(0, Date.now() - oldestWaiting.timestamp)
      : 0;

  const toPreview = (job: {
    id?: string;
    name: string;
    attemptsMade: number;
    failedReason?: string;
    timestamp: number;
    processedOn?: number;
    finishedOn?: number;
  }): BullMQJobPreview => ({
    id: String(job.id ?? ""),
    name: job.name,
    attemptsMade: job.attemptsMade,
    failedReason: job.failedReason ? job.failedReason.slice(0, 220) : null,
    durationMs:
      job.processedOn && job.finishedOn && job.finishedOn >= job.processedOn
        ? job.finishedOn - job.processedOn
        : null,
    timestamp: job.timestamp,
    finishedOn: job.finishedOn ?? null,
  });

  return {
    counts,
    oldestWaitingAgeMs,
    recentFailed: failedJobs.map(toPreview),
    recentCompleted: completedJobs.map(toPreview),
  };
}

export async function getBullMQDetailedAnalytics() {
  if (!isBullMQEnabled() || !commentaryQueue || !audioQueue || !matchSummaryQueue) {
    return {
      enabled: false,
      queues: null,
    };
  }

  try {
    const [commentary, audio, matchSummary] = await Promise.all([
      inspectQueueDetails(commentaryQueue),
      inspectQueueDetails(audioQueue),
      inspectQueueDetails(matchSummaryQueue),
    ]);
    return {
      enabled: true,
      queues: {
        commentary,
        audio,
        matchSummary,
      },
    };
  } catch (err) {
    return {
      enabled: true,
      error: err instanceof Error ? err.message : "Failed to inspect BullMQ queues",
      queues: null,
    };
  }
}

export async function closeBullMQQueues(): Promise<void> {
  const queues = [commentaryQueue, audioQueue, matchSummaryQueue, pushQueue].filter(Boolean) as Queue[];
  commentaryQueue = null;
  audioQueue = null;
  matchSummaryQueue = null;
  pushQueue = null;
  initialized = false;

  await Promise.allSettled(queues.map((q) => q.close()));
  if (queueConnection) {
    const conn = queueConnection;
    queueConnection = null;
    await conn.quit().catch(() => conn.disconnect());
  }
}
