import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { AppSettings } from "../models/settings.model.js";
import { isGeminiConfigured } from "../services/gemini.service.js";

const updateSettingsSchema = z.object({
  platformName: z.string().trim().min(2).max(80).optional(),
  supportEmail: z.string().trim().email().max(120).optional(),
  maintenanceMode: z.boolean().optional(),
  allowRegistrations: z.boolean().optional(),
  defaultDemoIntervalMs: z.number().int().min(2000).max(10000).optional(),
  autoAdvanceDemoInnings: z.boolean().optional(),
  geminiCommentaryEnabled: z.boolean().optional(),
  geminiModel: z.string().trim().min(2).max(80).optional(),
  geminiMaxRetries: z.number().int().min(0).max(5).optional(),
  geminiTimeoutMs: z.number().int().min(2000).max(60000).optional(),
  chatEnabled: z.boolean().optional(),
  autoFlagProfanity: z.boolean().optional(),
  maxMessageLength: z.number().int().min(50).max(1000).optional(),
});

function formatSettings(doc: Record<string, unknown> & { updatedAt?: Date | string }) {
  return {
    platformName: doc.platformName,
    supportEmail: doc.supportEmail,
    maintenanceMode: Boolean(doc.maintenanceMode),
    allowRegistrations: Boolean(doc.allowRegistrations),
    defaultDemoIntervalMs: Number(doc.defaultDemoIntervalMs ?? 2000),
    autoAdvanceDemoInnings: Boolean(doc.autoAdvanceDemoInnings),
    geminiCommentaryEnabled: Boolean(doc.geminiCommentaryEnabled),
    geminiModel: String(doc.geminiModel ?? "gemini-2.5-flash"),
    geminiMaxRetries: Number(doc.geminiMaxRetries ?? 2),
    geminiTimeoutMs: Number(doc.geminiTimeoutMs ?? 15000),
    chatEnabled: Boolean(doc.chatEnabled),
    autoFlagProfanity: Boolean(doc.autoFlagProfanity),
    maxMessageLength: Number(doc.maxMessageLength ?? 400),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : typeof doc.updatedAt === "string"
          ? doc.updatedAt
          : null,
  };
}

function getEnvSummary() {
  const corsRaw = process.env.CORS_ORIGIN?.trim() || "";
  const corsOriginsCount = corsRaw
    ? corsRaw.split(",").map((s) => s.trim()).filter(Boolean).length
    : 1;
  return {
    nodeEnv: process.env.NODE_ENV || "development",
    geminiKeyConfigured: isGeminiConfigured(),
    corsOriginsCount,
    mongoConnected: mongoose.connection.readyState === 1,
  };
}

export const getSettings: RequestHandler = async (_req, res) => {
  try {
    let doc = await AppSettings.findOne({ key: "global" }).lean();
    if (!doc) {
      const created = await AppSettings.create({
        key: "global",
        geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
      });
      doc = created.toObject();
    }

    res.status(200).json({
      settings: formatSettings(doc as unknown as Record<string, unknown> & { updatedAt?: Date }),
      environment: getEnvSummary(),
    });
  } catch (err) {
    console.error("Failed to fetch settings:", err);
    res.status(500).json({ error: "Failed to load settings." });
  }
};

export const updateSettings: RequestHandler = async (req, res) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid settings payload." });
    return;
  }

  const adminId = res.locals.user?.id as string | undefined;

  try {
    const updated = await AppSettings.findOneAndUpdate(
      { key: "global" },
      {
        $set: {
          ...parsed.data,
          ...(adminId ? { updatedBy: new mongoose.Types.ObjectId(adminId) } : {}),
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    ).lean();

    res.status(200).json({
      settings: formatSettings(updated as unknown as Record<string, unknown> & { updatedAt?: Date }),
      environment: getEnvSummary(),
    });
  } catch (err) {
    console.error("Failed to update settings:", err);
    res.status(500).json({ error: "Failed to save settings." });
  }
};
