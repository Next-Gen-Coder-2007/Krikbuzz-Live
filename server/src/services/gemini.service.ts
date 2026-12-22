import { GoogleGenAI, Type } from "@google/genai";
import type { CommentaryEventContext, GeminiGenerationResult } from "./commentary.types.js";

const SYSTEM_INSTRUCTION = [
  "You are a concise, professional, broadcast-grade cricket commentator for Krikbuzz Live.",
  "Generate natural, vivid, context-aware commentary strictly grounded in the provided JSON match event.",
  "CRITICAL FACTUAL RULES:",
  "- NEVER invent player statistics, records, injuries, weather, pitch reports, or unprovided events.",
  "- NEVER contradict the runs, extras, boundaryType, or isWicket fields.",
  "- If isWicket is false, never say OUT, wicket, dismissed, or breakthrough.",
  "- If boundaryType is 'none', never call it a FOUR or SIX.",
  "- If boundaryType is 'four', never call it a SIX.",
  "- If boundaryType is 'six', never call it a FOUR.",
  "- Keep commentary to 1-2 crisp sentences (max 240 characters). Avoid clichés repeated verbatim.",
  "- Respond strictly as JSON matching the schema: { \"commentary\": string }.",
].join("\n");

interface GeminiMetrics {
  requests: number;
  successes: number;
  failures: number;
  quotaErrors: number;
  validationRejections: number;
  lastLatencyMs: number | null;
  lastError: string | null;
}

const metrics: GeminiMetrics = {
  requests: 0,
  successes: 0,
  failures: 0,
  quotaErrors: 0,
  validationRejections: 0,
  lastLatencyMs: null,
  lastError: null,
};

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

function getClient(apiKey: string): GoogleGenAI {
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export function isGeminiConfigured(): boolean {
  const enabledFlag = process.env.GEMINI_COMMENTARY_ENABLED?.trim().toLowerCase();
  if (enabledFlag === "false" || enabledFlag === "0") return false;
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getGeminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const maxRetriesRaw = Number.parseInt(process.env.GEMINI_COMMENTARY_MAX_RETRIES || "2", 10);
  const timeoutRaw = Number.parseInt(process.env.GEMINI_COMMENTARY_TIMEOUT_MS || "15000", 10);
  return {
    apiKey,
    model,
    maxRetries: Number.isFinite(maxRetriesRaw) ? Math.min(5, Math.max(0, maxRetriesRaw)) : 2,
    timeoutMs: Number.isFinite(timeoutRaw) ? Math.min(60000, Math.max(2000, timeoutRaw)) : 15000,
  };
}

export function getGeminiMetrics(): GeminiMetrics & { configured: boolean; model: string } {
  const config = getGeminiConfig();
  return {
    ...metrics,
    configured: isGeminiConfigured(),
    model: config.model,
  };
}

function getMatchPhase(ctx: CommentaryEventContext): string {
  if (ctx.format === "TEST") {
    return ctx.inningsNumber === 4 && ctx.target !== null ? "fourth_innings_chase" : "test_innings";
  }
  const over = ctx.over;
  if (ctx.format === "T20") {
    if (over < 6) return "powerplay";
    if (over >= 16) return "death_overs";
    return "middle_overs";
  }
  // ODI
  if (over < 10) return "powerplay";
  if (over >= 40) return "death_overs";
  return "middle_overs";
}

export function buildCommentaryPrompt(ctx: CommentaryEventContext): string {
  const payload = {
    type: ctx.type,
    format: ctx.format,
    phase: getMatchPhase(ctx),
    innings: ctx.inningsNumber,
    overBall: `${ctx.over}.${ctx.ball}`,
    battingTeam: ctx.battingTeam,
    bowlingTeam: ctx.bowlingTeam,
    striker: ctx.striker,
    nonStriker: ctx.nonStriker,
    bowler: ctx.bowler,
    ballEvent: {
      runsOffBat: ctx.runsOffBat,
      totalRuns: ctx.totalRunsOnBall,
      extraType: ctx.extraType,
      extraRuns: ctx.extraRuns,
      boundaryType: ctx.boundaryType,
      isWicket: ctx.isWicket,
      wicketKind: ctx.wicketKind ?? null,
      playerOut: ctx.playerOut ?? null,
      fielder: ctx.fielder ?? null,
    },
    scoreState: {
      score: `${ctx.score}/${ctx.wickets}`,
      overs: ctx.maxOvers ? `${ctx.overs}/${ctx.maxOvers}` : ctx.overs,
      runRate: ctx.runRate,
      target: ctx.target,
      requiredRunRate: ctx.requiredRunRate,
      overCompleted: ctx.overCompleted,
      inningsCompleted: ctx.inningsCompleted,
      endReason: ctx.endReason ?? null,
    },
    recentBalls: ctx.recentBalls.slice(0, 6),
  };

  return JSON.stringify(payload);
}

/**
 * Validates that Gemini's descriptive commentary does not contradict
 * authoritative scoring facts (wickets, boundaries).
 */
export function validateCommentaryFacts(
  text: string,
  ctx: CommentaryEventContext,
): { valid: boolean; reason?: string } {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 10 || trimmed.length > 500) {
    return { valid: false, reason: "Commentary length out of bounds." };
  }

  // Only enforce strict ball-outcome contradictions for delivery-level commentary
  if (ctx.type === "INNINGS_SUMMARY" || ctx.type === "MATCH_RESULT") {
    return { valid: true };
  }

  const lower = trimmed.toLowerCase();

  if (!ctx.isWicket) {
    if (/\b(bowled him|dismissed|takes the wicket|loses a wicket|is out!|given out)\b/i.test(lower)) {
      return { valid: false, reason: "False wicket claim on non-wicket ball." };
    }
  }

  if (ctx.boundaryType === "none" && ctx.runsOffBat < 4) {
    if (/\b(four!|for four|boundary for four|six!|for six|maximum!|over the rope for six)\b/i.test(lower)) {
      return { valid: false, reason: "False boundary claim on non-boundary ball." };
    }
  } else if (ctx.boundaryType === "four") {
    if (/\b(six!|for six|maximum!|into the stands for six)\b/i.test(lower)) {
      return { valid: false, reason: "Claimed six on a four." };
    }
  } else if (ctx.boundaryType === "six") {
    if (/\b(four!|for four|boundary for four)\b/i.test(lower)) {
      return { valid: false, reason: "Claimed four on a six." };
    }
  }

  return { valid: true };
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("503") ||
    msg.includes("500") ||
    msg.includes("timeout") ||
    msg.includes("temporarily unavailable") ||
    msg.includes("econnreset")
  );
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return msg.includes("429") || msg.includes("quota") || msg.includes("resource_exhausted");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateCommentaryWithGemini(
  ctx: CommentaryEventContext,
): Promise<GeminiGenerationResult> {
  const config = getGeminiConfig();
  if (!config.apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const client = getClient(config.apiKey);
  const prompt = buildCommentaryPrompt(ctx);

  let lastErr: unknown;
  for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
    const startMs = performance.now();
    metrics.requests += 1;

    try {
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Gemini request timed out after ${config.timeoutMs}ms.`));
        }, config.timeoutMs);
        timer.unref?.();
      });

      const response = await Promise.race([
        client.models.generateContent({
          model: config.model,
          contents: prompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                commentary: {
                  type: Type.STRING,
                  description: "Concise, factually accurate cricket commentary (1-2 sentences).",
                },
              },
              required: ["commentary"],
            },
            temperature: 0.7,
            maxOutputTokens: 160,
          },
        }),
        timeoutPromise,
      ]);

      metrics.lastLatencyMs = Math.round(performance.now() - startMs);
      const rawText = response.text?.trim();
      if (!rawText) {
        throw new Error("Empty response from Gemini.");
      }

      const parsed = JSON.parse(rawText) as { commentary?: unknown };
      if (typeof parsed.commentary !== "string") {
        throw new Error("Gemini response missing string 'commentary' field.");
      }

      const validation = validateCommentaryFacts(parsed.commentary, ctx);
      if (!validation.valid) {
        metrics.validationRejections += 1;
        throw new Error(`Factual validation failed: ${validation.reason}`);
      }

      metrics.successes += 1;
      metrics.lastError = null;
      return {
        commentary: parsed.commentary.trim(),
        model: config.model,
      };
    } catch (err) {
      lastErr = err;
      metrics.failures += 1;
      if (isQuotaError(err)) metrics.quotaErrors += 1;
      metrics.lastError = err instanceof Error ? err.message.slice(0, 200) : "Unknown Gemini error";

      const retryable = isRetryableError(err);
      if (!retryable || attempt >= config.maxRetries) {
        break;
      }
      await sleep(500 * 2 ** attempt);
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("Gemini commentary generation failed.");
}
