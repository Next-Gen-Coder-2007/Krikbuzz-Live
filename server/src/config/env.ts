export interface AppEnv {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  mongodbUri: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigins: string[];
  geminiApiKey: string | null;
  geminiModel: string;
  geminiCommentaryEnabled: boolean;
  geminiMaxRetries: number;
  geminiTimeoutMs: number;
  geminiMaxConcurrency: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(max, parsed);
}

export function loadEnv(): AppEnv {
  const nodeEnv = process.env.NODE_ENV || "development";
  const isProduction = nodeEnv === "production";
  const mongodbUri = process.env.MONGODB_URI?.trim();
  const jwtSecret = process.env.JWT_SECRET?.trim();

  if (!mongodbUri) {
    throw new Error("MONGODB_URI environment variable is required.");
  }
  if (!jwtSecret || jwtSecret.length < 16) {
    throw new Error("JWT_SECRET must be set and at least 16 characters long.");
  }

  const redisUrl = process.env.REDIS_URL?.trim();
  const instanceCount = parsePositiveInt(process.env.INSTANCE_COUNT, 1, 1, 1000);
  const requireRedisFlag = process.env.REQUIRE_REDIS?.trim().toLowerCase();
  const requireRedis =
    requireRedisFlag === "true" ||
    requireRedisFlag === "1" ||
    (isProduction && requireRedisFlag !== "false") ||
    instanceCount > 1;
  if (requireRedis && !redisUrl) {
    throw new Error(
      "REDIS_URL is required in production and multi-instance deployments (set REQUIRE_REDIS=false only for single-instance testing).",
    );
  }

  const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    : ["http://localhost:5173"];

  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || null;
  const geminiEnabledFlag = process.env.GEMINI_COMMENTARY_ENABLED?.trim().toLowerCase();
  const geminiCommentaryEnabled =
    geminiEnabledFlag === "false" || geminiEnabledFlag === "0" ? false : true;

  return {
    nodeEnv,
    isProduction,
    port: parsePositiveInt(process.env.PORT, 5000, 1, 65535),
    mongodbUri,
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN?.trim() || "7d",
    corsOrigins,
    geminiApiKey,
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    geminiCommentaryEnabled,
    geminiMaxRetries: parsePositiveInt(process.env.GEMINI_COMMENTARY_MAX_RETRIES, 2, 0, 5),
    geminiTimeoutMs: parsePositiveInt(process.env.GEMINI_COMMENTARY_TIMEOUT_MS, 15000, 2000, 60000),
    geminiMaxConcurrency: parsePositiveInt(process.env.GEMINI_COMMENTARY_CONCURRENCY, 2, 1, 8),
  };
}
