import type { RequestHandler } from "express";
import { z } from "zod";
import { askMatchQuestion, getInningsSummary } from "../services/askMatch.service.js";
import { resolveMatchIdOrDemo } from "../services/demoSimulator.service.js";
import { ScoringRuleError } from "../services/scoring.engine.js";
import { getRuntimeSettings } from "../services/settings.service.js";

const askSchema = z.object({
  question: z.string().trim().min(2, "Please enter a question.").max(240),
});

export const askMatch: RequestHandler = async (req, res) => {
  const rawMatchId = typeof req.params.matchId === "string" ? req.params.matchId.trim() : "";
  if (!rawMatchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid question.",
    });
    return;
  }

  try {
    const settings = await getRuntimeSettings();
    if (!settings.geminiCommentaryEnabled) {
      res.status(503).json({ error: "AI service is currently disabled by admin." });
      return;
    }

    const matchId = await resolveMatchIdOrDemo(rawMatchId);
    const result = await askMatchQuestion(matchId, parsed.data.question);
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof ScoringRuleError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error("Ask the Match error:", err);
    res.status(500).json({ error: "Failed to answer match question." });
  }
};

export const getMatchInningsSummary: RequestHandler = async (req, res) => {
  const rawMatchId = typeof req.params.matchId === "string" ? req.params.matchId.trim() : "";
  const rawInnings =
    typeof req.params.inningsNumber === "string" ? Number(req.params.inningsNumber) : NaN;

  if (!rawMatchId || !Number.isInteger(rawInnings) || rawInnings < 1 || rawInnings > 4) {
    res.status(400).json({ error: "Invalid match ID or innings number." });
    return;
  }

  try {
    const settings = await getRuntimeSettings();
    if (!settings.geminiCommentaryEnabled) {
      res.status(503).json({ error: "AI service is currently disabled by admin." });
      return;
    }

    const matchId = await resolveMatchIdOrDemo(rawMatchId);
    const result = await getInningsSummary(matchId, rawInnings);
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof ScoringRuleError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error("Innings summary error:", err);
    res.status(500).json({ error: "Failed to generate innings summary." });
  }
};
