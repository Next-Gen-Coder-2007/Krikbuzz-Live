import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { getCommentaryQueueStats } from "../services/commentary.queue.js";
import { listMatchCommentary } from "../services/commentary.service.js";
import { COMMENTARY_TYPES } from "../services/commentary.types.js";
import { getGeminiMetrics } from "../services/gemini.service.js";
import { resolveMatchIdOrDemo } from "../services/demoSimulator.service.js";

const commentaryQuerySchema = z.object({
  inningsNumber: z.coerce.number().int().min(1).max(4).optional(),
  type: z.enum(COMMENTARY_TYPES).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
});

export const getMatchCommentary: RequestHandler = async (req, res) => {
  const matchId = typeof req.params.matchId === "string" ? req.params.matchId.trim() : "";
  if (!matchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const parsed = commentaryQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    });
    return;
  }

  try {
    const resolvedMatchId = await resolveMatchIdOrDemo(matchId);
    if (!mongoose.Types.ObjectId.isValid(resolvedMatchId)) {
      res.status(400).json({ error: "Invalid match ID." });
      return;
    }
    const result = await listMatchCommentary(resolvedMatchId, parsed.data);
    res.status(200).json(result);
  } catch (err) {
    console.error("Failed to fetch commentary:", err);
    res.status(500).json({ error: "Failed to fetch commentary." });
  }
};

export const getCommentaryStatus: RequestHandler = (_req, res) => {
  res.status(200).json({
    gemini: getGeminiMetrics(),
    queue: getCommentaryQueueStats(),
  });
};
