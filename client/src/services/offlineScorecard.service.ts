import type { LiveBall, LiveInnings, MatchScorecard } from "../components/admin/live/types.ts";

const DB_NAME = "krikbuzz_offline_db";
const DB_VERSION = 1;
const STORE_NAME = "scorecards";

export interface OfflineScorecardRecord {
  matchId: string;
  scorecard: MatchScorecard | null;
  inningsList: LiveInnings[];
  recentBalls: LiveBall[];
  lastSequence: number;
  savedAt: string;
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "matchId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

export async function saveOfflineScorecard(record: OfflineScorecardRecord): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // IndexedDB unavailable/quota exceeded — ignore gracefully
  } finally {
    db.close();
  }
}

export async function loadOfflineScorecard(
  matchId: string,
): Promise<OfflineScorecardRecord | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  try {
    return await new Promise<OfflineScorecardRecord | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(matchId);
      req.onsuccess = () => resolve((req.result as OfflineScorecardRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}
