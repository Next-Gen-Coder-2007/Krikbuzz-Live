import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  CHAT_MESSAGE_STATUSES,
  ChatMessage,
} from "../models/chatMessage.model.js";
import { User } from "../models/user.model.js";
import { resolveMatchIdOrDemo } from "../services/demoSimulator.service.js";
import { moderateChatMessageWithGemini } from "../services/gemini.service.js";
import { broadcastChatMessage } from "../websocket/matchSocket.js";
import { checkRedisChatRateLimit, isRedisConfigured } from "../config/redis.js";
import { getRuntimeSettings } from "../services/settings.service.js";

// Per-user + per-match sliding-window rate limiter: max 5 messages per 10 seconds
// (Use Redis INCR/EXPIRE or sorted set when scaling to multiple backend instances)
const CHAT_RATE_LIMIT_MAX = 5;
const CHAT_RATE_LIMIT_WINDOW_MS = 10_000;
const chatRateBuckets = new Map<string, number[]>();

function checkChatRateLimit(userId: string, matchKey: string): { allowed: boolean; retryAfterSeconds: number } {
  const key = `${userId}:${matchKey}`;
  const now = Date.now();
  const windowStart = now - CHAT_RATE_LIMIT_WINDOW_MS;
  const recent = (chatRateBuckets.get(key) ?? []).filter((ts) => ts > windowStart);

  if (recent.length >= CHAT_RATE_LIMIT_MAX) {
    const oldest = recent[0]!;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + CHAT_RATE_LIMIT_WINDOW_MS - now) / 1000));
    chatRateBuckets.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  chatRateBuckets.set(key, recent);

  // Light opportunistic cleanup so the map stays bounded
  if (chatRateBuckets.size > 5000) {
    for (const [k, timestamps] of chatRateBuckets.entries()) {
      const alive = timestamps.filter((ts) => ts > windowStart);
      if (alive.length === 0) chatRateBuckets.delete(k);
      else chatRateBuckets.set(k, alive);
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

const listQuerySchema = z.object({
  status: z.enum(["all", ...CHAT_MESSAGE_STATUSES]).optional().default("all"),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
});

const updateStatusSchema = z.object({
  status: z.enum(CHAT_MESSAGE_STATUSES),
  flaggedReason: z.string().trim().max(200).nullable().optional(),
});

const createMessageSchema = z
  .object({
    matchId: z.string().trim().optional(),
    message: z.string().trim().min(1).max(1000).optional(),
    text: z.string().trim().min(1).max(1000).optional(),
  })
  .refine((d) => Boolean(d.message || d.text), {
    message: "Message text cannot be empty.",
  })
  .transform((d) => ({
    matchId: d.matchId,
    message: (d.text ?? d.message)!,
  }));

const matchChatListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

const matchChatPostSchema = z
  .object({
    message: z.string().trim().min(1).max(1000).optional(),
    text: z.string().trim().min(1).max(1000).optional(),
  })
  .refine((d) => Boolean(d.message || d.text), {
    message: "Message text cannot be empty.",
  })
  .transform((d) => ({
    message: (d.text ?? d.message)!,
  }));

async function handleModeratedChatPost(
  res: Parameters<RequestHandler>[1],
  user: { id: string; role: "fan" | "admin"; name?: string },
  matchObjectId: mongoose.Types.ObjectId | null,
  messageText: string,
): Promise<void> {
  const matchKey = matchObjectId ? matchObjectId.toString() : "global";

  // 0. Enforce live chat settings from Admin Settings
  const settings = await getRuntimeSettings();
  if (!settings.chatEnabled && user.role !== "admin") {
    res.status(403).json({
      error: "Live chat is currently disabled by an administrator.",
    });
    return;
  }
  if (messageText.length > settings.maxMessageLength) {
    res.status(400).json({
      error: `Message exceeds the maximum allowed length of ${settings.maxMessageLength} characters.`,
    });
    return;
  }

  // 1. Per-user & per-match sliding-window rate limit (5 messages per 10 seconds).
  // When REDIS_URL is configured but unavailable, fail closed with 503 rather than falling back
  // to an instance-local limiter that can be bypassed across multiple backend instances.
  const redisRate = await checkRedisChatRateLimit(
    user.id,
    matchKey,
    CHAT_RATE_LIMIT_MAX,
    CHAT_RATE_LIMIT_WINDOW_MS,
  );
  if (redisRate === null && isRedisConfigured()) {
    res.status(503).json({
      error: "Chat rate limiter is temporarily unavailable. Please retry shortly.",
    });
    return;
  }
  const rate = redisRate ?? checkChatRateLimit(user.id, matchKey);
  if (!rate.allowed) {
    res.setHeader("Retry-After", String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Rate limit exceeded: max ${CHAT_RATE_LIMIT_MAX} messages per 10 seconds. Try again in ${rate.retryAfterSeconds}s.`,
    });
    return;
  }

  // 2. Gemini content moderation when auto-flagging is enabled (NEVER broadcast before passing moderation)
  const moderation = settings.autoFlagProfanity
    ? await moderateChatMessageWithGemini(messageText)
    : { allowed: true, reason: null, moderatedBy: "disabled" as const };

  const dbUser = await User.findById(user.id).select("name").lean();
  const userName = dbUser?.name || user.name || (user.role === "admin" ? "Admin" : "Fan");

  if (!moderation.allowed) {
    // Store as hidden for admin audit log; never publish or broadcast to fans
    await ChatMessage.create({
      matchId: matchObjectId,
      userId: new mongoose.Types.ObjectId(user.id),
      userName,
      userRole: user.role,
      message: messageText,
      status: "hidden",
      flaggedReason: moderation.reason || "Flagged as abusive by moderation.",
    });

    res.status(422).json({
      error: moderation.reason || "Message rejected by content moderation.",
      moderatedBy: moderation.moderatedBy,
    });
    return;
  }

  // 3. Persist allowed message & broadcast over WebSocket
  const created = await ChatMessage.create({
    matchId: matchObjectId,
    userId: new mongoose.Types.ObjectId(user.id),
    userName,
    userRole: user.role,
    message: messageText,
    status: "visible",
  });

  const payload = {
    id: created._id.toString(),
    matchId: matchObjectId ? matchObjectId.toString() : null,
    userId: created.userId.toString(),
    userName: created.userName,
    userRole: created.userRole,
    message: created.message,
    status: created.status,
    createdAt: created.createdAt.toISOString(),
  };

  if (matchObjectId) {
    broadcastChatMessage(matchObjectId.toString(), payload);
  }

  res.status(201).json({
    message: payload,
    moderatedBy: moderation.moderatedBy,
  });
}

export const listMatchChat: RequestHandler = async (req, res) => {
  const rawMatchId = typeof req.params.matchId === "string" ? req.params.matchId.trim() : "";
  if (!rawMatchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const parsed = matchChatListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid query." });
    return;
  }

  try {
    const resolvedMatchId = await resolveMatchIdOrDemo(rawMatchId);
    if (!mongoose.Types.ObjectId.isValid(resolvedMatchId)) {
      res.status(400).json({ error: "Invalid match ID." });
      return;
    }

    const docs = await ChatMessage.find({
      matchId: new mongoose.Types.ObjectId(resolvedMatchId),
      status: "visible",
    })
      .sort({ createdAt: -1 })
      .limit(parsed.data.limit)
      .lean();

    res.status(200).json({
      messages: docs.reverse().map((m) => ({
        id: m._id.toString(),
        matchId: m.matchId ? m.matchId.toString() : null,
        userId: m.userId.toString(),
        userName: m.userName,
        userRole: m.userRole,
        message: m.message,
        status: m.status,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("Failed to fetch match chat:", err);
    res.status(500).json({ error: "Failed to load match chat." });
  }
};

export const postMatchChat: RequestHandler = async (req, res) => {
  const user = res.locals.user as { id: string; role: "fan" | "admin"; name?: string } | undefined;
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const rawMatchId = typeof req.params.matchId === "string" ? req.params.matchId.trim() : "";
  if (!rawMatchId) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const parsed = matchChatPostSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid message." });
    return;
  }

  try {
    const resolvedMatchId = await resolveMatchIdOrDemo(rawMatchId);
    if (!mongoose.Types.ObjectId.isValid(resolvedMatchId)) {
      res.status(400).json({ error: "Invalid match ID." });
      return;
    }

    await handleModeratedChatPost(
      res,
      user,
      new mongoose.Types.ObjectId(resolvedMatchId),
      parsed.data.message,
    );
  } catch (err) {
    console.error("Failed to post match chat message:", err);
    res.status(500).json({ error: "Failed to post message." });
  }
};

export const listModerationMessages: RequestHandler = async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid query." });
    return;
  }

  const { status, search, page, limit } = parsed.data;
  const filter: Record<string, unknown> = {};
  if (status !== "all") filter.status = status;
  if (search) {
    filter.$or = [
      { message: { $regex: search, $options: "i" } },
      { userName: { $regex: search, $options: "i" } },
    ];
  }

  try {
    const skip = (page - 1) * limit;
    const [total, messages, totalAll, visibleCount, flaggedCount, hiddenCount] =
      await Promise.all([
        ChatMessage.countDocuments(filter),
        ChatMessage.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .populate("matchId", "title format")
          .lean(),
        ChatMessage.countDocuments(),
        ChatMessage.countDocuments({ status: "visible" }),
        ChatMessage.countDocuments({ status: "flagged" }),
        ChatMessage.countDocuments({ status: "hidden" }),
      ]);

    res.status(200).json({
      messages: messages.map((m) => ({
        id: m._id.toString(),
        match: m.matchId
          ? {
              id: (m.matchId as { _id: mongoose.Types.ObjectId })._id.toString(),
              title: (m.matchId as unknown as { title?: string }).title ?? "Match",
              format: (m.matchId as unknown as { format?: string }).format ?? "",
            }
          : null,
        userId: m.userId.toString(),
        userName: m.userName,
        userRole: m.userRole,
        message: m.message,
        status: m.status,
        flaggedReason: m.flaggedReason ?? null,
        moderatedAt: m.moderatedAt ? m.moderatedAt.toISOString() : null,
        createdAt: m.createdAt.toISOString(),
      })),
      counts: {
        total: totalAll,
        visible: visibleCount,
        flagged: flaggedCount,
        hidden: hiddenCount,
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    console.error("Failed to list moderation messages:", err);
    res.status(500).json({ error: "Failed to load chat moderation messages." });
  }
};

export const createChatMessage: RequestHandler = async (req, res) => {
  const user = res.locals.user as { id: string; role: "fan" | "admin"; name?: string } | undefined;
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const parsed = createMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid message." });
    return;
  }

  try {
    let matchObjectId: mongoose.Types.ObjectId | null = null;
    if (parsed.data.matchId) {
      const resolved = await resolveMatchIdOrDemo(parsed.data.matchId);
      if (mongoose.Types.ObjectId.isValid(resolved)) {
        matchObjectId = new mongoose.Types.ObjectId(resolved);
      }
    }

    await handleModeratedChatPost(res, user, matchObjectId, parsed.data.message);
  } catch (err) {
    console.error("Failed to create chat message:", err);
    res.status(500).json({ error: "Failed to post message." });
  }
};

export const updateModerationMessage: RequestHandler = async (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: "Invalid message ID." });
    return;
  }

  const parsed = updateStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." });
    return;
  }

  const adminId = res.locals.user?.id as string | undefined;

  try {
    const updated = await ChatMessage.findByIdAndUpdate(
      id,
      {
        $set: {
          status: parsed.data.status,
          flaggedReason:
            parsed.data.status === "visible" ? null : parsed.data.flaggedReason ?? null,
          moderatedBy: adminId ? new mongoose.Types.ObjectId(adminId) : null,
          moderatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    ).lean();

    if (!updated) {
      res.status(404).json({ error: "Message not found." });
      return;
    }

    res.status(200).json({
      id: updated._id.toString(),
      status: updated.status,
      flaggedReason: updated.flaggedReason ?? null,
      moderatedAt: updated.moderatedAt ? updated.moderatedAt.toISOString() : null,
    });
  } catch (err) {
    console.error("Failed to update moderation message:", err);
    res.status(500).json({ error: "Failed to update message status." });
  }
};

export const deleteModerationMessage: RequestHandler = async (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: "Invalid message ID." });
    return;
  }

  try {
    const deleted = await ChatMessage.findByIdAndDelete(id).lean();
    if (!deleted) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    res.status(200).json({ message: "Chat message deleted." });
  } catch (err) {
    console.error("Failed to delete moderation message:", err);
    res.status(500).json({ error: "Failed to delete message." });
  }
};
