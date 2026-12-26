import { createHash } from "node:crypto";
import type { CookieOptions, RequestHandler, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { isRedisTokenRevoked, revokeRedisToken } from "../config/redis.js";
import { User } from "../models/user.model.js";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function getAllowedOrigins(): string[] {
  return process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean)
    : ["http://localhost:5173"];
}

export async function revokeAuthToken(token: string): Promise<void> {
  try {
    const decoded = jwt.decode(token) as JwtPayload | null;
    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = typeof decoded?.exp === "number" ? decoded.exp : nowSec + 3600;
    const ttlSec = Math.max(0, expSec - nowSec);
    if (ttlSec > 0) {
      await revokeRedisToken(hashToken(token), ttlSec);
    }
  } catch {
    // Best-effort revocation; cookie is still cleared on client
  }
}

export const AUTH_COOKIE_NAME = "token";
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthPayload extends JwtPayload {
  sub: string;
  role: "fan" | "admin";
  readOnly?: boolean;
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("JWT_SECRET must be set and at least 16 characters long.");
  }
  return secret;
}

function getCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  };
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...getCookieOptions(),
    maxAge: COOKIE_MAX_AGE_MS,
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, getCookieOptions());
}

export function signAccessToken(
  userId: string,
  role: "fan" | "admin",
  options?: { readOnly?: boolean },
): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || "7d") as NonNullable<
    jwt.SignOptions["expiresIn"]
  >;
  const payload: { sub: string; role: "fan" | "admin"; readOnly?: boolean } = {
    sub: userId,
    role,
  };
  if (options?.readOnly) {
    payload.readOnly = true;
  }
  return jwt.sign(payload, getJwtSecret(), { expiresIn });
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;

  const usedCookie = Boolean(cookieToken && !bearerToken);
  const token = bearerToken || cookieToken;
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  // CSRF defense: in production, verify Origin/Referer for cookie-authenticated mutations
  if (
    usedCookie &&
    process.env.NODE_ENV === "production" &&
    STATE_CHANGING_METHODS.has(req.method.toUpperCase())
  ) {
    const originHeader = req.headers.origin;
    const refererHeader = req.headers.referer;
    const allowed = getAllowedOrigins();
    const requestOrigin =
      typeof originHeader === "string"
        ? originHeader
        : typeof refererHeader === "string"
          ? (() => {
              try {
                return new URL(refererHeader).origin;
              } catch {
                return "";
              }
            })()
          : "";
    if (!requestOrigin || !allowed.includes(requestOrigin)) {
      res.status(403).json({ error: "CSRF protection: invalid request origin." });
      return;
    }
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as AuthPayload;
    if (!decoded.sub || (decoded.role !== "fan" && decoded.role !== "admin")) {
      res.status(401).json({ error: "Invalid token payload." });
      return;
    }
    if (await isRedisTokenRevoked(hashToken(token))) {
      res.status(401).json({ error: "Session has been revoked. Please login again." });
      return;
    }
    res.locals.user = {
      id: decoded.sub,
      role: decoded.role,
      readOnly: decoded.readOnly === true,
    };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token." });
  }
};

export const requireAdmin: RequestHandler = async (req, res, next) => {
  const user = res.locals.user as
    | { id: string; role: "fan" | "admin"; readOnly?: boolean }
    | undefined;
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const dbUser = await User.findById(user.id).select("role").lean();
    if (!dbUser) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (dbUser.role !== "admin") {
      res.status(403).json({ error: "Admin access required." });
      return;
    }
    const method = req.method.toUpperCase();
    if (user.readOnly) {
      const fullPath = `${req.baseUrl || ""}${req.path || ""}`.replace(/\/+$/, "") || "/";
      const isAllowedReadOnlyGet =
        (method === "GET" || method === "HEAD") &&
        (fullPath === "/api/admin" ||
          fullPath === "/api/admin/stats" ||
          fullPath === "/api/simulator/status" ||
          fullPath === "/api/matches" ||
          /^\/api\/matches\/[^/]+$/.test(fullPath) ||
          fullPath === "/api/teams" ||
          /^\/api\/teams\/[^/]+$/.test(fullPath) ||
          fullPath === "/api/players" ||
          /^\/api\/players\/[^/]+$/.test(fullPath));

      if (!isAllowedReadOnlyGet) {
        res.status(403).json({
          error:
            "Read-only demo admin preview cannot access sensitive records or perform write actions.",
        });
        return;
      }
    }
    res.locals.user = { id: user.id, role: dbUser.role, readOnly: user.readOnly === true };
    next();
  } catch (err) {
    console.error("Admin check error:", err);
    res.status(500).json({ error: "Failed to verify admin access." });
  }
};
