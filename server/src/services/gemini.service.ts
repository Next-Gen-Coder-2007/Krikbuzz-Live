import { GoogleGenAI, Type } from "@google/genai";
import type { CommentaryEventContext, GeminiGenerationResult } from "./commentary.types.js";
import { getCachedRuntimeSettings } from "./settings.service.js";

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

export type GeminiFeature = "commentary" | "ask" | "summary" | "moderation";

export function isGeminiFeatureConfigured(feature: GeminiFeature): boolean {
  const settings = getCachedRuntimeSettings();
  const flag =
    feature === "commentary"
      ? settings.geminiCommentaryEnabled
      : feature === "ask"
        ? settings.geminiAskEnabled
        : feature === "summary"
          ? settings.geminiSummaryEnabled
          : settings.geminiModerationEnabled;
  if (!flag) return false;
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function isGeminiConfigured(): boolean {
  return isGeminiFeatureConfigured("commentary");
}

export function getGeminiConfig() {
  const settings = getCachedRuntimeSettings();
  const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const model = settings.geminiModel?.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const maxRetries = Number.isFinite(settings.geminiMaxRetries)
    ? Math.min(5, Math.max(0, settings.geminiMaxRetries))
    : 2;
  const timeoutMs = Number.isFinite(settings.geminiTimeoutMs)
    ? Math.min(60000, Math.max(2000, settings.geminiTimeoutMs))
    : 15000;
  return {
    apiKey,
    model,
    maxRetries,
    timeoutMs,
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

const MODERATION_INSTRUCTION = [
  "You are a strict live cricket fan-chat content moderator.",
  "Decide whether the user message is safe to publish in a public sports chat.",
  "Block messages containing hate speech, slurs, harassment, threats, explicit sexual content, severe profanity, scams, or spam.",
  "Allow normal cricket banter, excitement, cheering, criticism of play/umpiring, and emojis.",
  "Respond strictly as JSON: { \"allowed\": boolean, \"reason\": string }.",
].join("\n");

const ABUSIVE_FALLBACK_PATTERNS: RegExp[] = [
  /\b(fuck|fucking|motherfucker|bitch|asshole|bastard|dickhead|slut|whore|cunt|shithead|bullshit)\b/i,
  /\b(kill yourself|kys|i will kill you|die bitch|rape)\b/i,
  /\b(nigger|nigga|faggot|retard)\b/i,
  /(https?:\/\/\S+\s*){3,}/i,
];

const COMPACT_OBFUSCATED_PATTERNS: RegExp[] = [
  /(motherfucker|fuck|bitch|asshole|bastard|dickhead|nigger|nigga|faggot|retard)/i,
];

function normalizeForModeration(text: string): string {
  return text
    .toLowerCase()
    .replace(/[0]/g, "o")
    .replace(/[1!|]/g, "i")
    .replace(/[3]/g, "e")
    .replace(/[4@]/g, "a")
    .replace(/[5$]/g, "s")
    .replace(/[7]/g, "t")
    .replace(/[*._\-]+/g, "")
    .replace(/([a-z])\1{2,}/g, "$1");
}

function fallbackModerate(text: string): { allowed: boolean; reason: string | null } {
  const normalized = normalizeForModeration(text);
  for (const pattern of ABUSIVE_FALLBACK_PATTERNS) {
    if (pattern.test(text) || pattern.test(normalized)) {
      return { allowed: false, reason: "Message violates community guidelines." };
    }
  }
  const compact = normalized.replace(/\s+/g, "");
  for (const pattern of COMPACT_OBFUSCATED_PATTERNS) {
    if (pattern.test(compact)) {
      return { allowed: false, reason: "Message violates community guidelines." };
    }
  }
  return { allowed: true, reason: null };
}

export async function moderateChatMessageWithGemini(
  text: string,
): Promise<{ allowed: boolean; reason: string | null; moderatedBy: "gemini" | "fallback" }> {
  const config = getGeminiConfig();
  if (!config.apiKey || !isGeminiFeatureConfigured("moderation")) {
    return { ...fallbackModerate(text), moderatedBy: "fallback" };
  }

  const client = getClient(config.apiKey);
  const timeoutMs = Math.min(config.timeoutMs, 8000);

  try {
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Gemini moderation timed out after ${timeoutMs}ms.`));
      }, timeoutMs);
      timer.unref?.();
    });

    const response = await Promise.race([
      client.models.generateContent({
        model: config.model,
        contents: JSON.stringify({ message: text }),
        config: {
          systemInstruction: MODERATION_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              allowed: {
                type: Type.BOOLEAN,
                description: "True if message is safe to publish, false if abusive/inappropriate.",
              },
              reason: {
                type: Type.STRING,
                description: "Brief reason if blocked, or empty string if allowed.",
              },
            },
            required: ["allowed", "reason"],
          },
          temperature: 0,
          maxOutputTokens: 80,
        },
      }),
      timeoutPromise,
    ]);

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error("Empty moderation response.");
    }

    const parsed = JSON.parse(rawText) as { allowed?: unknown; reason?: unknown };
    if (typeof parsed.allowed !== "boolean") {
      throw new Error("Invalid moderation response schema.");
    }

    // Even if Gemini allows, double-check hard fallback slurs/threats
    if (parsed.allowed) {
      const check = fallbackModerate(text);
      if (!check.allowed) {
        return { ...check, moderatedBy: "fallback" };
      }
      return { allowed: true, reason: null, moderatedBy: "gemini" };
    }

    const reason =
      typeof parsed.reason === "string" && parsed.reason.trim()
        ? parsed.reason.trim().slice(0, 180)
        : "Message flagged as inappropriate.";
    return { allowed: false, reason, moderatedBy: "gemini" };
  } catch (err) {
    console.warn(
      "Gemini chat moderation fallback:",
      err instanceof Error ? err.message : "Unknown error",
    );
    return { ...fallbackModerate(text), moderatedBy: "fallback" };
  }
}

const ASK_MATCH_INSTRUCTION = [
  "You are Krikbuzz Live's grounded cricket statistics assistant.",
  "Convert ONLY the verified JSON match facts into a single crisp, natural sentence answering the user's question.",
  "STRICT ANTI-HALLUCINATION RULES:",
  "- NEVER invent player names, numbers, records, injuries, weather, or events not present in the facts JSON.",
  "- NEVER change any number from the facts JSON.",
  "- If the facts JSON does not contain enough information to answer the question, respond exactly with: \"I cannot determine that from the available match data.\"",
  "- Respond strictly as JSON: { \"answer\": string }.",
].join("\n");

export function extractAllowedNumbers(value: unknown, out = new Set<number>()): Set<number> {
  if (typeof value === "number" && Number.isFinite(value)) {
    out.add(value);
    out.add(Number(value.toFixed(2)));
    out.add(Number(value.toFixed(1)));
  } else if (typeof value === "string") {
    const matches = value.match(/\d+(?:\.\d+)?/g);
    if (matches) {
      for (const m of matches) {
        const n = Number(m);
        if (Number.isFinite(n)) out.add(n);
      }
    }
  } else if (Array.isArray(value)) {
    for (const item of value) extractAllowedNumbers(item, out);
  } else if (value !== null && typeof value === "object") {
    for (const v of Object.values(value)) extractAllowedNumbers(v, out);
  }
  return out;
}

/**
 * Rejects any Gemini Ask-the-Match answer containing numerical claims
 * not grounded in the verified match facts JSON.
 */
export function validateAnswerNumbers(
  answer: string,
  facts: Record<string, unknown>,
): boolean {
  const allowed = extractAllowedNumbers(facts);
  const claimed = answer.match(/\d+(?:\.\d+)?/g);
  if (!claimed) return true;

  for (const token of claimed) {
    const num = Number(token);
    if (!Number.isFinite(num)) continue;
    let supported = false;
    for (const ok of allowed) {
      if (Math.abs(num - ok) < 0.015) {
        supported = true;
        break;
      }
    }
    if (!supported) return false;
  }
  return true;
}

export async function answerWithVerifiedFactsGemini(
  question: string,
  facts: Record<string, unknown>,
  fallbackAnswer: string,
): Promise<{ answer: string; generatedBy: "gemini" | "fallback" }> {
  const config = getGeminiConfig();
  if (!config.apiKey || !isGeminiFeatureConfigured("ask")) {
    return { answer: fallbackAnswer, generatedBy: "fallback" };
  }

  const client = getClient(config.apiKey);
  const timeoutMs = Math.min(config.timeoutMs, 10000);

  try {
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Gemini ask-match timed out after ${timeoutMs}ms.`));
      }, timeoutMs);
      timer.unref?.();
    });

    const response = await Promise.race([
      client.models.generateContent({
        model: config.model,
        contents: JSON.stringify({ question, verifiedFacts: facts }),
        config: {
          systemInstruction: ASK_MATCH_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: {
                type: Type.STRING,
                description: "Natural, factually grounded answer based strictly on verifiedFacts.",
              },
            },
            required: ["answer"],
          },
          temperature: 0.2,
          maxOutputTokens: 120,
        },
      }),
      timeoutPromise,
    ]);

    const rawText = response.text?.trim();
    if (!rawText) throw new Error("Empty ask-match response.");

    const parsed = JSON.parse(rawText) as { answer?: unknown };
    if (typeof parsed.answer !== "string" || !parsed.answer.trim()) {
      throw new Error("Invalid ask-match response schema.");
    }

    const candidate = parsed.answer.trim().slice(0, 400);
    if (!validateAnswerNumbers(candidate, facts)) {
      metrics.validationRejections += 1;
      console.warn("Gemini ask-match rejected: unsupported numerical claim.");
      return { answer: fallbackAnswer, generatedBy: "fallback" };
    }

    return {
      answer: candidate,
      generatedBy: "gemini",
    };
  } catch (err) {
    console.warn(
      "Gemini ask-match fallback:",
      err instanceof Error ? err.message : "Unknown error",
    );
    return { answer: fallbackAnswer, generatedBy: "fallback" };
  }
}

const INNINGS_SUMMARY_INSTRUCTION = [
  "You are a broadcast cricket analyst writing a concise innings summary for Krikbuzz Live.",
  "Use ONLY the verified JSON innings facts provided.",
  "Return strictly as JSON: { \"summary\": string, \"highlights\": [string, string, string] }.",
  "RULES:",
  "- 'summary': 1-2 crisp sentences covering the score, overs, run rate, and pacing.",
  "- 'highlights': EXACTLY 3 short bullet strings (max 110 chars each) highlighting top batter, best bowler, and key scoring/extras/wicket fact.",
  "- NEVER invent numbers, player names, records, or events not in the JSON.",
].join("\n");

export async function generateInningsSummaryWithGemini(
  facts: Record<string, unknown>,
  fallback: { summary: string; highlights: [string, string, string] },
): Promise<{
  summary: string;
  highlights: [string, string, string];
  generatedBy: "gemini" | "fallback";
}> {
  const config = getGeminiConfig();
  if (!config.apiKey || !isGeminiFeatureConfigured("summary")) {
    return { ...fallback, generatedBy: "fallback" };
  }

  const client = getClient(config.apiKey);
  const timeoutMs = Math.min(config.timeoutMs, 12000);

  try {
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Gemini innings summary timed out after ${timeoutMs}ms.`));
      }, timeoutMs);
      timer.unref?.();
    });

    const response = await Promise.race([
      client.models.generateContent({
        model: config.model,
        contents: JSON.stringify(facts),
        config: {
          systemInstruction: INNINGS_SUMMARY_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              highlights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ["summary", "highlights"],
          },
          temperature: 0.35,
          maxOutputTokens: 260,
        },
      }),
      timeoutPromise,
    ]);

    const rawText = response.text?.trim();
    if (!rawText) throw new Error("Empty innings summary response.");

    const parsed = JSON.parse(rawText) as { summary?: unknown; highlights?: unknown };
    if (
      typeof parsed.summary !== "string" ||
      !parsed.summary.trim() ||
      !Array.isArray(parsed.highlights) ||
      parsed.highlights.length !== 3 ||
      !parsed.highlights.every((h) => typeof h === "string" && h.trim().length > 0)
    ) {
      throw new Error("Invalid innings summary schema.");
    }

    const summary = parsed.summary.trim().slice(0, 360);
    const highlights = (parsed.highlights as string[]).map((h) => h.trim().slice(0, 140)) as [
      string,
      string,
      string,
    ];

    // Programmatically guard every numerical claim against verified facts
    if (
      !validateAnswerNumbers(summary, facts) ||
      highlights.some((h) => !validateAnswerNumbers(h, facts))
    ) {
      metrics.validationRejections += 1;
      console.warn("Gemini innings summary rejected: unsupported numerical claim.");
      return { ...fallback, generatedBy: "fallback" };
    }

    return { summary, highlights, generatedBy: "gemini" };
  } catch (err) {
    console.warn(
      "Gemini innings summary fallback:",
      err instanceof Error ? err.message : "Unknown error",
    );
    return { ...fallback, generatedBy: "fallback" };
  }
}
