import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Commentary } from "../models/commentary.model.js";
import { getCommentaryQueueStats } from "../services/commentary.queue.js";
import { getBullMQMetrics } from "../queues/bullmq.js";
import {
  generateMatchResultWrapUp,
  listMatchCommentary,
} from "../services/commentary.service.js";
import { COMMENTARY_TYPES } from "../services/commentary.types.js";
import { getGeminiMetrics } from "../services/gemini.service.js";
import {
  getCachedCommentaryAudio,
  getElevenLabsMetrics,
  isElevenLabsConfigured,
  synthesizeCommentaryAudio,
} from "../services/elevenlabs.service.js";
import { getRuntimeSettings } from "../services/settings.service.js";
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

export const getCommentaryAudio: RequestHandler = async (req, res) => {
  const matchId = typeof req.params.matchId === "string" ? req.params.matchId.trim() : "";
  const commentaryId =
    typeof req.params.commentaryId === "string" ? req.params.commentaryId.trim() : "";

  if (!matchId || !commentaryId) {
    res.status(400).json({ error: "Invalid match or commentary ID." });
    return;
  }

  try {
    const settings = await getRuntimeSettings();
    if (!settings.elevenLabsVoiceEnabled) {
      res.status(503).json({ error: "Voice commentary is disabled by admin." });
      return;
    }

    const resolvedMatchId = await resolveMatchIdOrDemo(matchId);
    const clip = await getCachedCommentaryAudio(commentaryId);
    if (!clip || clip.matchId !== resolvedMatchId) {
      res.status(404).json({ error: "Commentary audio clip is not available or expired." });
      return;
    }

    res.setHeader("Content-Type", clip.contentType);
    res.setHeader("Content-Length", String(clip.buffer.length));
    res.setHeader("Cache-Control", "private, max-age=300");
    res.status(200).send(clip.buffer);
  } catch (err) {
    console.error("Failed to serve commentary audio:", err);
    res.status(500).json({ error: "Failed to serve commentary audio." });
  }
};

export const getMatchResultAudio: RequestHandler = async (req, res) => {
  const matchId = typeof req.params.matchId === "string" ? req.params.matchId.trim() : "";
  if (!matchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  try {
    const settings = await getRuntimeSettings();
    if (!settings.elevenLabsVoiceEnabled) {
      res.status(503).json({ error: "Voice commentary is disabled by admin." });
      return;
    }

    const resolvedMatchId = await resolveMatchIdOrDemo(matchId);
    if (!mongoose.Types.ObjectId.isValid(resolvedMatchId)) {
      res.status(400).json({ error: "Invalid match ID." });
      return;
    }

    let doc = await Commentary.findOne({
      matchId: new mongoose.Types.ObjectId(resolvedMatchId),
      type: "MATCH_RESULT",
    })
      .sort({ eventSequence: -1 })
      .lean();

    // Generate wrap-up on demand for matches completed before this feature existed
    let commentaryId: string;
    let eventSequence: number;
    let commentaryText: string;

    if (!doc) {
      const generated = await generateMatchResultWrapUp(resolvedMatchId);
      if (!generated) {
        res.status(404).json({ error: "Match wrap-up commentary is not available yet." });
        return;
      }
      commentaryId = generated.id;
      eventSequence = generated.eventSequence;
      commentaryText = generated.commentary;
    } else {
      commentaryId = doc._id.toString();
      eventSequence = doc.eventSequence;
      commentaryText = doc.commentary;
    }

    let clip = await getCachedCommentaryAudio(commentaryId);

    if (!clip) {
      if (!isElevenLabsConfigured()) {
        res.status(503).json({ error: "ElevenLabs voice is not configured on the server." });
        return;
      }
      clip = await synthesizeCommentaryAudio({
        commentaryId,
        matchId: resolvedMatchId,
        eventSequence,
        type: "MATCH_RESULT",
        text: commentaryText,
      });
    }

    res.setHeader("Content-Type", clip.contentType);
    res.setHeader("Content-Length", String(clip.buffer.length));
    res.setHeader("Cache-Control", "private, max-age=600");
    res.status(200).send(clip.buffer);
  } catch (err) {
    console.error("Failed to serve match result audio:", err);
    res.status(500).json({ error: "Failed to load match wrap-up audio." });
  }
};

export const getCommentaryStatus: RequestHandler = async (_req, res) => {
  const bullmq = await getBullMQMetrics();
  res.status(200).json({
    gemini: getGeminiMetrics(),
    elevenlabs: getElevenLabsMetrics(),
    bullmq,
    queue: getCommentaryQueueStats(),
  });
};
