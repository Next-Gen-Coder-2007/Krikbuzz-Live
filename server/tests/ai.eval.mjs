/**
 * Live Gemini AI Grounded Evaluation Suite:
 * 1. Derives expected facts directly from the real stored scorecard (no hardcoded match stats).
 * 2. Tests Ask the Match (score, top scorer, top bowler, unsupported refusal).
 * 3. Tests Innings Summary (exactly 3 non-empty highlights, each <= 110 chars).
 * 4. Restores original AppSettings values in `finally`.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { AppSettings } from "../dist/models/settings.model.js";
import { Ball } from "../dist/models/ball.model.js";
import {
  getRuntimeSettings,
  invalidateRuntimeSettingsCache,
} from "../dist/services/settings.service.js";
import {
  askMatchQuestion,
  getInningsSummary,
  UNKNOWN_MATCH_DATA_ANSWER,
} from "../dist/services/askMatch.service.js";
import { buildScorecard } from "../dist/services/scoring.service.js";
import { publishSettingsInvalidation } from "../dist/config/redis.js";

await mongoose.connect(process.env.MONGODB_URI);

let prevSettings;
try {
  prevSettings = await AppSettings.findOne({ key: "global" })
    .select("geminiCommentaryEnabled geminiAskEnabled geminiSummaryEnabled")
    .lean();

  await AppSettings.updateOne(
    { key: "global" },
    {
      $set: {
        geminiCommentaryEnabled: true,
        geminiAskEnabled: true,
        geminiSummaryEnabled: true,
      },
    },
    { upsert: true },
  );
  invalidateRuntimeSettingsCache();
  publishSettingsInvalidation();
  const settings = await getRuntimeSettings();

  // Pick richest match with innings 1 data
  const agg = await Ball.aggregate([
    { $group: { _id: "$matchId", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 1 },
  ]);
  const matchId = agg[0]._id.toString();

  // Derive expected facts dynamically from the authoritative stored scorecard
  const scorecard = await buildScorecard(matchId);
  assert.ok(scorecard.innings.length > 0, "Selected match must have at least 1 innings");
  const currentInn =
    scorecard.innings.find((i) => i.status === "in_progress") ??
    scorecard.innings[scorecard.innings.length - 1];

  const allBatters = scorecard.innings.flatMap((inn) => inn.batting);
  const topBatter = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const allBowlers = scorecard.innings.flatMap((inn) => inn.bowling);
  const topBowler = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];

  assert.ok(topBatter, "Scorecard must have a top batter");
  assert.ok(topBowler, "Scorecard must have a top bowler");

  const askCases = [
    {
      question: "What is the current or final score?",
      verify: (answer) => {
        const expectedScore = `${currentInn.totalRuns}/${currentInn.wickets}`;
        assert.ok(
          answer.includes(expectedScore) || answer.includes(String(currentInn.totalRuns)),
          `Score answer must contain real score ${expectedScore} (got: ${answer})`,
        );
      },
    },
    {
      question: "Who is the top run scorer?",
      verify: (answer) => {
        assert.notEqual(answer.trim(), UNKNOWN_MATCH_DATA_ANSWER, "Must not abstain when top scorer exists");
        const lastName = topBatter.name.trim().split(/\s+/).pop();
        assert.ok(
          answer.toLowerCase().includes(lastName.toLowerCase()),
          `Top scorer answer must name ${topBatter.name} (got: ${answer})`,
        );
        assert.ok(
          answer.includes(String(topBatter.runs)),
          `Top scorer answer must cite ${topBatter.runs} runs (got: ${answer})`,
        );
      },
    },
    {
      question: "Who took the most wickets?",
      verify: (answer) => {
        assert.notEqual(answer.trim(), UNKNOWN_MATCH_DATA_ANSWER, "Must not abstain when top bowler exists");
        const lastName = topBowler.name.trim().split(/\s+/).pop();
        assert.ok(
          answer.toLowerCase().includes(lastName.toLowerCase()),
          `Top bowler answer must name ${topBowler.name} (got: ${answer})`,
        );
        assert.ok(
          answer.includes(String(topBowler.wickets)),
          `Top bowler answer must cite ${topBowler.wickets} wickets (got: ${answer})`,
        );
      },
    },
    {
      question: "What is the stadium ticket price in rupees?",
      verify: (answer) => {
        assert.match(
          answer,
          /cannot determine|only answer verified stats|available match data/i,
          `Unsupported question must be refused (got: ${answer})`,
        );
      },
    },
  ];

  const askResults = [];
  for (const tc of askCases) {
    const t0 = performance.now();
    const res = await askMatchQuestion(matchId, tc.question);
    const latencyMs = Math.round(performance.now() - t0);
    tc.verify(res.answer);
    assert.ok(latencyMs < 10_000, `AI latency too high (${latencyMs}ms) for: ${tc.question}`);
    askResults.push({
      question: tc.question,
      latencyMs,
      generatedBy: res.generatedBy,
      answer: res.answer,
    });
  }

  const s0 = performance.now();
  const summaryRes = await getInningsSummary(matchId, 1);
  const summaryLatencyMs = Math.round(performance.now() - s0);
  assert.equal(summaryRes.highlights.length, 3, "Expected exactly 3 grounded highlights");
  for (const h of summaryRes.highlights) {
    assert.ok(typeof h === "string" && h.trim().length > 0, "Highlight must be non-empty");
    if (summaryRes.generatedBy === "gemini") {
      assert.ok(h.length <= 110, `Gemini highlight exceeded 110 chars (${h.length}): ${h}`);
    }
  }

  console.log(
    JSON.stringify(
      {
        status: "PASS",
        geminiAskEnabled: settings.geminiAskEnabled,
        matchId,
        expected: {
          score: `${currentInn.totalRuns}/${currentInn.wickets}`,
          topBatter: `${topBatter.name} (${topBatter.runs})`,
          topBowler: `${topBowler.name} (${topBowler.wickets})`,
        },
        askResults,
        summaryEval: {
          latencyMs: summaryLatencyMs,
          generatedBy: summaryRes.generatedBy,
          highlightsCount: summaryRes.highlights.length,
          maxHighlightChars: Math.max(...summaryRes.highlights.map((h) => h.length)),
        },
      },
      null,
      2,
    ),
  );
} finally {
  if (prevSettings) {
    await AppSettings.updateOne(
      { key: "global" },
      {
        $set: {
          geminiCommentaryEnabled: prevSettings.geminiCommentaryEnabled,
          geminiAskEnabled: prevSettings.geminiAskEnabled,
          geminiSummaryEnabled: prevSettings.geminiSummaryEnabled,
        },
      },
    );
    invalidateRuntimeSettingsCache();
    publishSettingsInvalidation();
  }
  await mongoose.disconnect();
}
