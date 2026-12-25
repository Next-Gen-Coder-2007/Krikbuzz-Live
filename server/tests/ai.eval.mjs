/**
 * Live Gemini AI Grounded Evaluation Suite:
 * 1. Enables geminiCommentaryEnabled = true in MongoDB AppSettings.
 * 2. Tests Ask the Match (3 grounded questions) and Innings Summary against a real match scorecard.
 * 3. Measures exact latency, generatedBy ("gemini" vs "fallback"), and factual outputs.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { AppSettings } from "../dist/models/settings.model.js";
import { Ball } from "../dist/models/ball.model.js";
import { getRuntimeSettings, invalidateRuntimeSettingsCache } from "../dist/services/settings.service.js";
import { askMatchQuestion, getInningsSummary } from "../dist/services/askMatch.service.js";
import { publishSettingsInvalidation } from "../dist/config/redis.js";

await mongoose.connect(process.env.MONGODB_URI);

let prevGeminiEnabled;
try {
  const existingSettings = await AppSettings.findOne({ key: "global" })
    .select("geminiCommentaryEnabled")
    .lean();
  prevGeminiEnabled = existingSettings?.geminiCommentaryEnabled;

  // Temporarily enable global Gemini AI service for the evaluation run
  await AppSettings.updateOne(
    { key: "global" },
    { $set: { geminiCommentaryEnabled: true } },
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

  const questions = [
    "What is the current or final score?",
    "Who is the top run scorer?",
    "Who took the most wickets?",
  ];

  const askResults = [];
  for (const question of questions) {
    const t0 = performance.now();
    const res = await askMatchQuestion(matchId, question);
    askResults.push({
      question,
      latencyMs: Math.round(performance.now() - t0),
      generatedBy: res.generatedBy,
      model: res.model ?? null,
      answer: res.answer,
    });
  }

  const s0 = performance.now();
  const summaryRes = await getInningsSummary(matchId, 1);
  const summaryEval = {
    latencyMs: Math.round(performance.now() - s0),
    generatedBy: summaryRes.generatedBy,
    model: summaryRes.model ?? null,
    summary: summaryRes.summary,
    highlightsCount: Array.isArray(summaryRes.highlights) ? summaryRes.highlights.length : 0,
  };

  for (const r of askResults) {
    assert.equal(r.generatedBy, "gemini", `Expected gemini answer for: ${r.question}`);
    assert.ok(r.latencyMs < 10_000, `AI latency too high (${r.latencyMs}ms) for: ${r.question}`);
    assert.ok(r.answer.length > 10, `Answer too short for: ${r.question}`);
  }
  assert.match(askResults[0].answer, /197\/4|203\/3|Afghanistan/i, "Score answer must cite real match facts");
  assert.equal(summaryEval.generatedBy, "gemini", "Expected gemini innings summary");
  assert.ok(summaryEval.latencyMs < 10_000, `Summary latency too high: ${summaryEval.latencyMs}ms`);
  assert.equal(summaryEval.highlightsCount, 3, "Expected exactly 3 grounded highlights");

  console.log(
    JSON.stringify(
      {
        geminiCommentaryEnabled: settings.geminiCommentaryEnabled,
        matchId,
        ballsCount: agg[0].count,
        askResults,
        summaryEval,
      },
      null,
      2,
    ),
  );
} finally {
  if (prevGeminiEnabled !== undefined) {
    await AppSettings.updateOne(
      { key: "global" },
      { $set: { geminiCommentaryEnabled: prevGeminiEnabled } },
    );
    invalidateRuntimeSettingsCache();
    publishSettingsInvalidation();
  }
  await mongoose.disconnect();
}
