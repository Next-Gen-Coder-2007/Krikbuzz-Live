import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { getCommentaryQueueStats } from "../services/commentary.queue.js";
import { getBullMQMetrics } from "../queues/bullmq.js";
import { getGeminiMetrics } from "../services/gemini.service.js";
import { getElevenLabsMetrics } from "../services/elevenlabs.service.js";
import { getRedisMetrics } from "../config/redis.js";
import { getWebSocketStats } from "../websocket/matchSocket.js";
import { isServerDraining } from "../server.js";

export const getHealth: RequestHandler = (_req, res) => {
  res.status(200).json({ status: "ok" });
};

export const getReadiness: RequestHandler = async (_req, res) => {
  if (isServerDraining()) {
    res.status(503).json({
      status: "draining",
      timestamp: new Date().toISOString(),
    });
    return;
  }
  const dbConnected = mongoose.connection.readyState === 1;
  const gemini = getGeminiMetrics();
  const bullmq = await getBullMQMetrics();
  const redis = getRedisMetrics();
  const redisHealthy = !redis.configured || redis.ready;
  const isReady = dbConnected && redisHealthy;
  const statusCode = isReady ? 200 : 503;

  res.status(statusCode).json({
    status: isReady ? "ready" : "degraded",
    database: dbConnected ? "connected" : "disconnected",
    websocket: getWebSocketStats(),
    redis,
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
