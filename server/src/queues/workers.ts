import { Worker, type Job } from "bullmq";
import type { Redis } from "ioredis";
import {
  BULLMQ_QUEUE_NAMES,
  createBullMQConnection,
  initBullMQQueues,
  isBullMQEnabled,
  type AudioJobData,
  type CommentaryJobData,
  type MatchSummaryJobData,
} from "./bullmq.js";
import {
  runBallCommentaryJob,
  runMatchResultWrapUpJob,
} from "../services/commentary.service.js";
import { runCommentaryAudioJob } from "../services/commentaryAudio.queue.js";

let commentaryWorker: Worker<CommentaryJobData> | null = null;
let audioWorker: Worker<AudioJobData> | null = null;
let summaryWorker: Worker<MatchSummaryJobData> | null = null;
let workerConnections: Redis[] = [];
let workersStarted = false;
let activeConcurrency = {
  commentary: 0,
  audio: 0,
  matchSummary: 0,
};

export function getBullMQWorkerStatus() {
  return {
    started: workersStarted,
    concurrency: { ...activeConcurrency },
  };
}

function getPositiveIntEnv(name: string, fallback: number, max = 16): number {
  const raw = Number.parseInt(process.env[name] || String(fallback), 10);
  if (!Number.isFinite(raw) || raw < 1) return fallback;
  return Math.min(max, raw);
}

function attachWorkerLogs<T>(name: string, worker: Worker<T>): void {
  worker.on("failed", (job: Job<T> | undefined, err: Error) => {
    console.warn(
      `[BullMQ:${name}] Job failed id=${job?.id ?? "unknown"} attempts=${job?.attemptsMade ?? 0}: ${err.message}`,
    );
  });
  worker.on("error", (err: Error) => {
    console.warn(`[BullMQ:${name}] Worker error: ${err.message}`);
  });
}

export function startBullMQWorkers(): boolean {
  if (workersStarted) return true;
  if (!isBullMQEnabled()) {
    console.log("BullMQ disabled (REDIS_URL not set); using in-memory queue fallback.");
    return false;
  }

  initBullMQQueues();

  const commentaryConcurrency = getPositiveIntEnv(
    "BULLMQ_COMMENTARY_CONCURRENCY",
    getPositiveIntEnv("GEMINI_COMMENTARY_CONCURRENCY", 2, 8),
    8,
  );
  const audioConcurrency = getPositiveIntEnv("BULLMQ_AUDIO_CONCURRENCY", 2, 6);
  const summaryConcurrency = getPositiveIntEnv("BULLMQ_SUMMARY_CONCURRENCY", 1, 4);
  activeConcurrency = {
    commentary: commentaryConcurrency,
    audio: audioConcurrency,
    matchSummary: summaryConcurrency,
  };

  const commConn = createBullMQConnection("worker-commentary");
  const audioConn = createBullMQConnection("worker-audio");
  const summaryConn = createBullMQConnection("worker-summary");
  workerConnections = [commConn, audioConn, summaryConn];

  commentaryWorker = new Worker<CommentaryJobData>(
    BULLMQ_QUEUE_NAMES.commentary,
    async (job) => {
      // Skip stale routine ball commentary older than 12s so Gemini stays near real-time
      if (
        job.data.type === "BALL_COMMENTARY" &&
        Date.now() - job.data.enqueuedAt > 12_000
      ) {
        return;
      }
      await runBallCommentaryJob(job.data);
    },
    { connection: commConn, concurrency: commentaryConcurrency },
  );

  audioWorker = new Worker<AudioJobData>(
    BULLMQ_QUEUE_NAMES.audio,
    async (job) => {
      await runCommentaryAudioJob(job.data);
    },
    { connection: audioConn, concurrency: audioConcurrency },
  );

  summaryWorker = new Worker<MatchSummaryJobData>(
    BULLMQ_QUEUE_NAMES.matchSummary,
    async (job) => {
      await runMatchResultWrapUpJob(job.data.matchId, job.data.result);
    },
    { connection: summaryConn, concurrency: summaryConcurrency },
  );

  attachWorkerLogs("commentary", commentaryWorker);
  attachWorkerLogs("audio", audioWorker);
  attachWorkerLogs("match-summary", summaryWorker);

  workersStarted = true;
  console.log(
    `BullMQ workers started (commentary=${commentaryConcurrency}, audio=${audioConcurrency}, summary=${summaryConcurrency}).`,
  );
  return true;
}

export async function closeBullMQWorkers(): Promise<void> {
  const workers = [commentaryWorker, audioWorker, summaryWorker].filter(Boolean) as Worker[];
  commentaryWorker = null;
  audioWorker = null;
  summaryWorker = null;
  workersStarted = false;

  await Promise.allSettled(workers.map((w) => w.close()));

  const conns = workerConnections;
  workerConnections = [];
  await Promise.allSettled(conns.map((c) => c.quit().catch(() => c.disconnect())));
}
