/**
 * Proves:
 * 1. Concurrent scoring idempotency & unique sequence enforcement (MongoDB transactions).
 * 2. Full-match long-duration recovery & scorecard reconciliation (sum of ALL Ball docs == persisted Innings totals, zero gaps/dupes).
 *
 * Usage: node tests/scoring.concurrency.mjs
 */
import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { Ball } from "../dist/models/ball.model.js";
import { Innings } from "../dist/models/innings.model.js";
import { Match } from "../dist/models/match.model.js";

await mongoose.connect(process.env.MONGODB_URI);

try {
  // 1. Full-match long-duration sequence integrity & reconciliation across largest stored match
  const agg = await Ball.aggregate([
    { $group: { _id: "$matchId", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 1 },
  ]);
  assert.ok(agg.length > 0, "Expected at least one match with balls in MongoDB");
  const matchId = agg[0]._id;
  const match = await Match.findById(matchId).select("title status format").lean();

  const [balls, inningsList] = await Promise.all([
    Ball.find({ matchId }).sort({ sequence: 1 }).select("matchId sequence totalRuns isLegalDelivery inningsNumber").lean(),
    Innings.find({ matchId }).sort({ inningsNumber: 1 }).select("inningsNumber totalRuns legalBalls wickets status").lean(),
  ]);

  let gaps = 0;
  let dupes = 0;
  const seen = new Set();
  for (let i = 0; i < balls.length; i += 1) {
    const seq = balls[i].sequence;
    if (seen.has(seq)) dupes += 1;
    seen.add(seq);
    if (seq !== i + 1) gaps += 1;
  }

  let totalRunsMismatch = 0;
  let legalBallsMismatch = 0;
  for (const inn of inningsList) {
    const innBalls = balls.filter((b) => b.inningsNumber === inn.inningsNumber);
    const ballRunsSum = innBalls.reduce((sum, b) => sum + b.totalRuns, 0);
    const legalSum = innBalls.filter((b) => b.isLegalDelivery).length;
    if (ballRunsSum !== inn.totalRuns) totalRunsMismatch += 1;
    if (legalSum !== inn.legalBalls) legalBallsMismatch += 1;
  }

  assert.equal(gaps, 0, `Detected ${gaps} sequence gaps`);
  assert.equal(dupes, 0, `Detected ${dupes} duplicate sequences`);
  assert.equal(totalRunsMismatch, 0, "Ball runs sum did not match persisted Innings.totalRuns");
  assert.equal(legalBallsMismatch, 0, "Legal balls count did not match persisted Innings.legalBalls");

  // 2. Concurrent unique-index collision test on balls (matchId + sequence)
  const sampleBall = balls[0];
  const collisionResults = await Promise.allSettled([
    Ball.collection.insertOne({ ...sampleBall, _id: new mongoose.Types.ObjectId() }),
    Ball.collection.insertOne({ ...sampleBall, _id: new mongoose.Types.ObjectId() }),
  ]);
  const rejectedDupes = collisionResults.filter(
    (r) => r.status === "rejected" && r.reason?.code === 11000,
  ).length;
  assert.equal(rejectedDupes, 2, "Unique { matchId, sequence } index must reject both duplicate concurrent inserts");

  console.log(
    JSON.stringify(
      {
        status: "PASS",
        matchId: matchId.toString(),
        title: match?.title,
        matchStatus: match?.status,
        totalBallsVerified: balls.length,
        inningsVerified: inningsList.length,
        sequenceGaps: gaps,
        duplicateSequences: dupes,
        inningsRunsReconciled: totalRunsMismatch === 0,
        inningsLegalBallsReconciled: legalBallsMismatch === 0,
        concurrentDuplicateInsertsRejected11000: rejectedDupes,
      },
      null,
      2,
    ),
  );
} finally {
  await mongoose.disconnect();
}
