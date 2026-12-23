import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { EXTRA_TYPES, WICKET_KINDS } from "../models/ball.model.js";
import { INNINGS_END_REASONS, Innings } from "../models/innings.model.js";
import { ScoringRuleError } from "../services/scoring.engine.js";
import {
  buildScorecard,
  completeInnings,
  formatInnings,
  getBallHistory,
  recordDelivery,
  setNextBatter,
  setNextBowler,
  startInnings,
} from "../services/scoring.service.js";
import {
  broadcastBallRecorded,
  broadcastInningsUpdated,
  broadcastMatchCompleted,
} from "../websocket/matchSocket.js";
import { scheduleBallCommentary } from "../services/commentary.service.js";
import { handleBallCommittedForPredictions } from "../services/prediction.service.js";
import { resolveMatchIdOrDemo } from "../services/demoSimulator.service.js";

const startInningsSchema = z.object({
  inningsNumber: z.number().int().min(1).max(4).optional(),
  battingTeam: z.string().trim().min(1, "battingTeam is required."),
  bowlingTeam: z.string().trim().min(1, "bowlingTeam is required."),
  striker: z.string().trim().min(1, "striker is required."),
  nonStriker: z.string().trim().min(1, "nonStriker is required."),
  bowler: z.string().trim().min(1, "bowler is required."),
  maxOvers: z.number().int().min(1).nullable().optional(),
  target: z.number().int().min(1).nullable().optional(),
});

const recordBallSchema = z.object({
  runsOffBat: z.number().int().min(0).max(6).optional().default(0),
  extraType: z.enum(EXTRA_TYPES).optional().default("none"),
  extraRuns: z.number().int().min(0).max(6).optional().default(0),
  wicket: z
    .object({
      kind: z.enum(WICKET_KINDS),
      playerOut: z.string().trim().min(1).optional(),
      fielder: z.string().trim().min(1).optional(),
    })
    .optional(),
  commentary: z.string().trim().max(300).optional(),
  clientEventId: z.string().trim().min(1).max(120).optional(),
  expectedSequence: z.number().int().min(0).optional(),
});

const setPlayerSchema = z.object({
  playerId: z.string().trim().min(1, "playerId is required."),
});

const completeInningsSchema = z.object({
  reason: z.enum(INNINGS_END_REASONS).optional().default("manual"),
});

const ballHistoryQuerySchema = z.object({
  since: z
    .string()
    .trim()
    .regex(/^\d+$/, "since must be a non-negative integer.")
    .transform((val) => Number(val))
    .refine(
      (val) => Number.isSafeInteger(val) && val >= 0,
      "since must be a non-negative integer.",
    )
    .optional(),
  inningsNumber: z.coerce.number().int().min(1).max(4).optional(),
  over: z.coerce.number().int().min(0).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
  order: z.enum(["asc", "desc"]).optional().default("desc"),
});

function parseInningsNumber(raw: string | string[] | undefined): number | null {
  if (typeof raw !== "string") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 4 ? n : null;
}

function getStringParam(raw: string | string[] | undefined): string | null {
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function handleError(err: unknown, res: Parameters<RequestHandler>[1], fallback: string) {
  if (err instanceof ScoringRuleError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  console.error(fallback, err);
  res.status(500).json({ error: fallback });
}

export const listMatchInnings: RequestHandler = async (req, res) => {
  const matchId = getStringParam(req.params.matchId);
  if (!matchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  try {
    const resolvedMatchId = await resolveMatchIdOrDemo(matchId);
    if (!mongoose.Types.ObjectId.isValid(resolvedMatchId)) {
      res.status(400).json({ error: "Invalid match ID." });
      return;
    }
    const innings = await Innings.find({ matchId: resolvedMatchId }).sort({ inningsNumber: 1 });
    res.status(200).json({ innings: innings.map(formatInnings) });
  } catch (err) {
    handleError(err, res, "Failed to fetch innings.");
  }
};

export const getMatchInnings: RequestHandler = async (req, res) => {
  const matchId = getStringParam(req.params.matchId);
  const inningsNumber = parseInningsNumber(req.params.inningsNumber);
  if (!matchId || inningsNumber === null) {
    res.status(400).json({ error: "Invalid match ID or innings number." });
    return;
  }

  try {
    const resolvedMatchId = await resolveMatchIdOrDemo(matchId);
    if (!mongoose.Types.ObjectId.isValid(resolvedMatchId)) {
      res.status(400).json({ error: "Invalid match ID." });
      return;
    }
    const innings = await Innings.findOne({ matchId: resolvedMatchId, inningsNumber });
    if (!innings) {
      res.status(404).json({ error: `Innings ${inningsNumber} not found.` });
      return;
    }
    res.status(200).json({ innings: formatInnings(innings) });
  } catch (err) {
    handleError(err, res, "Failed to fetch innings.");
  }
};

export const createMatchInnings: RequestHandler = async (req, res) => {
  const matchId = getStringParam(req.params.matchId);
  if (!matchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const parsed = startInningsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid innings payload.",
    });
    return;
  }

  try {
    const innings = await startInnings(matchId, parsed.data);
    broadcastInningsUpdated(matchId, innings);
    res.status(201).json({ innings });
  } catch (err) {
    handleError(err, res, "Failed to start innings.");
  }
};

export const recordMatchBall: RequestHandler = async (req, res) => {
  const matchId = getStringParam(req.params.matchId);
  const inningsNumber = parseInningsNumber(req.params.inningsNumber);
  const userId = res.locals.user?.id as string | undefined;

  if (!matchId || inningsNumber === null) {
    res.status(400).json({ error: "Invalid match ID or innings number." });
    return;
  }
  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const parsed = recordBallSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid delivery data.",
    });
    return;
  }

  try {
    const result = await recordDelivery(matchId, inningsNumber, userId, parsed.data);
    if (!result.idempotentReplay && result.innings) {
      broadcastBallRecorded(matchId, result.ball, result.innings);
      if ("matchCompleted" in result && result.matchCompleted && result.matchResult) {
        broadcastMatchCompleted(matchId, result.matchResult);
      }
      // Async non-blocking commentary & prediction hooks (never delay scoring response)
      scheduleBallCommentary(matchId, result.ball, result.innings);
      void handleBallCommittedForPredictions(matchId, result.ball);
    }
    res.status(result.idempotentReplay ? 200 : 201).json(result);
  } catch (err) {
    handleError(err, res, "Failed to record delivery.");
  }
};

export const updateNextBatter: RequestHandler = async (req, res) => {
  const matchId = getStringParam(req.params.matchId);
  const inningsNumber = parseInningsNumber(req.params.inningsNumber);
  if (!matchId || inningsNumber === null) {
    res.status(400).json({ error: "Invalid match ID or innings number." });
    return;
  }

  const parsed = setPlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid player ID.",
    });
    return;
  }

  try {
    const innings = await setNextBatter(matchId, inningsNumber, parsed.data.playerId);
    broadcastInningsUpdated(matchId, innings);
    res.status(200).json({ innings });
  } catch (err) {
    handleError(err, res, "Failed to set next batter.");
  }
};

export const updateNextBowler: RequestHandler = async (req, res) => {
  const matchId = getStringParam(req.params.matchId);
  const inningsNumber = parseInningsNumber(req.params.inningsNumber);
  if (!matchId || inningsNumber === null) {
    res.status(400).json({ error: "Invalid match ID or innings number." });
    return;
  }

  const parsed = setPlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid player ID.",
    });
    return;
  }

  try {
    const innings = await setNextBowler(matchId, inningsNumber, parsed.data.playerId);
    broadcastInningsUpdated(matchId, innings);
    res.status(200).json({ innings });
  } catch (err) {
    handleError(err, res, "Failed to set next bowler.");
  }
};

export const endMatchInnings: RequestHandler = async (req, res) => {
  const matchId = getStringParam(req.params.matchId);
  const inningsNumber = parseInningsNumber(req.params.inningsNumber);
  if (!matchId || inningsNumber === null) {
    res.status(400).json({ error: "Invalid match ID or innings number." });
    return;
  }

  const parsed = completeInningsSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid request.",
    });
    return;
  }

  try {
    const innings = await completeInnings(matchId, inningsNumber, parsed.data.reason);
    broadcastInningsUpdated(matchId, innings);
    if ("matchCompleted" in innings && innings.matchCompleted && innings.matchResult) {
      broadcastMatchCompleted(matchId, innings.matchResult);
    }
    res.status(200).json({ innings });
  } catch (err) {
    handleError(err, res, "Failed to complete innings.");
  }
};

export const getMatchBallHistory: RequestHandler = async (req, res) => {
  const matchId = getStringParam(req.params.matchId);
  if (!matchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const parsed = ballHistoryQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    });
    return;
  }

  try {
    const resolvedMatchId = await resolveMatchIdOrDemo(matchId);
    const result = await getBallHistory(resolvedMatchId, parsed.data);
    res.status(200).json(result);
  } catch (err) {
    handleError(err, res, "Failed to fetch ball history.");
  }
};

export const getMatchScorecard: RequestHandler = async (req, res) => {
  const matchId = getStringParam(req.params.matchId);
  if (!matchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  try {
    const resolvedMatchId = await resolveMatchIdOrDemo(matchId);
    const scorecard = await buildScorecard(resolvedMatchId);
    res.status(200).json(scorecard);
  } catch (err) {
    handleError(err, res, "Failed to build scorecard.");
  }
};
