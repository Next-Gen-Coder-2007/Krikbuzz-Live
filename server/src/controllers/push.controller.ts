import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { PushSubscription } from "../models/pushSubscription.model.js";
import { getVapidPublicKey } from "../services/push.service.js";

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url().max(2048),
    keys: z.object({
      p256dh: z.string().min(1).max(512),
      auth: z.string().min(1).max(256),
    }),
  }),
  matchId: z.string().trim().optional(),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url().max(2048),
});

export const getPushPublicKey: RequestHandler = (_req, res) => {
  res.status(200).json({
    enabled: true,
    publicKey: getVapidPublicKey(),
  });
};

export const subscribePush: RequestHandler = async (req, res) => {
  const userId = res.locals.user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const parsed = subscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid push subscription." });
    return;
  }

  const matchObjectId =
    parsed.data.matchId && mongoose.Types.ObjectId.isValid(parsed.data.matchId)
      ? new mongoose.Types.ObjectId(parsed.data.matchId)
      : null;

  try {
    await PushSubscription.findOneAndUpdate(
      { endpoint: parsed.data.subscription.endpoint },
      {
        $set: {
          userId: new mongoose.Types.ObjectId(userId),
          endpoint: parsed.data.subscription.endpoint,
          keys: parsed.data.subscription.keys,
          matchId: matchObjectId,
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    res.status(201).json({ subscribed: true });
  } catch (err) {
    console.error("Failed to store push subscription:", err);
    res.status(500).json({ error: "Failed to save push subscription." });
  }
};

export const unsubscribePush: RequestHandler = async (req, res) => {
  const userId = res.locals.user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const parsed = unsubscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid endpoint." });
    return;
  }

  try {
    await PushSubscription.deleteOne({
      endpoint: parsed.data.endpoint,
      userId: new mongoose.Types.ObjectId(userId),
    });
    res.status(200).json({ subscribed: false });
  } catch (err) {
    console.error("Failed to remove push subscription:", err);
    res.status(500).json({ error: "Failed to remove push subscription." });
  }
};
