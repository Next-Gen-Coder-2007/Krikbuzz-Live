import mongoose from "mongoose";
import { onSettingsInvalidated } from "../config/redis.js";
import { AppSettings } from "../models/settings.model.js";

export interface RuntimeSettings {
  platformName: string;
  supportEmail: string;
  maintenanceMode: boolean;
  allowRegistrations: boolean;
  defaultDemoIntervalMs: number;
  autoAdvanceDemoInnings: boolean;
  geminiCommentaryEnabled: boolean;
  geminiAskEnabled: boolean;
  geminiSummaryEnabled: boolean;
  geminiModerationEnabled: boolean;
  elevenLabsVoiceEnabled: boolean;
  geminiModel: string;
  geminiMaxRetries: number;
  geminiTimeoutMs: number;
  chatEnabled: boolean;
  autoFlagProfanity: boolean;
  maxMessageLength: number;
  updatedAt: string | null;
}

const CACHE_TTL_MS = 10_000;

function getDefaultSettings(): RuntimeSettings {
  const envEnabled = process.env.GEMINI_COMMENTARY_ENABLED?.trim().toLowerCase();
  const voiceEnvEnabled = process.env.ELEVENLABS_ENABLED?.trim().toLowerCase();
  const maxRetriesRaw = Number.parseInt(process.env.GEMINI_COMMENTARY_MAX_RETRIES || "2", 10);
  const timeoutRaw = Number.parseInt(process.env.GEMINI_COMMENTARY_TIMEOUT_MS || "15000", 10);

  return {
    platformName: "Krikbuzz Live",
    supportEmail: "support@krikbuzz.live",
    maintenanceMode: false,
    allowRegistrations: true,
    defaultDemoIntervalMs: 2000,
    autoAdvanceDemoInnings: true,
    geminiCommentaryEnabled: envEnabled !== "false" && envEnabled !== "0",
    geminiAskEnabled: envEnabled !== "false" && envEnabled !== "0",
    geminiSummaryEnabled: envEnabled !== "false" && envEnabled !== "0",
    geminiModerationEnabled: envEnabled !== "false" && envEnabled !== "0",
    elevenLabsVoiceEnabled: voiceEnvEnabled !== "false" && voiceEnvEnabled !== "0",
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    geminiMaxRetries: Number.isFinite(maxRetriesRaw) ? Math.min(5, Math.max(0, maxRetriesRaw)) : 2,
    geminiTimeoutMs: Number.isFinite(timeoutRaw) ? Math.min(60000, Math.max(2000, timeoutRaw)) : 15000,
    chatEnabled: true,
    autoFlagProfanity: true,
    maxMessageLength: 400,
    updatedAt: null,
  };
}

let cachedSettings: RuntimeSettings = getDefaultSettings();
let cacheExpiresAt = 0;

export function formatRuntimeSettings(
  doc: Record<string, unknown> & { updatedAt?: Date | string },
): RuntimeSettings {
  const defaults = getDefaultSettings();
  return {
    platformName:
      typeof doc.platformName === "string" && doc.platformName.trim()
        ? doc.platformName
        : defaults.platformName,
    supportEmail:
      typeof doc.supportEmail === "string" && doc.supportEmail.trim()
        ? doc.supportEmail
        : defaults.supportEmail,
    maintenanceMode: Boolean(doc.maintenanceMode),
    allowRegistrations:
      doc.allowRegistrations === undefined ? defaults.allowRegistrations : Boolean(doc.allowRegistrations),
    defaultDemoIntervalMs: Number(doc.defaultDemoIntervalMs ?? defaults.defaultDemoIntervalMs),
    autoAdvanceDemoInnings:
      doc.autoAdvanceDemoInnings === undefined
        ? defaults.autoAdvanceDemoInnings
        : Boolean(doc.autoAdvanceDemoInnings),
    geminiCommentaryEnabled:
      doc.geminiCommentaryEnabled === undefined
        ? defaults.geminiCommentaryEnabled
        : Boolean(doc.geminiCommentaryEnabled),
    geminiAskEnabled:
      doc.geminiAskEnabled === undefined
        ? defaults.geminiAskEnabled
        : Boolean(doc.geminiAskEnabled),
    geminiSummaryEnabled:
      doc.geminiSummaryEnabled === undefined
        ? defaults.geminiSummaryEnabled
        : Boolean(doc.geminiSummaryEnabled),
    geminiModerationEnabled:
      doc.geminiModerationEnabled === undefined
        ? defaults.geminiModerationEnabled
        : Boolean(doc.geminiModerationEnabled),
    elevenLabsVoiceEnabled:
      doc.elevenLabsVoiceEnabled === undefined
        ? defaults.elevenLabsVoiceEnabled
        : Boolean(doc.elevenLabsVoiceEnabled),
    geminiModel:
      typeof doc.geminiModel === "string" && doc.geminiModel.trim()
        ? doc.geminiModel.trim()
        : defaults.geminiModel,
    geminiMaxRetries: Number(doc.geminiMaxRetries ?? defaults.geminiMaxRetries),
    geminiTimeoutMs: Number(doc.geminiTimeoutMs ?? defaults.geminiTimeoutMs),
    chatEnabled: doc.chatEnabled === undefined ? defaults.chatEnabled : Boolean(doc.chatEnabled),
    autoFlagProfanity:
      doc.autoFlagProfanity === undefined ? defaults.autoFlagProfanity : Boolean(doc.autoFlagProfanity),
    maxMessageLength: Number(doc.maxMessageLength ?? defaults.maxMessageLength),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : typeof doc.updatedAt === "string"
          ? doc.updatedAt
          : null,
  };
}

export function setCachedRuntimeSettings(settings: RuntimeSettings): void {
  cachedSettings = settings;
  cacheExpiresAt = Date.now() + CACHE_TTL_MS;
}

export function invalidateRuntimeSettingsCache(): void {
  cacheExpiresAt = 0;
}

// Immediately drop local cache when another backend instance updates global settings
onSettingsInvalidated(() => {
  invalidateRuntimeSettingsCache();
});

export function getCachedRuntimeSettings(): RuntimeSettings {
  return cachedSettings;
}

export async function getRuntimeSettings(): Promise<RuntimeSettings> {
  if (Date.now() < cacheExpiresAt) {
    return cachedSettings;
  }

  if (mongoose.connection.readyState !== 1) {
    return cachedSettings;
  }

  try {
    const doc = await AppSettings.findOne({ key: "global" }).lean();
    if (doc) {
      const formatted = formatRuntimeSettings(
        doc as unknown as Record<string, unknown> & { updatedAt?: Date },
      );
      setCachedRuntimeSettings(formatted);
      return formatted;
    }
    const defaults = getDefaultSettings();
    setCachedRuntimeSettings(defaults);
    return defaults;
  } catch {
    return cachedSettings;
  }
}
