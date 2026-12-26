import mongoose from "mongoose";
import { Ball } from "../models/ball.model.js";
import { Commentary, type CommentaryDocument } from "../models/commentary.model.js";
import { Innings } from "../models/innings.model.js";
import { Match } from "../models/match.model.js";
import {
  broadcastCommentaryGenerated,
  getMatchCycleId,
} from "../websocket/matchSocket.js";
import { clearMatchCommentaryQueue, enqueueCommentaryJob } from "./commentary.queue.js";
import { scheduleCommentaryAudio } from "./commentaryAudio.queue.js";
import {
  enqueueBullMQCommentary,
  enqueueBullMQMatchSummary,
  isBullMQEnabled,
  type CommentaryJobData,
} from "../queues/bullmq.js";
import type {
  CommentaryEventContext,
  CommentaryType,
  FormattedCommentary,
} from "./commentary.types.js";
import {
  generateCommentaryWithGemini,
  isGeminiConfigured,
} from "./gemini.service.js";
import { getLeaderboard } from "./prediction.service.js";
import { buildScorecard } from "./scoring.service.js";

function formatCommentary(doc: CommentaryDocument | (Record<string, unknown> & { _id: mongoose.Types.ObjectId })): FormattedCommentary {
  const createdAt =
    doc.createdAt instanceof Date
      ? doc.createdAt.toISOString()
      : typeof doc.createdAt === "string"
        ? doc.createdAt
        : new Date().toISOString();

  return {
    id: doc._id.toString(),
    matchId: String(doc.matchId),
    innings: Number(doc.inningsNumber),
    over: Number(doc.over),
    ball: Number(doc.ball),
    eventSequence: Number(doc.eventSequence),
    type: doc.type as CommentaryType,
    commentary: String(doc.commentary),
    generatedBy: (doc.generatedBy as "gemini" | "fallback") ?? "fallback",
    status: (doc.status as "pending" | "published" | "failed") ?? "published",
    model: typeof doc.model === "string" ? doc.model : null,
    createdAt,
  };
}

/**
 * Generates and persists a Match Overview + Winner + Prediction Leaderboard wrap-up
 * commentary document for a completed match (idempotent — returns existing if present).
 */
export async function generateMatchResultWrapUp(
  matchId: string,
  resultOverride?: { summary?: string; endReason?: string | null } & Record<string, unknown>,
): Promise<FormattedCommentary | null> {
  if (!mongoose.Types.ObjectId.isValid(matchId)) return null;
  const matchObjectId = new mongoose.Types.ObjectId(matchId);

  const existing = await Commentary.findOne({
    matchId: matchObjectId,
    type: "MATCH_RESULT",
  })
    .sort({ eventSequence: -1 })
    .lean();
  if (existing) {
    return formatCommentary(
      existing as unknown as Record<string, unknown> & { _id: mongoose.Types.ObjectId },
    );
  }

  const [match, inningsList, lb, lastBall, scorecard] = await Promise.all([
    Match.findById(matchObjectId)
      .select("title teams format venue status result")
      .populate("teams", "name shortName")
      .lean(),
    Innings.find({ matchId: matchObjectId })
      .sort({ inningsNumber: 1 })
      .populate("battingTeam", "name shortName")
      .lean(),
    getLeaderboard(matchId, 3).catch(() => ({ leaderboard: [] })),
    Ball.findOne({ matchId: matchObjectId })
      .sort({ sequence: -1 })
      .select("sequence over ballInOver")
      .lean(),
    buildScorecard(matchId).catch(() => null),
  ]);

  if (!match) return null;

  const resultObj =
    resultOverride ??
    ((match as unknown as { result?: { summary?: string } }).result ?? {});
  const summaryLine =
    typeof resultObj.summary === "string" && resultObj.summary.trim()
      ? resultObj.summary.trim()
      : "The match has concluded";

  const venuePart = match.venue ? ` at ${match.venue}` : "";
  const formatPart = match.format ? `${match.format} ` : "";
  const teamNames = Array.isArray(match.teams)
    ? match.teams.map((t) => resolveName(t, "Team")).join(" and ")
    : match.title;

  const scoreLines = inningsList.map((inn) => {
    const teamName = resolveName(inn.battingTeam, `Team ${inn.inningsNumber}`);
    const oversStr = `${Math.floor(inn.legalBalls / 6)}.${inn.legalBalls % 6}`;
    const rr = inn.legalBalls > 0 ? ((inn.totalRuns / inn.legalBalls) * 6).toFixed(2) : "0.00";
    return `${teamName} posted ${inn.totalRuns} for ${inn.wickets} in ${oversStr} overs, at a run rate of ${rr}`;
  });

  // Extract top batter & top bowler across the match from real scorecard data
  const allBatters = (scorecard?.innings ?? []).flatMap((inn) => inn.batting ?? []);
  const allBowlers = (scorecard?.innings ?? []).flatMap((inn) => inn.bowling ?? []);
  const topBatter = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowler = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];

  let standoutsLine = "";
  if (topBatter && topBatter.runs > 0) {
    standoutsLine += ` With the bat, ${topBatter.name} led the way with ${topBatter.runs} runs off ${topBatter.balls} balls.`;
  }
  if (topBowler && topBowler.wickets > 0) {
    standoutsLine += ` With the ball, ${topBowler.name} stood out, picking up ${topBowler.wickets} wicket${topBowler.wickets === 1 ? "" : "s"} for ${topBowler.runs} runs.`;
  }

  const leaderboardLine =
    lb.leaderboard.length > 0
      ? ` Turning to our prediction leaderboard... congratulations to ${lb.leaderboard
          .slice(0, 3)
          .map((entry, idx) => {
            const place = ["first place", "second place", "third place"][idx] ?? `rank ${entry.rank}`;
            return `${entry.name} in ${place} with ${entry.totalPoints} points`;
          })
          .join(", ")}.`
      : " No scored predictions were recorded for this contest.";

  const text = [
    `Welcome to the post-match wrap-up on Krikbuzz Live.`,
    `What a ${formatPart}contest we just witnessed${venuePart}, between ${teamNames}.`,
    `In the end... ${summaryLine}.`,
    `${scoreLines.join(". In reply, ")}.`,
    standoutsLine.trim(),
    leaderboardLine.trim(),
    `Thank you for joining us on Krikbuzz Live. We'll see you at the next match!`,
  ]
    .filter(Boolean)
    .join(" ");

  const lastInn = inningsList[inningsList.length - 1];
  const wrapUpSeq = (lastBall?.sequence ?? 0) + 1;

  const created = await Commentary.create({
    matchId: matchObjectId,
    inningsNumber: lastInn?.inningsNumber ?? 1,
    over: lastBall?.over ?? 0,
    ball: lastBall?.ballInOver ?? 0,
    eventSequence: wrapUpSeq,
    type: "MATCH_RESULT",
    commentary: text.slice(0, 1500),
    generatedBy: "fallback",
    status: "published",
    cycleId: getMatchCycleId(matchId),
    model: null,
    attempts: 1,
    lastError: null,
  });

  const formatted = formatCommentary(created);
  broadcastCommentaryGenerated(
    matchId,
    formatted as unknown as { eventSequence: number } & Record<string, unknown>,
  );
  return formatted;
}

/**
 * Worker-compatible match wrap-up job runner (reused by both BullMQ worker and fallback).
 */
export async function runMatchResultWrapUpJob(
  matchId: string,
  result: { summary?: string; endReason?: string | null } & Record<string, unknown>,
): Promise<void> {
  const formatted = await generateMatchResultWrapUp(matchId, result);
  if (formatted) {
    scheduleCommentaryAudio(matchId, formatted);
  }
}

/**
 * Generates and broadcasts a rich Match Overview + Winner + Prediction Leaderboard recap
 * as a MATCH_RESULT commentary item, and synthesizes ElevenLabs HD audio asynchronously.
 * Dispatches to BullMQ delayed job when Redis is enabled so final-over predictions finish scoring first.
 */
export function scheduleMatchResultWrapUp(
  matchId: string,
  result: { summary?: string; endReason?: string | null } & Record<string, unknown>,
): void {
  if (!mongoose.Types.ObjectId.isValid(matchId)) return;

  if (isBullMQEnabled()) {
    void enqueueBullMQMatchSummary(
      { matchId, result, enqueuedAt: Date.now() },
      1500,
    ).catch((err) => {
      console.warn(
        `[BullMQ:match-summary] Failed to enqueue wrap-up for ${matchId}; running fallback:`,
        err instanceof Error ? err.message : err,
      );
      const timer = setTimeout(() => {
        void runMatchResultWrapUpJob(matchId, result).catch(() => {});
      }, 1500);
      timer.unref?.();
    });
    return;
  }

  // Fallback when Redis/BullMQ is disabled
  const timer = setTimeout(() => {
    void runMatchResultWrapUpJob(matchId, result).catch((err) => {
      console.warn(
        `[Commentary] Failed to generate match wrap-up for ${matchId}:`,
        err instanceof Error ? err.message : err,
      );
    });
  }, 1500);

  timer.unref?.();
}

export function determineCommentaryType(ball: {
  wicket?: { isWicket?: boolean } | undefined;
  isBoundary?: boolean | undefined;
  overCompleted?: boolean | undefined;
  inningsCompleted?: boolean | undefined;
}): CommentaryType {
  if (ball.wicket?.isWicket) return "WICKET_ANNOUNCEMENT";
  if (ball.isBoundary) return "BOUNDARY_ANNOUNCEMENT";
  if (ball.overCompleted) return "OVER_SUMMARY";
  return "BALL_COMMENTARY";
}

export function buildFallbackCommentary(ctx: CommentaryEventContext): string {
  const prefix = `${ctx.over}.${ctx.ball}`;

  if (ctx.type === "MATCH_RESULT") {
    return `${ctx.battingTeam} finish at ${ctx.score}/${ctx.wickets} (${ctx.overs} ov). Match complete (${ctx.endReason ?? "result recorded"}).`;
  }

  if (ctx.type === "INNINGS_SUMMARY") {
    return `End of innings ${ctx.inningsNumber}: ${ctx.battingTeam} post ${ctx.score}/${ctx.wickets} in ${ctx.overs} overs (RR ${ctx.runRate.toFixed(2)}).`;
  }

  if (ctx.isWicket) {
    const kind = ctx.wicketKind ? ctx.wicketKind.replace(/_/g, " ") : "out";
    const outName = ctx.playerOut || ctx.striker;
    return `WICKET! ${outName} is ${kind} off ${ctx.bowler}! ${ctx.battingTeam} move to ${ctx.score}/${ctx.wickets}.`;
  }

  if (ctx.boundaryType === "six") {
    return `SIX! ${ctx.striker} launches ${ctx.bowler} over the boundary! ${ctx.battingTeam} ${ctx.score}/${ctx.wickets}.`;
  }

  if (ctx.boundaryType === "four") {
    return `FOUR! ${ctx.striker} finds the gap off ${ctx.bowler} for a crisp boundary. ${ctx.battingTeam} ${ctx.score}/${ctx.wickets}.`;
  }

  if (ctx.extraType === "wide") {
    return `Wide ball from ${ctx.bowler} to ${ctx.striker}. Extra run added (${ctx.score}/${ctx.wickets}).`;
  }

  if (ctx.extraType === "no_ball") {
    return `No-ball called against ${ctx.bowler}! ${ctx.totalRunsOnBall} run${ctx.totalRunsOnBall === 1 ? "" : "s"} added to the total.`;
  }

  if (ctx.extraType === "bye" || ctx.extraType === "leg_bye") {
    const label = ctx.extraType === "bye" ? "bye" : "leg-bye";
    return `${ctx.extraRuns} ${label}${ctx.extraRuns === 1 ? "" : "s"} taken as ${ctx.bowler} delivers to ${ctx.striker}.`;
  }

  if (ctx.overCompleted) {
    return `End of over ${ctx.over + 1}: ${ctx.totalRunsOnBall} run${ctx.totalRunsOnBall === 1 ? "" : "s"} off the final ball. ${ctx.battingTeam} are ${ctx.score}/${ctx.wickets} (${ctx.overs} ov, RR ${ctx.runRate.toFixed(2)}).`;
  }

  if (ctx.runsOffBat === 0) {
    return `${prefix}: Dot ball — ${ctx.bowler} keeps it tight to ${ctx.striker}, no run.`;
  }

  return `${prefix}: ${ctx.striker} takes ${ctx.runsOffBat} run${ctx.runsOffBat === 1 ? "" : "s"} off ${ctx.bowler}. Score ${ctx.score}/${ctx.wickets}.`;
}

function resolveName(value: unknown, fallback: string): string {
  if (value && typeof value === "object") {
    const obj = value as { displayName?: string; fullName?: string; shortName?: string; name?: string };
    return obj.displayName || obj.fullName || obj.shortName || obj.name || fallback;
  }
  return fallback;
}

async function processCommentaryJob(
  ctx: CommentaryEventContext,
  forceFallback = false,
): Promise<void> {
  const matchObjectId = new mongoose.Types.ObjectId(ctx.matchId);

  // Guard against stale demo simulator cycles
  const currentCycle = getMatchCycleId(ctx.matchId);
  if (ctx.cycleId && currentCycle && ctx.cycleId !== currentCycle) {
    return;
  }

  const existing = await Commentary.findOne({
    matchId: matchObjectId,
    eventSequence: ctx.eventSequence,
    type: ctx.type,
  }).lean();
  // Skip Gemini enhancement only if already enhanced by Gemini (or if Gemini is disabled/skipped).
  // When Gemini is off and a fallback doc already exists, still broadcast it live if not yet broadcast.
  if (existing && (existing.generatedBy === "gemini" || forceFallback || !isGeminiConfigured())) {
    if (existing.generatedBy === "fallback") {
      const formattedExisting = formatCommentary(
        existing as unknown as Record<string, unknown> & { _id: mongoose.Types.ObjectId },
      );
      broadcastCommentaryGenerated(
        ctx.matchId,
        formattedExisting as unknown as { eventSequence: number } & Record<string, unknown>,
      );
    }
    return;
  }

  let text: string;
  let generatedBy: "gemini" | "fallback" = "fallback";
  let model: string | null = null;
  let lastError: string | null = null;

  if (!forceFallback && isGeminiConfigured()) {
    try {
      const result = await generateCommentaryWithGemini(ctx);
      text = result.commentary;
      generatedBy = "gemini";
      model = result.model;
    } catch (err) {
      lastError = err instanceof Error ? err.message.slice(0, 280) : "Gemini unavailable";
      console.error(`[Commentary] Gemini failed for seq ${ctx.eventSequence}: ${lastError}`);
      if (existing) return;
      text = buildFallbackCommentary(ctx);
      generatedBy = "fallback";
    }
  } else {
    text = buildFallbackCommentary(ctx);
    generatedBy = "fallback";
  }

  // Re-check cycle right before persisting so a reset doesn't get polluted by an in-flight Gemini call
  const latestCycle = getMatchCycleId(ctx.matchId);
  if (ctx.cycleId && latestCycle && ctx.cycleId !== latestCycle) {
    return;
  }

  try {
    const saved = existing
      ? await Commentary.findByIdAndUpdate(
          existing._id,
          {
            $set: {
              commentary: text.slice(0, 600),
              generatedBy,
              model,
              lastError,
              status: "published",
            },
            $inc: { attempts: 1 },
          },
          { returnDocument: "after" },
        )
      : await Commentary.create({
          matchId: matchObjectId,
          inningsNumber: ctx.inningsNumber,
          over: ctx.over,
          ball: ctx.ball,
          eventSequence: ctx.eventSequence,
          type: ctx.type,
          commentary: text.slice(0, 600),
          generatedBy,
          status: "published",
          cycleId: ctx.cycleId,
          model,
          attempts: 1,
          lastError,
        });

    if (!saved) return;
    const formatted = formatCommentary(saved);
    broadcastCommentaryGenerated(ctx.matchId, formatted as unknown as { eventSequence: number } & Record<string, unknown>);
    // Non-blocking async ElevenLabs TTS generation (never delays scoring or 2s simulator)
    scheduleCommentaryAudio(ctx.matchId, formatted);
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 11000) {
      // Idempotent duplicate ignored cleanly
      return;
    }
    console.error("Failed to persist commentary:", err instanceof Error ? err.message : err);
  }
}

/**
 * Worker-compatible ball commentary job runner (reused by both BullMQ worker and fallback).
 */
export async function runBallCommentaryJob(data: CommentaryJobData): Promise<void> {
  const { matchId, eventSequence: sequence, type, cycleId, ball, innings } = data;
  const matchObjectId = new mongoose.Types.ObjectId(matchId);
  const [match, recentBalls] = await Promise.all([
    Match.findById(matchObjectId)
      .select("format venue teams")
      .populate("teams", "name shortName")
      .lean(),
    Ball.find({ matchId: matchObjectId, sequence: { $lt: sequence } })
      .sort({ sequence: -1 })
      .limit(6)
      .select("over ballInOver totalRuns wicket.isWicket extras.type")
      .lean(),
  ]);

  if (!match) return;

  const battingTeamId = String(
    typeof innings.battingTeam === "object" && innings.battingTeam !== null
      ? (innings.battingTeam as { _id?: unknown })._id ?? ""
      : innings.battingTeam ?? "",
  );
  const teams =
    (match.teams as unknown as {
      _id: mongoose.Types.ObjectId;
      name: string;
      shortName: string;
    }[]) ?? [];
  const battingTeamDoc = teams.find((t) => t._id.toString() === battingTeamId) ?? teams[0];
  const bowlingTeamDoc =
    teams.find((t) => t._id.toString() !== battingTeamDoc?._id.toString()) ?? teams[1];

  const extras = (ball.extras as { type?: string; total?: number } | undefined) ?? {};
  const wicket =
    (ball.wicket as
      | { isWicket?: boolean; kind?: string; playerOut?: unknown; fielder?: unknown }
      | undefined) ?? {};

  const ctx: CommentaryEventContext = {
    matchId,
    cycleId,
    format: match.format as "T20" | "ODI" | "TEST",
    venue: match.venue,
    inningsNumber: Number(innings.inningsNumber ?? ball.inningsNumber ?? 1),
    over: Number(ball.over ?? 0),
    ball: Number(ball.ballInOver ?? 0),
    eventSequence: sequence,
    type,
    battingTeam: battingTeamDoc?.name ?? "Batting Team",
    bowlingTeam: bowlingTeamDoc?.name ?? "Bowling Team",
    striker: resolveName(ball.striker, "Batter"),
    nonStriker: resolveName(ball.nonStriker, "Non-striker"),
    bowler: resolveName(ball.bowler, "Bowler"),
    runsOffBat: Number(ball.runsOffBat ?? 0),
    totalRunsOnBall: Number(ball.totalRuns ?? 0),
    extraType: extras.type ?? "none",
    extraRuns: Number(extras.total ?? 0),
    isBoundary: Boolean(ball.isBoundary),
    boundaryType: (ball.boundaryType as "none" | "four" | "six") ?? "none",
    isWicket: Boolean(wicket.isWicket),
    wicketKind: wicket.kind,
    playerOut: wicket.playerOut ? resolveName(wicket.playerOut, "Batter") : undefined,
    fielder: wicket.fielder ? resolveName(wicket.fielder, "Fielder") : undefined,
    score: Number(innings.totalRuns ?? 0),
    wickets: Number(innings.wickets ?? 0),
    overs: String(innings.overs ?? "0.0"),
    maxOvers: typeof innings.maxOvers === "number" ? innings.maxOvers : null,
    runRate: Number(innings.runRate ?? 0),
    target: typeof innings.target === "number" ? innings.target : null,
    requiredRunRate:
      typeof innings.requiredRunRate === "number" ? innings.requiredRunRate : null,
    overCompleted: Boolean(ball.overCompleted),
    inningsCompleted: Boolean(ball.inningsCompleted),
    endReason: typeof innings.endReason === "string" ? innings.endReason : null,
    recentBalls: recentBalls.map((rb) => ({
      over: rb.over,
      ball: rb.ballInOver,
      runs: rb.totalRuns,
      isWicket: Boolean(rb.wicket?.isWicket),
      extraType: rb.extras?.type ?? "none",
    })),
  };

  const forceFallback =
    data.type === "BALL_COMMENTARY" && Date.now() - data.enqueuedAt > 12_000;
  await processCommentaryJob(ctx, forceFallback);
}

export function scheduleBallCommentary(
  matchId: string,
  ball: Record<string, unknown>,
  innings: Record<string, unknown>,
): void {
  const sequence = Number(ball.sequence ?? 0);
  if (!Number.isInteger(sequence) || sequence <= 0) return;

  const type = determineCommentaryType({
    wicket: ball.wicket as { isWicket?: boolean } | undefined,
    isBoundary: Boolean(ball.isBoundary),
    overCompleted: Boolean(ball.overCompleted),
    inningsCompleted: Boolean(ball.inningsCompleted),
  });

  const cycleId = getMatchCycleId(matchId);
  const jobData: CommentaryJobData = {
    matchId,
    eventSequence: sequence,
    type,
    cycleId,
    ball,
    innings,
    enqueuedAt: Date.now(),
  };

  // Priority 1 guarantee: persist a deterministic fallback record immediately (non-blocking)
  // so queue pressure, worker restarts, or Gemini outages can NEVER leave a ball without commentary.
  // BullMQ worker asynchronously upgrades this exact document when Gemini succeeds.
  const extras = (ball.extras as { type?: string; total?: number } | undefined) ?? {};
  const wicket =
    (ball.wicket as { isWicket?: boolean; kind?: string; playerOut?: unknown; fielder?: unknown } | undefined) ?? {};
  const fallbackText = buildFallbackCommentary({
    matchId,
    cycleId,
    format: "T20",
    venue: "",
    inningsNumber: Number(innings.inningsNumber ?? ball.inningsNumber ?? 1),
    over: Number(ball.over ?? 0),
    ball: Number(ball.ballInOver ?? 0),
    eventSequence: sequence,
    type,
    battingTeam: "Batting Team",
    bowlingTeam: "Bowling Team",
    striker: resolveName(ball.striker, "Batter"),
    nonStriker: resolveName(ball.nonStriker, "Non-striker"),
    bowler: resolveName(ball.bowler, "Bowler"),
    runsOffBat: Number(ball.runsOffBat ?? 0),
    totalRunsOnBall: Number(ball.totalRuns ?? 0),
    extraType: extras.type ?? "none",
    extraRuns: Number(extras.total ?? 0),
    isBoundary: Boolean(ball.isBoundary),
    boundaryType: (ball.boundaryType as "none" | "four" | "six") ?? "none",
    isWicket: Boolean(wicket.isWicket),
    wicketKind: wicket.kind,
    playerOut: wicket.playerOut ? resolveName(wicket.playerOut, "Batter") : undefined,
    fielder: wicket.fielder ? resolveName(wicket.fielder, "Fielder") : undefined,
    score: Number(innings.totalRuns ?? 0),
    wickets: Number(innings.wickets ?? 0),
    overs: String(innings.overs ?? "0.0"),
    runRate: Number(innings.runRate ?? 0),
    requiredRunRate:
      innings.requiredRunRate === null || innings.requiredRunRate === undefined
        ? null
        : Number(innings.requiredRunRate),
    target:
      innings.target === null || innings.target === undefined ? null : Number(innings.target),
    overCompleted: Boolean(ball.overCompleted),
    inningsCompleted: Boolean(ball.inningsCompleted),
    endReason: (innings.endReason as string | null) ?? null,
    maxOvers: (innings.maxOvers as number | null) ?? null,
    recentBalls: [],
  });

  void Commentary.updateOne(
    {
      matchId: new mongoose.Types.ObjectId(matchId),
      eventSequence: sequence,
      type,
    },
    {
      $setOnInsert: {
        matchId: new mongoose.Types.ObjectId(matchId),
        inningsNumber: Number(innings.inningsNumber ?? ball.inningsNumber ?? 1),
        over: Number(ball.over ?? 0),
        ball: Number(ball.ballInOver ?? 0),
        eventSequence: sequence,
        type,
        commentary: fallbackText.slice(0, 600),
        generatedBy: "fallback",
        status: "published",
        cycleId,
        model: null,
        attempts: 1,
        lastError: null,
      },
    },
    { upsert: true },
  ).catch(() => {
    // Non-blocking safeguard; BullMQ job will also persist if this transient write fails
  });

  const priorityMap: Record<CommentaryType, number> = {
    WICKET_ANNOUNCEMENT: 100,
    MATCH_RESULT: 100,
    BOUNDARY_ANNOUNCEMENT: 80,
    INNINGS_SUMMARY: 75,
    OVER_SUMMARY: 65,
    PARTNERSHIP_UPDATE: 55,
    MATCH_SITUATION: 50,
    BALL_COMMENTARY: 20,
  };
  const jobPriority = priorityMap[type] ?? 20;
  const jobKey = `${matchId}:${cycleId ?? "default"}:${sequence}:${type}`;

  if (isBullMQEnabled()) {
    void enqueueBullMQCommentary(jobData).catch((err) => {
      console.warn(
        `[BullMQ:commentary] Failed to enqueue seq=${sequence}; using fallback:`,
        err instanceof Error ? err.message : err,
      );
      enqueueCommentaryJob(
        jobKey,
        matchId,
        async () => {
          await runBallCommentaryJob(jobData);
        },
        jobPriority,
      );
    });
    return;
  }

  enqueueCommentaryJob(
    jobKey,
    matchId,
    async () => {
      try {
        await runBallCommentaryJob(jobData);
      } catch (err) {
        console.error("Commentary job error:", err instanceof Error ? err.message : err);
      }
    },
    jobPriority,
  );
}

export async function listMatchCommentary(
  matchId: string,
  options: {
    inningsNumber?: number | undefined;
    type?: CommentaryType | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  },
) {
  const matchObjectId = new mongoose.Types.ObjectId(matchId);
  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(100, Math.max(1, options.limit ?? 30));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = { matchId: matchObjectId };
  if (options.inningsNumber !== undefined) filter.inningsNumber = options.inningsNumber;
  if (options.type !== undefined) filter.type = options.type;

  const [total, docs] = await Promise.all([
    Commentary.countDocuments(filter),
    Commentary.find(filter)
      .sort({ eventSequence: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  return {
    commentary: docs.map((d) =>
      formatCommentary(d as unknown as Record<string, unknown> & { _id: mongoose.Types.ObjectId }),
    ),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function deleteCommentaryForMatch(
  matchId: string | mongoose.Types.ObjectId,
  session?: mongoose.ClientSession,
): Promise<void> {
  const idStr = matchId.toString();
  clearMatchCommentaryQueue(idStr);
  const query = { matchId: new mongoose.Types.ObjectId(idStr) };
  if (session) {
    await Commentary.deleteMany(query, { session });
  } else {
    await Commentary.deleteMany(query);
  }
}
