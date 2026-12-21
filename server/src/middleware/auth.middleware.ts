import type { RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";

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

export function signAccessToken(userId: string, role: "fan" | "admin"): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || "7d") as NonNullable<
    jwt.SignOptions["expiresIn"]
  >;
  return jwt.sign({ sub: userId, role }, getJwtSecret(), { expiresIn });
}

export const requireAuth: RequestHandler = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authorization bearer token required." });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: "Authorization bearer token required." });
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
