import type { RequestHandler } from "express";
import { z } from "zod";
import {
  getDemoSimulatorStatus,
  restartDemoSimulator,
  startDemoSimulator,
  stopDemoSimulator,
} from "../services/demoSimulator.service.js";

const controlSchema = z.object({
  intervalMs: z
    .number()
    .int("intervalMs must be a whole number.")
    .min(2000, "Interval must be at least 2000 ms (2 seconds).")
    .max(10000, "Interval must be 10000 ms (10 seconds) or less.")
    .optional(),
  matchId: z.string().trim().min(1).optional(),
});

export const getSimulatorStatus: RequestHandler = (_req, res) => {
  res.status(200).json(getDemoSimulatorStatus());
};

export const startSimulator: RequestHandler = async (req, res) => {
  const userId = res.locals.user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const parsed = controlSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid simulator configuration.",
    });
    return;
  }

  try {
    const paramMatchId =
      typeof req.params.matchId === "string" && req.params.matchId.trim()
        ? req.params.matchId.trim()
        : undefined;
    const status = await startDemoSimulator(
      userId,
      parsed.data.intervalMs,
      paramMatchId ?? parsed.data.matchId,
    );
    res.status(200).json(status);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to start simulator.";
    res.status(400).json({ error: message });
  }
};

export const stopSimulator: RequestHandler = (_req, res) => {
  res.status(200).json(stopDemoSimulator());
};

export const restartSimulator: RequestHandler = async (req, res) => {
  const userId = res.locals.user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const parsed = controlSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid simulator configuration.",
    });
    return;
  }

  try {
    const status = await restartDemoSimulator(userId, parsed.data.intervalMs);
    res.status(200).json(status);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to restart simulator.";
    res.status(400).json({ error: message });
  }
};
