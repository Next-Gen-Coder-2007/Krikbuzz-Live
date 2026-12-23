import { api } from "../../../api/client.ts";
import type { LiveBall, MatchScorecard } from "./types.ts";

export interface MatchRecoveryResult {
  scorecard: MatchScorecard;
  missedBalls: LiveBall[];
  recoveredSeqs: number[];
  maxSequence: number;
}

/**
 * Merges incoming balls into an existing list idempotently, deduplicating by
 * `sequence` and keeping descending order for display.
 */
export function mergeBallsBySequence(
  existing: LiveBall[],
  incoming: LiveBall[],
): LiveBall[] {
  if (incoming.length === 0) return existing;
  const dedup = new Map<number, LiveBall>();
  for (const ball of existing) dedup.set(ball.sequence, ball);
  for (const ball of incoming) dedup.set(ball.sequence, ball);
  return Array.from(dedup.values()).sort((a, b) => b.sequence - a.sequence);
}

/**
 * Computes the highest ball sequence already reflected in a scorecard.
 */
export function getScorecardMaxSequence(scorecard: MatchScorecard | null): number {
  if (!scorecard) return 0;
  return scorecard.innings.reduce(
    (max, inn) => Math.max(max, inn.lastBallSequence ?? 0),
    0,
  );
}

/**
 * Standardized sequence-based REST recovery used by every WebSocket consumer.
 * Fetches ONLY deliveries strictly after `since` alongside a fresh scorecard.
 */
export async function recoverMatchViaRest(
  matchId: string,
  since: number,
): Promise<MatchRecoveryResult> {
  const safeSince = Math.max(0, Math.floor(since));
  const [replayRes, scRes] = await Promise.all([
    api.get<{ balls: LiveBall[] }>(`/matches/${matchId}/balls?since=${safeSince}`),
    api.get<MatchScorecard>(`/matches/${matchId}/scorecard`),
  ]);

  const missedBalls = replayRes.data.balls;
  const scorecardMaxSeq = getScorecardMaxSequence(scRes.data);
  const replayMaxSeq = missedBalls.reduce((max, b) => Math.max(max, b.sequence), 0);
  const maxSequence = Math.max(safeSince, scorecardMaxSeq, replayMaxSeq);

  return {
    scorecard: scRes.data,
    missedBalls,
    recoveredSeqs: missedBalls.map((b) => b.sequence),
    maxSequence,
  };
}
