import mongoose from "mongoose";
import { Ball } from "../models/ball.model.js";
import { Commentary, type CommentaryDocument } from "../models/commentary.model.js";
import { Match } from "../models/match.model.js";
import {
  broadcastCommentaryGenerated,
  getMatchCycleId,
} from "../websocket/matchSocket.js";
import { clearMatchCommentaryQueue, enqueueCommentaryJob } from "./commentary.queue.js";
import type {
  CommentaryEventContext,
  CommentaryType,
  FormattedCommentary,
} from "./commentary.types.js";
import {
  generateCommentaryWithGemini,
  isGeminiConfigured,
} from "./gemini.service.js";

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

async function processCommentaryJob(ctx: CommentaryEventContext): Promise<void> {
  const matchObjectId = new mongoose.Types.ObjectId(ctx.matchId);

  // Guard against stale demo simulator cycles
  const currentCycle = getMatchCycleId(ctx.matchId);
  if (ctx.cycleId && currentCycle && ctx.cycleId !== currentCycle) {
    return;
  }

  const existing = await Commentary.exists({
    matchId: matchObjectId,
    eventSequence: ctx.eventSequence,
    type: ctx.type,
  });
  if (existing) return;

  let text: string;
  let generatedBy: "gemini" | "fallback" = "fallback";
  let model: string | null = null;
  let lastError: string | null = null;

  if (isGeminiConfigured()) {
    try {
      const result = await generateCommentaryWithGemini(ctx);
      text = result.commentary;
      generatedBy = "gemini";
      model = result.model;
    } catch (err) {
      lastError = err instanceof Error ? err.message.slice(0, 280) : "Gemini unavailable";
      console.error(`[Commentary] Gemini failed for seq ${ctx.eventSequence}: ${lastError}`);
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
    const created = await Commentary.create({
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

    const formatted = formatCommentary(created);
    broadcastCommentaryGenerated(ctx.matchId, formatted as unknown as { eventSequence: number } & Record<string, unknown>);
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 11000) {
      // Idempotent duplicate ignored cleanly
      return;
    }
    console.error("Failed to persist commentary:", err instanceof Error ? err.message : err);
  }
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
  const jobKey = `${matchId}:${cycleId ?? "default"}:${sequence}:${type}`;

  enqueueCommentaryJob(jobKey, matchId, async () => {
    try {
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
      const teams = (match.teams as unknown as { _id: mongoose.Types.ObjectId; name: string; shortName: string }[]) ?? [];
      const battingTeamDoc = teams.find((t) => t._id.toString() === battingTeamId) ?? teams[0];
      const bowlingTeamDoc = teams.find((t) => t._id.toString() !== battingTeamDoc?._id.toString()) ?? teams[1];

      const extras = (ball.extras as { type?: string; total?: number } | undefined) ?? {};
      const wicket = (ball.wicket as { isWicket?: boolean; kind?: string; playerOut?: unknown; fielder?: unknown } | undefined) ?? {};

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
        requiredRunRate: typeof innings.requiredRunRate === "number" ? innings.requiredRunRate : null,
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

      await processCommentaryJob(ctx);
    } catch (err) {
      console.error("Commentary job error:", err instanceof Error ? err.message : err);
    }
  });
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
