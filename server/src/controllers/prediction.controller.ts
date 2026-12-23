import type { RequestHandler } from "express";
import { z } from "zod";
import { PREDICTION_BUCKETS } from "../models/prediction.model.js";
import { resolveMatchIdOrDemo } from "../services/demoSimulator.service.js";
import {
  getLeaderboard,
  getMatchPredictionsState,
  submitPrediction,
} from "../services/prediction.service.js";
import { ScoringRuleError } from "../services/scoring.engine.js";

const submitPredictionSchema = z
  .object({
    innings: z.number().int().min(1).max(4).optional(),
    inningsNumber: z.number().int().min(1).max(4).optional(),
    over: z.number().int().min(0),
    bucket: z.enum(PREDICTION_BUCKETS),
  })
  .refine((d) => d.innings !== undefined || d.inningsNumber !== undefined, {
    message: "innings (or inningsNumber) is required.",
  })
  .transform((d) => ({
    inningsNumber: (d.innings ?? d.inningsNumber)!,
    over: d.over,
    bucket: d.bucket,
  }));

const getPredictionsQuerySchema = z
  .object({
    innings: z.coerce.number().int().min(1).max(4).optional(),
    inningsNumber: z.coerce.number().int().min(1).max(4).optional(),
  })
  .transform((d) => ({
    inningsNumber: d.innings ?? d.inningsNumber,
  }));

const leaderboardQuerySchema = z.object({
  matchId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(15),
});

function handleError(err: unknown, res: Parameters<RequestHandler>[1], fallback: string) {
  if (err instanceof ScoringRuleError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  console.error(fallback, err);
  res.status(500).json({ error: fallback });
}

export const getMatchPredictions: RequestHandler = async (req, res) => {
  const userId = res.locals.user?.id as string | undefined;
  const rawMatchId = typeof req.params.matchId === "string" ? req.params.matchId.trim() : "";

  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (!rawMatchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const parsed = getPredictionsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    });
    return;
  }

  try {
    const matchId = await resolveMatchIdOrDemo(rawMatchId);
    const data = await getMatchPredictionsState(userId, matchId, parsed.data.inningsNumber);
    res.status(200).json(data);
  } catch (err) {
    handleError(err, res, "Failed to load predictions.");
  }
};

export const createMatchPrediction: RequestHandler = async (req, res) => {
  const userId = res.locals.user?.id as string | undefined;
  const rawMatchId = typeof req.params.matchId === "string" ? req.params.matchId.trim() : "";

  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (!rawMatchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const parsed = submitPredictionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid prediction payload.",
    });
    return;
  }

  try {
    const matchId = await resolveMatchIdOrDemo(rawMatchId);
    const result = await submitPrediction(userId, matchId, parsed.data);
    res.status(201).json(result);
  } catch (err) {
    handleError(err, res, "Failed to submit prediction.");
  }
};

export const getPredictionLeaderboard: RequestHandler = async (req, res) => {
  const parsed = leaderboardQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    });
    return;
  }

  try {
    const paramMatchId =
      typeof req.params.matchId === "string" && req.params.matchId.trim()
        ? req.params.matchId.trim()
        : undefined;
    const rawMatchId = paramMatchId ?? parsed.data.matchId;
    const resolvedMatchId = rawMatchId
      ? await resolveMatchIdOrDemo(rawMatchId)
      : undefined;
    const data = await getLeaderboard(resolvedMatchId, parsed.data.limit);
    res.status(200).json(data);
  } catch (err) {
    handleError(err, res, "Failed to load leaderboard.");
  }
};
