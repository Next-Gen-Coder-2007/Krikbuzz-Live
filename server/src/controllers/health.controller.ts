import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { getCommentaryQueueStats } from "../services/commentary.queue.js";
import { getGeminiMetrics } from "../services/gemini.service.js";
import { getWebSocketStats } from "../websocket/matchSocket.js";

export const getHealth: RequestHandler = (_req, res) => {
  res.status(200).json({
    status: "ok",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};

export const getReadiness: RequestHandler = (_req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  const gemini = getGeminiMetrics();
  const statusCode = dbConnected ? 200 : 503;

  res.status(statusCode).json({
    status: dbConnected ? "ready" : "degraded",
    database: dbConnected ? "connected" : "disconnected",
    websocket: getWebSocketStats(),
    commentary: {
      geminiConfigured: gemini.configured,
      geminiModel: gemini.model,
      queue: getCommentaryQueueStats(),
    },
    timestamp: new Date().toISOString(),
  });
};
