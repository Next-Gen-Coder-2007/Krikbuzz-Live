import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { getCommentaryQueueStats } from "../services/commentary.queue.js";
import { getBullMQMetrics } from "../queues/bullmq.js";
import { getGeminiMetrics } from "../services/gemini.service.js";
import { getElevenLabsMetrics } from "../services/elevenlabs.service.js";
import { getRedisMetrics } from "../config/redis.js";
import { getWebSocketStats } from "../websocket/matchSocket.js";

export const getHealth: RequestHandler = (_req, res) => {
  res.status(200).json({ status: "ok" });
};

export const getReadiness: RequestHandler = async (_req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  const gemini = getGeminiMetrics();
  const bullmq = await getBullMQMetrics();
  const statusCode = dbConnected ? 200 : 503;

  res.status(statusCode).json({
    status: dbConnected ? "ready" : "degraded",
    database: dbConnected ? "connected" : "disconnected",
    websocket: getWebSocketStats(),
    redis: getRedisMetrics(),
    bullmq,
    commentary: {
      geminiConfigured: gemini.configured,
      geminiModel: gemini.model,
      elevenlabs: getElevenLabsMetrics(),
      queue: getCommentaryQueueStats(),
    },
    timestamp: new Date().toISOString(),
  });
};
