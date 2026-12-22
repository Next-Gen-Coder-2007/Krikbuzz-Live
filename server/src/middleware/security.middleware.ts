import type { ErrorRequestHandler, RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down and try again shortly." },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many authentication attempts. Please try again later." },
});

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
