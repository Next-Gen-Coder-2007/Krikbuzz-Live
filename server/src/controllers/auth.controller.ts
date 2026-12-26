import { randomBytes, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { User, type IUser } from "../models/user.model.js";
import {
  AUTH_COOKIE_NAME,
  revokeAuthToken,
  signAccessToken,
} from "../middleware/auth.middleware.js";
import { getRuntimeSettings } from "../services/settings.service.js";

const signupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
  email: z.string().trim().toLowerCase().email("Invalid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128)
    .regex(/[A-Za-z]/, "Password must include at least one letter.")
    .regex(/\d/, "Password must include at least one number."),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address."),
  password: z.string().min(1, "Password is required.").max(128),
});

function formatUser(user: Pick<IUser, "name" | "email" | "role" | "createdAt"> & { _id: { toString(): string } }) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

const RESERVED_SYSTEM_EMAILS = new Set([
  "demo.fan@krikbuzz.live",
  "demo.admin@krikbuzz.live",
  "demo.admin.preview@krikbuzz.live",
  "simulator@krikbuzz.live",
]);

export const signup: RequestHandler = async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid signup data.",
    });
    return;
  }

  const { name, email, password } = parsed.data;

  if (RESERVED_SYSTEM_EMAILS.has(email)) {
    res.status(403).json({
      error: "This email address is reserved for system accounts.",
    });
    return;
  }

  try {
    const settings = await getRuntimeSettings();
    if (!settings.allowRegistrations) {
      res.status(403).json({
        error: "New user registrations are currently disabled.",
      });
      return;
    }

    const existing = await User.exists({ email });
    if (existing) {
      res.status(409).json({ error: "Email is already registered." });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
    });

    const token = signAccessToken(user._id.toString(), user.role);
    res.status(201).json({
      token,
      user: formatUser(user),
    });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
      res.status(409).json({ error: "Email is already registered." });
      return;
    }
    console.error("Signup error:", err);
    res.status(500).json({ error: "Failed to create account." });
  }
};

export const login: RequestHandler = async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid login data.",
    });
    return;
  }

  const { email, password } = parsed.data;

  try {
    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const token = signAccessToken(user._id.toString(), user.role);
    res.status(200).json({
      token,
      user: formatUser(user),
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Failed to sign in." });
  }
};

export const getMe: RequestHandler = async (_req, res) => {
  try {
    const userId = res.locals.user?.id as string | undefined;
    if (!userId) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }

    const user = await User.findById(userId)
      .select("name email role createdAt")
      .lean();
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.status(200).json({ user: formatUser(user) });
  } catch (err) {
    console.error("Get me error:", err);
    res.status(500).json({ error: "Failed to fetch user profile." });
  }
};

export const logout: RequestHandler = async (req, res) => {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
  const token = bearerToken || cookieToken;
  if (token) {
    await revokeAuthToken(token);
  }
  res.status(200).json({ message: "Logged out successfully." });
};

const demoLoginSchema = z.object({
  role: z.enum(["fan", "admin"]),
  adminKey: z.string().max(256).optional(),
});

function isDemoAdminAuthorized(providedKey: string | undefined): boolean {
  const configuredKey = process.env.DEMO_ADMIN_ACCESS_KEY?.trim();
  if (configuredKey) {
    if (!providedKey) return false;
    const a = Buffer.from(providedKey);
    const b = Buffer.from(configuredKey);
    return a.length === b.length && timingSafeEqual(a, b);
  }
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.ENABLE_DEMO_ADMIN_LOGIN?.trim().toLowerCase() === "true"
  );
}

export const demoLogin: RequestHandler = async (req, res) => {
  const parsed = demoLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Demo role must be 'fan' or 'admin'." });
    return;
  }

  const { role, adminKey } = parsed.data;
  const headerKey =
    typeof req.headers["x-demo-admin-key"] === "string"
      ? req.headers["x-demo-admin-key"].trim()
      : undefined;
  const providedKey = adminKey?.trim() || headerKey;
  const hasFullAdminAccess = role === "admin" && isDemoAdminAuthorized(providedKey);
  const isReadOnlyAdminPreview = role === "admin" && !hasFullAdminAccess;

  // If a user explicitly supplied a wrong key, reject with 403
  if (role === "admin" && providedKey && !hasFullAdminAccess) {
    res.status(403).json({ error: "Invalid admin access key." });
    return;
  }

  const demoEmail =
    role === "fan"
      ? "demo.fan@krikbuzz.live"
      : isReadOnlyAdminPreview
        ? "demo.admin.preview@krikbuzz.live"
        : "demo.admin@krikbuzz.live";
  const demoName =
    role === "fan"
      ? "Demo Fan"
      : isReadOnlyAdminPreview
        ? "Demo Admin (Read-Only)"
        : "Demo Admin";

  try {
    let user = await User.findOne({ email: demoEmail });
    if (!user) {
      const hashedPassword = await bcrypt.hash(randomBytes(24).toString("hex"), 12);
      user = await User.create({
        name: demoName,
        email: demoEmail,
        password: hashedPassword,
        role,
      });
    } else if (user.role !== role) {
      // Never mutate an existing user's role during demo login
      res.status(403).json({ error: "Existing demo account role mismatch." });
      return;
    }

    const token = signAccessToken(user._id.toString(), user.role, {
      readOnly: isReadOnlyAdminPreview,
    });
    res.status(200).json({
      token,
      readOnly: isReadOnlyAdminPreview,
      user: formatUser(user),
    });
  } catch (err) {
    console.error("Demo login error:", err);
    res.status(500).json({ error: "Failed to sign in to demo account." });
  }
};
