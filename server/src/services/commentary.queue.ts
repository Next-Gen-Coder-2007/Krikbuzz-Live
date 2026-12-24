interface QueueJob {
  key: string;
  matchId: string;
  priority: number;
  enqueuedAt: number;
  run: () => Promise<void>;
}

const ROUTINE_PRIORITY_CEILING = 30;
const MAX_PENDING_PER_MATCH = 3;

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
    // Pick the highest-priority job whose match is not currently running
    let nextIndex = -1;
    let bestPriority = -1;
    for (let i = 0; i < pendingQueue.length; i += 1) {
      const job = pendingQueue[i]!;
      if (activeMatches.has(job.matchId)) continue;
      if (job.priority > bestPriority) {
        bestPriority = job.priority;
        nextIndex = i;
      }
    }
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
  priority = 20,
): boolean {
  if (seenKeys.has(key)) {
    deduplicatedCount += 1;
    return false;
  }

  trackKey(key);
  enqueuedCount += 1;

  // Never let ordinary routine ball commentary pile up behind the 2-second simulator:
  // drop older waiting routine jobs for the same match so wickets, boundaries, and overs stay live.
  if (priority <= ROUTINE_PRIORITY_CEILING) {
    for (let i = pendingQueue.length - 1; i >= 0; i -= 1) {
      if (
        pendingQueue[i]!.matchId === matchId &&
        pendingQueue[i]!.priority <= ROUTINE_PRIORITY_CEILING
      ) {
        pendingQueue.splice(i, 1);
      }
    }
  }

  pendingQueue.push({ key, matchId, priority, enqueuedAt: Date.now(), run });

  // Bound per-match pending queue by evicting lowest-priority oldest items
  const matchIndices: number[] = [];
  for (let i = 0; i < pendingQueue.length; i += 1) {
    if (pendingQueue[i]!.matchId === matchId) matchIndices.push(i);
  }
  while (matchIndices.length > MAX_PENDING_PER_MATCH) {
    let dropIdx = matchIndices[0]!;
    for (const idx of matchIndices) {
      if (pendingQueue[idx]!.priority < pendingQueue[dropIdx]!.priority) {
        dropIdx = idx;
      }
    }
    pendingQueue.splice(dropIdx, 1);
    matchIndices.length = 0;
    for (let i = 0; i < pendingQueue.length; i += 1) {
      if (pendingQueue[i]!.matchId === matchId) matchIndices.push(i);
    }
  }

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
