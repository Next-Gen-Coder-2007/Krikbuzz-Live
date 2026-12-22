import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  CHAT_MESSAGE_STATUSES,
  ChatMessage,
} from "../models/chatMessage.model.js";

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

const createMessageSchema = z.object({
  matchId: z.string().trim().optional(),
  message: z.string().trim().min(1, "Message cannot be empty.").max(400),
});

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

  const matchId =
    parsed.data.matchId && mongoose.Types.ObjectId.isValid(parsed.data.matchId)
      ? new mongoose.Types.ObjectId(parsed.data.matchId)
      : null;

  try {
    const created = await ChatMessage.create({
      matchId,
      userId: new mongoose.Types.ObjectId(user.id),
      userName: user.name || (user.role === "admin" ? "Admin" : "Fan"),
      userRole: user.role,
      message: parsed.data.message,
      status: "visible",
    });

    res.status(201).json({
      message: {
        id: created._id.toString(),
        message: created.message,
        status: created.status,
        createdAt: created.createdAt.toISOString(),
      },
    });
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
