import * as webPush from "web-push";
import mongoose from "mongoose";
import { PushSubscription } from "../models/pushSubscription.model.js";
import { enqueueBullMQPush, isBullMQEnabled } from "../queues/bullmq.js";

export interface WicketPushJobData {
  eventId: string;
  matchId: string;
  title: string;
  body: string;
  url: string;
}

let vapidKeys: { publicKey: string; privateKey: string } | null = null;
let vapidInitialized = false;

const sentEventIds = new Set<string>();

function ensureVapidConfigured(): { publicKey: string; privateKey: string } {
  if (vapidInitialized && vapidKeys) return vapidKeys;
  vapidInitialized = true;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@krikbuzz.live";

  if (envPub && envPriv) {
    vapidKeys = { publicKey: envPub, privateKey: envPriv };
  } else {
    vapidKeys = webPush.generateVAPIDKeys();
    console.warn(
      "[Push] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not set — using ephemeral dev keys (set them in server/.env for persistent subscriptions across restarts).",
    );
  }

  webPush.setVapidDetails(subject, vapidKeys.publicKey, vapidKeys.privateKey);
  return vapidKeys;
}

export function getVapidPublicKey(): string {
  return ensureVapidConfigured().publicKey;
}

function markEventSent(eventId: string): boolean {
  if (sentEventIds.has(eventId)) return false;
  sentEventIds.add(eventId);
  if (sentEventIds.size > 1000) {
    const oldest = sentEventIds.values().next().value;
    if (oldest !== undefined) sentEventIds.delete(oldest);
  }
  return true;
}

/**
 * Worker-compatible Web Push sender (used by BullMQ worker and in-memory fallback).
 * Deduplicates by eventId and automatically removes expired 404/410 subscriptions.
 */
export async function runWicketPushJob(data: WicketPushJobData): Promise<{ sent: number; removed: number }> {
  if (!markEventSent(data.eventId)) {
    return { sent: 0, removed: 0 };
  }

  ensureVapidConfigured();
  const matchObjectId = mongoose.Types.ObjectId.isValid(data.matchId)
    ? new mongoose.Types.ObjectId(data.matchId)
    : null;

  const subs = await PushSubscription.find(
    matchObjectId ? { $or: [{ matchId: null }, { matchId: matchObjectId }] } : {},
  ).lean();

  if (subs.length === 0) return { sent: 0, removed: 0 };

  const payload = JSON.stringify({
    eventId: data.eventId,
    title: data.title,
    body: data.body,
    url: data.url,
    matchId: data.matchId,
    icon: "/logo.png",
  });

  let sent = 0;
  const expiredIds: mongoose.Types.ObjectId[] = [];

  await Promise.allSettled(
    subs.map(async (sub) => {
      if (!sub.keys?.p256dh || !sub.keys?.auth) return;
      try {
        await webPush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.keys.p256dh,
              auth: sub.keys.auth,
            },
          },
          payload,
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub._id);
        }
      }
    }),
  );

  if (expiredIds.length > 0) {
    await PushSubscription.deleteMany({ _id: { $in: expiredIds } });
  }

  return { sent, removed: expiredIds.length };
}

/**
 * Schedules a non-blocking wicket push notification via BullMQ (jobId dedup)
 * or falls back cleanly to async execution when Redis is disabled.
 */
export function scheduleWicketPush(
  matchId: string,
  ball: { sequence?: number; over?: number; ballInOver?: number; wicket?: { isWicket?: boolean; kind?: string } },
  innings: { inningsNumber?: number; totalRuns?: number; wickets?: number; overs?: string },
): void {
  if (!ball.wicket?.isWicket) return;
  const seq = Number(ball.sequence ?? 0);
  if (!Number.isInteger(seq) || seq <= 0) return;

  const eventId = `wicket:${matchId}:${seq}`;
  const kindLabel = (ball.wicket.kind || "out").replace(/_/g, " ").toUpperCase();
  const jobData: WicketPushJobData = {
    eventId,
    matchId,
    title: `WICKET! ${innings.totalRuns ?? 0}/${innings.wickets ?? 0} (${innings.overs ?? "0.0"} ov)`,
    body: `${kindLabel} on ${ball.over ?? 0}.${ball.ballInOver ?? 0} — tap to watch live!`,
    url: `/dashboard/match/${matchId}`,
  };

  if (isBullMQEnabled()) {
    void enqueueBullMQPush(jobData).catch(() => {
      void runWicketPushJob(jobData).catch(() => {});
    });
    return;
  }

  void runWicketPushJob(jobData).catch(() => {});
}
