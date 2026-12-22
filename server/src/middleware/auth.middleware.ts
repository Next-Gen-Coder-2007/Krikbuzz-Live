import type { CookieOptions, RequestHandler, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { User } from "../models/user.model.js";

export const AUTH_COOKIE_NAME = "token";
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthPayload extends JwtPayload {
  sub: string;
  role: "fan" | "admin";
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

export function signAccessToken(userId: string, role: "fan" | "admin"): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || "7d") as NonNullable<
    jwt.SignOptions["expiresIn"]
  >;
  return jwt.sign({ sub: userId, role }, getJwtSecret(), { expiresIn });
}

export const requireAuth: RequestHandler = (req, res, next) => {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;

  const token = cookieToken || bearerToken;
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as AuthPayload;
    if (!decoded.sub || (decoded.role !== "fan" && decoded.role !== "admin")) {
      res.status(401).json({ error: "Invalid token payload." });
      return;
    }
    res.locals.user = {
      id: decoded.sub,
      role: decoded.role,
    };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token." });
  }
};

export const requireAdmin: RequestHandler = async (_req, res, next) => {
  const user = res.locals.user as { id: string; role: "fan" | "admin" } | undefined;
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
    res.locals.user = { id: user.id, role: dbUser.role };
    next();
  } catch (err) {
    console.error("Admin check error:", err);
    res.status(500).json({ error: "Failed to verify admin access." });
  }
};
