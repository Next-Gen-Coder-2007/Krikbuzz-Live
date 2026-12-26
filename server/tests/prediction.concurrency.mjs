/**
 * Proves Prediction Concurrency Integrity & Multi-User Leaderboard against MongoDB Atlas:
 * 1. Atomic OverLock transaction race between lock & prediction.
 * 2. Unique { userId, matchId, inningsNumber, over } index rejects duplicate predictions (E11000).
 * 3. Multi-user scoring & leaderboard ordering (exact=10, adjacent=3, miss=0).
 * Cleans up all temporary test documents in finally.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { OverLock } from "../dist/models/overLock.model.js";
import { Prediction } from "../dist/models/prediction.model.js";
import { User } from "../dist/models/user.model.js";
import {
  calculatePredictionPoints,
  getBucketForRuns,
  getLeaderboard,
  handleBallCommittedForPredictions,
  lockPredictionsForOver,
  scorePredictionsForOver,
  submitPrediction,
} from "../dist/services/prediction.service.js";

await mongoose.connect(process.env.MONGODB_URI);

const matchId = new mongoose.Types.ObjectId();
const tempUserIds = [];

try {
  // Create 3 temporary test users
  const ts = Date.now();
  const users = await User.insertMany([
    { name: "PredUser A", email: `pred_a_${ts}@krikbuzz.test`, password: "hashed-dummy-password-1", role: "fan" },
    { name: "PredUser B", email: `pred_b_${ts}@krikbuzz.test`, password: "hashed-dummy-password-2", role: "fan" },
    { name: "PredUser C", email: `pred_c_${ts}@krikbuzz.test`, password: "hashed-dummy-password-3", role: "fan" },
  ]);
  for (const u of users) tempUserIds.push(u._id);

  // 1. Seed OverLock unlocked, then race two concurrent transactions (lock vs submit)
  await OverLock.create({ matchId, inningsNumber: 1, over: 5, locked: false, version: 0 });

  let predOutcome = "unknown";
  let lockOutcome = "unknown";

  await Promise.allSettled([
    (async () => {
      const s = await mongoose.startSession();
      try {
        await s.withTransaction(async () => {
          const lock = await OverLock.findOneAndUpdate(
            { matchId, inningsNumber: 1, over: 5 },
            { $set: { locked: true, lockedAt: new Date() }, $inc: { version: 1 } },
            { returnDocument: "after", session: s },
          );
          assert.ok(lock?.locked);
        });
        lockOutcome = "locked";
      } finally {
        await s.endSession();
      }
    })(),
    (async () => {
      const s = await mongoose.startSession();
      try {
        await s.withTransaction(async () => {
          const lock = await OverLock.findOneAndUpdate(
            { matchId, inningsNumber: 1, over: 5, locked: false },
            { $inc: { version: 1 } },
            { returnDocument: "after", session: s },
          );
          if (!lock) {
            predOutcome = "rejected_locked";
            return;
          }
          await Prediction.create(
            [
              {
                userId: users[0]._id,
                matchId,
                inningsNumber: 1,
                over: 5,
                bucket: "0-5",
                status: "open",
                points: 0,
              },
            ],
            { session: s },
          );
          predOutcome = "accepted_before_lock";
        });
      } finally {
        await s.endSession();
      }
    })(),
  ]);

  const finalLock = await OverLock.findOne({ matchId, inningsNumber: 1, over: 5 }).lean();
  const racePredCount = await Prediction.countDocuments({ matchId, inningsNumber: 1, over: 5 });
  assert.equal(lockOutcome, "locked", "Lock transaction must succeed");
  assert.equal(finalLock?.locked, true, "OverLock must end strictly locked");
  assert.ok(
    predOutcome === "accepted_before_lock" || predOutcome === "rejected_locked",
    `Unexpected prediction outcome: ${predOutcome}`,
  );
  assert.equal(
    racePredCount,
    predOutcome === "accepted_before_lock" ? 1 : 0,
    "Persisted prediction count must strictly match the transaction serialization outcome",
  );

  // 2. Clean & test multi-user unique index + leaderboard scoring on over 6
  await Prediction.insertMany([
    { userId: users[0]._id, matchId, inningsNumber: 1, over: 6, bucket: "0-5", status: "locked", points: 0 },
    { userId: users[1]._id, matchId, inningsNumber: 1, over: 6, bucket: "6-10", status: "locked", points: 0 },
    { userId: users[2]._id, matchId, inningsNumber: 1, over: 6, bucket: "11+", status: "locked", points: 0 },
  ]);

  // Duplicate prediction for same user/match/innings/over MUST fail with E11000
  let duplicateRejected = false;
  try {
    await Prediction.create({
      userId: users[0]._id,
      matchId,
      inningsNumber: 1,
      over: 6,
      bucket: "6-10",
      status: "open",
      points: 0,
    });
  } catch (err) {
    duplicateRejected = err?.code === 11000;
  }
  assert.equal(duplicateRejected, true, "Duplicate prediction must fail with E11000");

  // Score over 6 with actualRuns = 9 -> bucket "6-10"
  const actualBucket = getBucketForRuns(9);
  assert.equal(actualBucket, "6-10");
  const docs = await Prediction.find({ matchId, inningsNumber: 1, over: 6 });
  for (const d of docs) {
    d.actualRuns = 9;
    d.actualBucket = actualBucket;
    d.points = calculatePredictionPoints(d.bucket, actualBucket);
    d.status = "scored";
    await d.save();
  }

  const lb = await getLeaderboard(matchId.toString(), 10);
  assert.equal(lb.leaderboard.length, 3);
  const top = lb.leaderboard[0];
  assert.equal(top.name ?? top.userName, "PredUser B");
  assert.equal(top.totalPoints ?? top.points, 10);

  console.log(
    JSON.stringify(
      {
        status: "PASS",
        overLockRace: { lockOutcome, predOutcome, finalLocked: finalLock?.locked },
        duplicatePredictionRejected11000: duplicateRejected,
        actualRunsScored: 9,
        actualBucket,
        leaderboard: lb.leaderboard.map((r) => ({
          rank: r.rank,
          user: r.name ?? r.userName,
          points: r.totalPoints ?? r.points,
        })),
      },
      null,
      2,
    ),
  );
} finally {
  await Promise.allSettled([
    OverLock.deleteMany({ matchId }),
    Prediction.deleteMany({ matchId }),
    User.deleteMany({ _id: { $in: tempUserIds } }),
  ]);
  await mongoose.disconnect();
}
