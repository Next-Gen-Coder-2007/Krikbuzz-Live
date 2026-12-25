import type { ErrorRequestHandler, RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { checkRedisGenericRateLimit } from "../config/redis.js";

const API_WINDOW_MS = 60 * 1000;
const API_MAX_REQUESTS = 300;
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_MAX_FAILED_ATTEMPTS = 20;

const apiMemoryFallback = rateLimit({
  windowMs: API_WINDOW_MS,
  limit: API_MAX_REQUESTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down and try again shortly." },
});

const authMemoryFallback = rateLimit({
  windowMs: AUTH_WINDOW_MS,
  limit: AUTH_MAX_FAILED_ATTEMPTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many authentication attempts. Please try again later." },
});

/**
 * Distributed API rate limiter (300 req/min per IP via Redis Lua; falls back to memory when Redis is unavailable).
 */
export const apiRateLimiter: RequestHandler = async (req, res, next) => {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const redisRes = await checkRedisGenericRateLimit(
    `krikbuzz:rl:api:${ip}`,
    API_MAX_REQUESTS,
    API_WINDOW_MS,
  );
  if (redisRes === null) {
    apiMemoryFallback(req, res, next);
    return;
  }
  if (!redisRes.allowed) {
    res.setHeader("Retry-After", String(redisRes.retryAfterSeconds));
    res.status(429).json({ error: "Too many requests. Please slow down and try again shortly." });
    return;
  }
  next();
};

/**
 * Distributed auth rate limiter (20 attempts / 15 min per IP + normalized email via Redis Lua;
 * falls back to memory store when Redis is unavailable).
 */
export const authRateLimiter: RequestHandler = async (req, res, next) => {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const rawEmail =
    req.body && typeof req.body === "object" && typeof (req.body as Record<string, unknown>).email === "string"
      ? ((req.body as Record<string, unknown>).email as string).trim().toLowerCase()
      : "";
  const identity = rawEmail ? `${ip}:${rawEmail}` : ip;
  const key = `krikbuzz:rl:auth:${identity}`;

  const redisRes = await checkRedisGenericRateLimit(key, AUTH_MAX_FAILED_ATTEMPTS, AUTH_WINDOW_MS);
  if (redisRes === null) {
    authMemoryFallback(req, res, next);
    return;
  }
  if (!redisRes.allowed) {
    res.setHeader("Retry-After", String(redisRes.retryAfterSeconds));
    res.status(429).json({ error: "Too many authentication attempts. Please try again later." });
    return;
  }

  next();
};

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  if (value !== null && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (key.startsWith("$") || key.includes(".") || DANGEROUS_KEYS.has(key)) {
        continue;
      }
      clean[key] = sanitizeValue(val);
    }
    return clean;
  }
  return value;
}

export const sanitizeRequest: RequestHandler = (req, res, next) => {
  if (req.body && typeof req.body === "object") {
    req.body = sanitizeValue(req.body);
  }
  // Express 5 exposes req.query as a read-only getter, so reject dangerous top-level query keys
  const query = req.query as Record<string, unknown> | undefined;
  if (query && typeof query === "object") {
    for (const key of Object.keys(query)) {
      if (key.startsWith("$") || key.includes(".") || DANGEROUS_KEYS.has(key)) {
        res.status(400).json({ error: "Invalid query parameter." });
        return;
      }
    }
  }
  next();
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) return;

  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ error: "Malformed JSON request body." });
    return;
  }

  const isProd = process.env.NODE_ENV === "production";
  console.error("Unhandled server error:", err instanceof Error ? err.message : "Unknown error");

  res.status(500).json({
    error: isProd ? "Internal server error." : err instanceof Error ? err.message : "Internal server error.",
  });
};
