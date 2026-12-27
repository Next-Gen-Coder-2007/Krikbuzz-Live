import mongoose from "mongoose";
import { Ball } from "../models/ball.model.js";
import { Innings } from "../models/innings.model.js";
import { Match } from "../models/match.model.js";
import { OverLock } from "../models/overLock.model.js";
import { User } from "../models/user.model.js";
import {
  PREDICTION_BUCKETS,
  Prediction,
  type PredictionBucket,
} from "../models/prediction.model.js";
import { broadcastPredictionsUpdated } from "../websocket/matchSocket.js";
import { ScoringRuleError } from "./scoring.engine.js";

const BUCKET_INDEX: Record<PredictionBucket, number> = {
  "0-5": 0,
  "6-10": 1,
  "11+": 2,
};

export function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function calculatePredictionPoints(
  predicted: PredictionBucket,
  actual: PredictionBucket,
): number {
  const diff = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actual]);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export async function submitPrediction(
  userId: string,
  matchId: string,
  input: {
    inningsNumber: number;
    over: number;
    bucket: PredictionBucket;
  },
) {
  if (!mongoose.Types.ObjectId.isValid(matchId)) {
    throw new ScoringRuleError("Invalid match ID.", 400);
  }
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new ScoringRuleError("Invalid user ID.", 401);
  }

  const matchObjectId = new mongoose.Types.ObjectId(matchId);
  const userObjectId = new mongoose.Types.ObjectId(userId);

  const session = await mongoose.startSession();
  try {
    let payload: {
      prediction: {
        id: string;
        matchId: string;
        inningsNumber: number;
        over: number;
        bucket: string;
        actualRuns: number | null;
        actualBucket: string | null;
        points: number;
        status: string;
        createdAt: string;
      };
    } | null = null;

    await session.withTransaction(async () => {
      // Sequential reads inside a single transaction close the over-start TOCTOU race
      const match = await Match.findById(matchObjectId)
        .select("status format")
        .session(session)
        .lean();
      if (!match) {
        throw new ScoringRuleError("Match not found.", 404);
      }
      if (match.status === "completed") {
        throw new ScoringRuleError("Predictions are closed for completed matches.", 409);
      }
      if (match.status !== "live") {
        throw new ScoringRuleError("Predictions are only open while a match is live.", 409);
      }

      const innings = await Innings.findOne({
        matchId: matchObjectId,
        inningsNumber: input.inningsNumber,
      })
        .select("status legalBalls maxOvers")
        .session(session)
        .lean();

      if (!innings) {
        throw new ScoringRuleError(`Innings ${input.inningsNumber} has not started yet.`, 400);
      }
      if (innings.status !== "in_progress") {
        throw new ScoringRuleError(`Innings ${input.inningsNumber} is already completed.`, 409);
      }
      if (innings.maxOvers !== null && input.over >= innings.maxOvers) {
        throw new ScoringRuleError(
          `Over ${input.over + 1} exceeds the maximum ${innings.maxOvers} overs.`,
          400,
        );
      }

      const currentOver = Math.floor(innings.legalBalls / 6);
      const currentOverHasBall = Boolean(
        await Ball.exists({
          matchId: matchObjectId,
          inningsNumber: input.inningsNumber,
          over: currentOver,
        }).session(session),
      );
      const nextPredictableOver = currentOverHasBall ? currentOver + 1 : currentOver;
      if (input.over > nextPredictableOver) {
        throw new ScoringRuleError(
          `Predictions are only open for the immediate next over (Over ${nextPredictableOver + 1}).`,
          409,
        );
      }

      // Acquire a write lock on the shared OverLock document for (matchId, inningsNumber, over).
      // Because `recordDelivery()` also writes to this exact document, MongoDB serializes both
      // transactions via WriteConflict rather than letting a prediction race past the first ball.
      let overLockDoc;
      try {
        overLockDoc = await OverLock.findOneAndUpdate(
          {
            matchId: matchObjectId,
            inningsNumber: input.inningsNumber,
            over: input.over,
            locked: false,
          },
          {
            $inc: { version: 1 },
            $setOnInsert: {
              matchId: matchObjectId,
              inningsNumber: input.inningsNumber,
              over: input.over,
              locked: false,
            },
          },
          { upsert: true, session, returnDocument: "after" },
        );
      } catch (lockErr: unknown) {
        if ((lockErr as { code?: number })?.code === 11000) {
          throw new ScoringRuleError(
            `Predictions for Over ${input.over + 1} are locked because the over has already started.`,
            409,
          );
        }
        throw lockErr;
      }

      if (!overLockDoc || overLockDoc.locked) {
        throw new ScoringRuleError(
          `Predictions for Over ${input.over + 1} are locked because the over has already started.`,
          409,
        );
      }

      // Double-check legacy balls recorded before OverLock existed
      const overStarted = await Ball.exists({
        matchId: matchObjectId,
        inningsNumber: input.inningsNumber,
        over: input.over,
      }).session(session);
      if (overStarted) {
        throw new ScoringRuleError(
          `Predictions for Over ${input.over + 1} are locked because the over has already started.`,
          409,
        );
      }

      const [created] = await Prediction.create(
        [
          {
            userId: userObjectId,
            matchId: matchObjectId,
            inningsNumber: input.inningsNumber,
            over: input.over,
            bucket: input.bucket,
            status: "open",
            points: 0,
          },
        ],
        { session },
      );

      payload = {
        prediction: {
          id: created!._id.toString(),
          matchId: created!.matchId.toString(),
          inningsNumber: created!.inningsNumber,
          over: created!.over,
          bucket: created!.bucket,
          actualRuns: created!.actualRuns ?? null,
          actualBucket: created!.actualBucket ?? null,
          points: created!.points,
          status: created!.status,
          createdAt: created!.createdAt.toISOString(),
        },
      };
    });

    return payload!;
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 11000) {
      throw new ScoringRuleError(
        `You already submitted a prediction for Over ${input.over + 1}.`,
        409,
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

/**
 * Atomically locks all open predictions for an over as soon as the over starts.
 */
export async function lockPredictionsForOver(
  matchId: string,
  inningsNumber: number,
  over: number,
): Promise<number> {
  if (!mongoose.Types.ObjectId.isValid(matchId)) return 0;
  const result = await Prediction.updateMany(
    {
      matchId: new mongoose.Types.ObjectId(matchId),
      inningsNumber,
      over,
      status: "open",
    },
    { $set: { status: "locked" } },
  );
  if (result.modifiedCount > 0) {
    broadcastPredictionsUpdated(matchId, {
      inningsNumber,
      over,
      action: "locked",
      lockedCount: result.modifiedCount,
    });
  }
  return result.modifiedCount;
}

/**
 * Scores all predictions for a completed over using ALL stored Ball records
 * (including wides, no-balls, byes, leg-byes, and penalties).
 */
export async function scorePredictionsForOver(
  matchId: string,
  inningsNumber: number,
  over: number,
): Promise<{ scoredCount: number; actualRuns: number; actualBucket: PredictionBucket } | null> {
  if (!mongoose.Types.ObjectId.isValid(matchId)) return null;
  const matchObjectId = new mongoose.Types.ObjectId(matchId);

  const pending = await Prediction.find({
    matchId: matchObjectId,
    inningsNumber,
    over,
    status: { $in: ["open", "locked"] },
  })
    .select("_id bucket")
    .lean();

  if (pending.length === 0) return null;

  // Sum totalRuns across EVERY ball document in this over (never assume only 6 deliveries!)
  const [agg] = await Ball.aggregate<{ totalRuns: number }>([
    {
      $match: {
        matchId: matchObjectId,
        inningsNumber,
        over,
      },
    },
    {
      $group: {
        _id: null,
        totalRuns: { $sum: "$totalRuns" },
      },
    },
  ]);

  const actualRuns = agg?.totalRuns ?? 0;
  const actualBucket = getBucketForRuns(actualRuns);

  const ops = pending.map((pred) => {
    const pts = calculatePredictionPoints(pred.bucket as PredictionBucket, actualBucket);
    return {
      updateOne: {
        filter: { _id: pred._id, status: { $in: ["open", "locked"] as const } },
        update: {
          $set: {
            actualRuns,
            actualBucket,
            points: pts,
            status: "scored" as const,
          },
        },
      },
    };
  });

  const bulkResult = await Prediction.bulkWrite(ops);
  const scoredCount = bulkResult.modifiedCount;

  if (scoredCount > 0) {
    broadcastPredictionsUpdated(matchId, {
      inningsNumber,
      over,
      action: "scored",
      scoredCount,
      actualRuns,
      actualBucket,
    });
  }

  return { scoredCount, actualRuns, actualBucket };
}

/**
 * Safely hooks into ball-commit events without ever failing the official scoring path.
 */
export async function handleBallCommittedForPredictions(
  matchId: string,
  ball: Record<string, unknown>,
): Promise<void> {
  try {
    const inningsNumber = Number(ball.inningsNumber ?? 0);
    const over = Number(ball.over ?? -1);
    if (!Number.isInteger(inningsNumber) || inningsNumber < 1 || !Number.isInteger(over) || over < 0) {
      return;
    }

    // Lock open predictions atomically on any delivery in the over
    await lockPredictionsForOver(matchId, inningsNumber, over);

    // Score predictions when an over completes OR when the innings ends on a partial over
    if (Boolean(ball.overCompleted) || Boolean(ball.inningsCompleted)) {
      await scorePredictionsForOver(matchId, inningsNumber, over);
    }
  } catch (err) {
    console.error(
      "Prediction lifecycle hook error:",
      err instanceof Error ? err.message : err,
    );
  }
}

export async function getMatchPredictionsState(
  userId: string,
  matchId: string,
  inningsNumberParam?: number,
) {
  if (!mongoose.Types.ObjectId.isValid(matchId)) {
    throw new ScoringRuleError("Invalid match ID.", 400);
  }
  const matchObjectId = new mongoose.Types.ObjectId(matchId);
  const userObjectId = new mongoose.Types.ObjectId(userId);

  // Run independent reads in parallel to avoid stacked Atlas round-trip latency
  const [match, inningsList, userPredictions] = await Promise.all([
    Match.findById(matchObjectId).select("status").lean(),
    Innings.find({ matchId: matchObjectId })
      .sort({ inningsNumber: 1 })
      .select("inningsNumber status legalBalls maxOvers")
      .lean(),
    Prediction.find({
      userId: userObjectId,
      matchId: matchObjectId,
    })
      .sort({ inningsNumber: -1, over: -1 })
      .limit(50)
      .lean(),
  ]);

  if (!match) {
    throw new ScoringRuleError("Match not found.", 404);
  }

  const targetInnings =
    (inningsNumberParam !== undefined
      ? inningsList.find((i) => i.inningsNumber === inningsNumberParam)
      : undefined) ??
    inningsList.find((i) => i.status === "in_progress") ??
    inningsList[inningsList.length - 1] ??
    null;

  let nextPredictableOver: number | null = null;
  let currentOverStarted = false;

  if (match.status === "live" && targetInnings && targetInnings.status === "in_progress") {
    const currentOver = Math.floor(targetInnings.legalBalls / 6);
    currentOverStarted = Boolean(
      await Ball.exists({
        matchId: matchObjectId,
        inningsNumber: targetInnings.inningsNumber,
        over: currentOver,
      }),
    );
    const candidateOver = currentOverStarted ? currentOver + 1 : currentOver;
    if (targetInnings.maxOvers === null || candidateOver < targetInnings.maxOvers) {
      nextPredictableOver = candidateOver;
    }
  }

  const totalUserPoints = userPredictions
    .filter((p) => p.status === "scored")
    .reduce((sum, p) => sum + p.points, 0);

  return {
    matchId,
    matchStatus: match.status,
    inningsNumber: targetInnings?.inningsNumber ?? null,
    inningsStatus:
      match.status === "completed" ? "completed" : (targetInnings?.status ?? null),
    nextPredictableOver,
    currentOverStarted,
    buckets: PREDICTION_BUCKETS,
    totalUserPoints,
    predictions: userPredictions.map((p) => ({
      id: p._id.toString(),
      matchId: p.matchId.toString(),
      inningsNumber: p.inningsNumber,
      over: p.over,
      bucket: p.bucket,
      actualRuns: p.actualRuns,
      actualBucket: p.actualBucket,
      points: p.points,
      status: p.status,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export async function getLeaderboard(matchId?: string, limit = 15) {
  const matchFilter: Record<string, unknown> = { status: "scored" };
  if (matchId) {
    if (!mongoose.Types.ObjectId.isValid(matchId)) {
      throw new ScoringRuleError("Invalid match ID.", 400);
    }
    matchFilter.matchId = new mongoose.Types.ObjectId(matchId);
  }

  const safeLimit = Math.min(50, Math.max(1, limit));

  const rows = await Prediction.aggregate<{
    _id: mongoose.Types.ObjectId;
    totalPoints: number;
    scoredCount: number;
    exactHits: number;
    adjacentHits: number;
  }>([
    { $match: matchFilter },
    {
      $group: {
        _id: "$userId",
        totalPoints: { $sum: "$points" },
        scoredCount: { $sum: 1 },
        exactHits: {
          $sum: { $cond: [{ $eq: ["$points", 10] }, 1, 0] },
        },
        adjacentHits: {
          $sum: { $cond: [{ $eq: ["$points", 3] }, 1, 0] },
        },
      },
    },
    { $sort: { totalPoints: -1, exactHits: -1, scoredCount: 1 } },
    { $limit: safeLimit },
  ]);

  if (rows.length === 0) {
    return { leaderboard: [] };
  }

  // Single indexed batch lookup for user names (faster than $lookup/$unwind on Atlas)
  const users = await User.find({
    _id: { $in: rows.map((r) => r._id) },
  })
    .select("name")
    .lean();
  const nameMap = new Map(users.map((u) => [u._id.toString(), u.name]));

  return {
    leaderboard: rows.map((row, idx) => ({
      rank: idx + 1,
      userId: row._id.toString(),
      name: nameMap.get(row._id.toString()) ?? "Fan",
      totalPoints: row.totalPoints,
      scoredCount: row.scoredCount,
      exactHits: row.exactHits,
      adjacentHits: row.adjacentHits,
    })),
  };
}
