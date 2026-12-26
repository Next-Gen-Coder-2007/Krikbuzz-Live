import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { publishSettingsInvalidation } from "../config/redis.js";
import { AppSettings } from "../models/settings.model.js";
import {
  formatRuntimeSettings,
  getRuntimeSettings,
  setCachedRuntimeSettings,
} from "../services/settings.service.js";
import { broadcastSettingsUpdated } from "../websocket/matchSocket.js";

const updateSettingsSchema = z.object({
  platformName: z.string().trim().min(2).max(80).optional(),
  supportEmail: z.string().trim().email().max(120).optional(),
  maintenanceMode: z.boolean().optional(),
  allowRegistrations: z.boolean().optional(),
  defaultDemoIntervalMs: z.number().int().min(2000).max(10000).optional(),
  autoAdvanceDemoInnings: z.boolean().optional(),
  geminiCommentaryEnabled: z.boolean().optional(),
  geminiAskEnabled: z.boolean().optional(),
  geminiSummaryEnabled: z.boolean().optional(),
  geminiModerationEnabled: z.boolean().optional(),
  elevenLabsVoiceEnabled: z.boolean().optional(),
  geminiModel: z.string().trim().min(2).max(80).optional(),
  geminiMaxRetries: z.number().int().min(0).max(5).optional(),
  geminiTimeoutMs: z.number().int().min(2000).max(60000).optional(),
  chatEnabled: z.boolean().optional(),
  autoFlagProfanity: z.boolean().optional(),
  maxMessageLength: z.number().int().min(50).max(1000).optional(),
});

export const getPublicSettings: RequestHandler = async (_req, res) => {
  try {
    const settings = await getRuntimeSettings();
    res.status(200).json({
      platformName: settings.platformName,
      supportEmail: settings.supportEmail,
      maintenanceMode: settings.maintenanceMode,
      allowRegistrations: settings.allowRegistrations,
      chatEnabled: settings.chatEnabled,
      maxMessageLength: settings.maxMessageLength,
      geminiCommentaryEnabled: settings.geminiCommentaryEnabled,
      geminiAskEnabled: settings.geminiAskEnabled,
      geminiSummaryEnabled: settings.geminiSummaryEnabled,
      geminiModerationEnabled: settings.geminiModerationEnabled,
      elevenLabsVoiceEnabled: settings.elevenLabsVoiceEnabled,
    });
  } catch (err) {
    console.error("Failed to fetch public settings:", err);
    res.status(500).json({ error: "Failed to load platform settings." });
  }
};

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

    const formatted = formatRuntimeSettings(
      doc as unknown as Record<string, unknown> & { updatedAt?: Date },
    );
    setCachedRuntimeSettings(formatted);

    res.status(200).json({
      settings: formatted,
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

    const formatted = formatRuntimeSettings(
      updated as unknown as Record<string, unknown> & { updatedAt?: Date },
    );
    setCachedRuntimeSettings(formatted);
    publishSettingsInvalidation();
    broadcastSettingsUpdated({
      elevenLabsVoiceEnabled: formatted.elevenLabsVoiceEnabled,
      geminiCommentaryEnabled: formatted.geminiCommentaryEnabled,
      geminiAskEnabled: formatted.geminiAskEnabled,
      geminiSummaryEnabled: formatted.geminiSummaryEnabled,
      geminiModerationEnabled: formatted.geminiModerationEnabled,
      chatEnabled: formatted.chatEnabled,
      maintenanceMode: formatted.maintenanceMode,
    });

    res.status(200).json({
      settings: formatted,
    });
  } catch (err) {
    console.error("Failed to update settings:", err);
    res.status(500).json({ error: "Failed to save settings." });
  }
};
