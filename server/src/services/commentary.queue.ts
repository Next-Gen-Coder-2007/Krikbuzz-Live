interface QueueJob {
  key: string;
  matchId: string;
  run: () => Promise<void>;
}

interface QueueMetrics {
  enqueued: number;
  processed: number;
  failed: number;
  deduplicated: number;
  pending: number;
  active: number;
  maxConcurrency: number;
}

const pendingQueue: QueueJob[] = [];
const activeMatches = new Set<string>();
const seenKeys = new Set<string>();
const MAX_SEEN_KEYS = 2000;

let activeWorkers = 0;
let enqueuedCount = 0;
let processedCount = 0;
let failedCount = 0;
let deduplicatedCount = 0;

function getMaxConcurrency(): number {
  const raw = Number.parseInt(process.env.GEMINI_COMMENTARY_CONCURRENCY || "2", 10);
  return Number.isFinite(raw) ? Math.min(8, Math.max(1, raw)) : 2;
}

function trackKey(key: string): void {
  seenKeys.add(key);
  if (seenKeys.size > MAX_SEEN_KEYS) {
    const oldest = seenKeys.values().next().value;
    if (oldest !== undefined) seenKeys.delete(oldest);
  }
}

function drain(): void {
  const maxConcurrency = getMaxConcurrency();
  while (activeWorkers < maxConcurrency) {
    // Pick the first job whose match is not currently running (preserves per-match ordering)
    const nextIndex = pendingQueue.findIndex((job) => !activeMatches.has(job.matchId));
    if (nextIndex === -1) break;

    const [job] = pendingQueue.splice(nextIndex, 1);
    if (!job) break;

    activeWorkers += 1;
    activeMatches.add(job.matchId);

    void job
      .run()
      .then(() => {
        processedCount += 1;
      })
      .catch(() => {
        failedCount += 1;
      })
      .finally(() => {
        activeWorkers -= 1;
        activeMatches.delete(job.matchId);
        drain();
      });
  }
}

export function enqueueCommentaryJob(
  key: string,
  matchId: string,
  run: () => Promise<void>,
): boolean {
  if (seenKeys.has(key)) {
    deduplicatedCount += 1;
    return false;
  }

  trackKey(key);
  enqueuedCount += 1;
  pendingQueue.push({ key, matchId, run });
  drain();
  return true;
}

export function clearMatchCommentaryQueue(matchId: string): void {
  for (let i = pendingQueue.length - 1; i >= 0; i -= 1) {
    if (pendingQueue[i]?.matchId === matchId) {
      pendingQueue.splice(i, 1);
    }
  }
  const prefix = `${matchId}:`;
  for (const key of seenKeys) {
    if (key.startsWith(prefix)) {
      seenKeys.delete(key);
    }
  }
}

export function getCommentaryQueueStats(): QueueMetrics {
  return {
    enqueued: enqueuedCount,
    processed: processedCount,
    failed: failedCount,
    deduplicated: deduplicatedCount,
    pending: pendingQueue.length,
    active: activeWorkers,
    maxConcurrency: getMaxConcurrency(),
  };
}
