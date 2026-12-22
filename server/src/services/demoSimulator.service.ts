import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { Ball } from "../models/ball.model.js";
import { Innings } from "../models/innings.model.js";
import { Match } from "../models/match.model.js";
import { Player } from "../models/player.model.js";
import { Team } from "../models/team.model.js";
import { User } from "../models/user.model.js";
import {
  broadcastBallRecorded,
  broadcastInningsUpdated,
  broadcastMatchReset,
  registerDemoMatchResolver,
  setMatchCycleId,
} from "../websocket/matchSocket.js";
import type { DeliveryInput } from "./scoring.engine.js";
import {
  recordDelivery,
  setNextBatter,
  setNextBowler,
  startInnings,
} from "./scoring.service.js";

export const DEMO_MATCH_TITLE = "Krikbuzz Live Demo Match";
const DEFAULT_INTERVAL_MS = 2000;
const MIN_INTERVAL_MS = 500;
const MAX_INTERVAL_MS = 3000;

interface SimulatorState {
  running: boolean;
  intervalMs: number;
  matchId: string | null;
  cycleId: string;
  startedAt: string | null;
  lastResetAt: string | null;
  deliveriesGenerated: number;
  lastError: string | null;
  timer: NodeJS.Timeout | null;
  inFlight: boolean;
  pendingResetTicks: number;
}

const state: SimulatorState = {
  running: false,
  intervalMs: DEFAULT_INTERVAL_MS,
  matchId: null,
  cycleId: randomUUID(),
  startedAt: null,
  lastResetAt: null,
  deliveriesGenerated: 0,
  lastError: null,
  timer: null,
  inFlight: false,
  pendingResetTicks: 0,
};

registerDemoMatchResolver(() => ensureDemoMatch());

const COMMENTARY: Record<string, string[]> = {
  dot: [
    "Good length delivery, defended solidly.",
    "Played straight to mid-on, no run.",
    "Beaten outside off stump! Great ball.",
  ],
  one: [
    "Tucked gently into the leg side for a single.",
    "Driven down to long-on, easy one.",
    "Quick single stolen to cover.",
  ],
  two: [
    "Placed nicely in the gap for a couple.",
    "Pushed into the deep, good running for two.",
  ],
  three: ["Timed well through the covers, they sprint back for three!"],
  four: [
    "FOUR! Cracked through extra cover!",
    "FOUR! Glorious straight drive past the bowler!",
    "FOUR! Pulled fiercely to the square-leg boundary!",
  ],
  six: [
    "SIX! Launched cleanly over long-on!",
    "SIX! Massive hit into the stands!",
    "SIX! Picked up effortlessly over deep mid-wicket!",
  ],
  wide: ["Wide ball! Drifting down the leg side.", "Called wide outside off."],
  no_ball: ["No-ball! Bowler overstepped the popping crease."],
  bye: ["Missed by the keeper too, they sneak a bye."],
  leg_bye: ["Off the pads into space, leg-bye taken."],
  wicket: [
    "OUT! Timber! Shatters the stumps!",
    "OUT! Edged and taken safely behind the wicket!",
    "OUT! Straight into the hands of mid-off!",
    "OUT! Trapped plumb in front — LBW!",
  ],
};

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function clampInterval(ms?: number): number {
  if (typeof ms !== "number" || Number.isNaN(ms)) return DEFAULT_INTERVAL_MS;
  return Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, Math.round(ms)));
}

function generateRealisticDelivery(): DeliveryInput {
  const roll = Math.random() * 100;
  const eventId = `demo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  if (roll < 28) {
    return { runsOffBat: 0, commentary: pick(COMMENTARY.dot!), clientEventId: eventId };
  }
  if (roll < 58) {
    return { runsOffBat: 1, commentary: pick(COMMENTARY.one!), clientEventId: eventId };
  }
  if (roll < 68) {
    return { runsOffBat: 2, commentary: pick(COMMENTARY.two!), clientEventId: eventId };
  }
  if (roll < 70) {
    return { runsOffBat: 3, commentary: pick(COMMENTARY.three!), clientEventId: eventId };
  }
  if (roll < 82) {
    return { runsOffBat: 4, commentary: pick(COMMENTARY.four!), clientEventId: eventId };
  }
  if (roll < 88) {
    return { runsOffBat: 6, commentary: pick(COMMENTARY.six!), clientEventId: eventId };
  }
  if (roll < 92) {
    return {
      extraType: "wide",
      extraRuns: 0,
      commentary: pick(COMMENTARY.wide!),
      clientEventId: eventId,
    };
  }
  if (roll < 94) {
    const runs = Math.random() < 0.3 ? 4 : Math.random() < 0.5 ? 1 : 0;
    return {
      extraType: "no_ball",
      runsOffBat: runs,
      commentary: pick(COMMENTARY.no_ball!),
      clientEventId: eventId,
    };
  }
  if (roll < 96) {
    return {
      extraType: Math.random() < 0.5 ? "bye" : "leg_bye",
      extraRuns: 1,
      commentary: pick(Math.random() < 0.5 ? COMMENTARY.bye! : COMMENTARY.leg_bye!),
      clientEventId: eventId,
    };
  }

  const wicketKind = pick(["bowled", "caught", "lbw", "stumped"] as const);
  return {
    runsOffBat: 0,
    wicket: { kind: wicketKind },
    commentary: pick(COMMENTARY.wicket!),
    clientEventId: eventId,
  };
}

async function resolveAdminUserId(preferredUserId?: string): Promise<string> {
  if (preferredUserId && mongoose.Types.ObjectId.isValid(preferredUserId)) {
    return preferredUserId;
  }
  const admin = await User.findOne({ role: "admin" }).select("_id").lean();
  if (admin) return admin._id.toString();
  const anyUser = await User.findOne().select("_id").lean();
  if (anyUser) return anyUser._id.toString();
  throw new Error("No user account exists in MongoDB to attribute demo deliveries.");
}

async function getTeamXI(teamId: mongoose.Types.ObjectId): Promise<mongoose.Types.ObjectId[]> {
  const players = await Player.find({ team: teamId, status: "active" })
    .select("_id")
    .limit(11)
    .lean();
  return players.map((p) => p._id);
}

export async function ensureDemoMatch(adminUserId?: string): Promise<string> {
  if (state.matchId && mongoose.Types.ObjectId.isValid(state.matchId)) {
    const exists = await Match.exists({ _id: state.matchId });
    if (exists) return state.matchId;
  }

  const existing = await Match.findOne({ title: DEMO_MATCH_TITLE }).lean();
  if (existing) {
    state.matchId = existing._id.toString();
    return state.matchId;
  }

  const activeTeams = await Team.find({ status: "active" }).sort({ createdAt: 1 }).lean();
  const eligibleTeams: { _id: mongoose.Types.ObjectId; xi: mongoose.Types.ObjectId[] }[] = [];

  for (const team of activeTeams) {
    const xi = await getTeamXI(team._id);
    if (xi.length >= 2) {
      eligibleTeams.push({ _id: team._id, xi });
    }
    if (eligibleTeams.length === 2) break;
  }

  if (eligibleTeams.length < 2) {
    throw new Error(
      "At least 2 active teams with 2+ active players each are required for the demo match.",
    );
  }

  const [teamA, teamB] = eligibleTeams as [
    { _id: mongoose.Types.ObjectId; xi: mongoose.Types.ObjectId[] },
    { _id: mongoose.Types.ObjectId; xi: mongoose.Types.ObjectId[] },
  ];

  const creatorId = await resolveAdminUserId(adminUserId);
  const created = await Match.create({
    title: DEMO_MATCH_TITLE,
    teams: [teamA._id, teamB._id],
    playingXI: [
      { team: teamA._id, players: teamA.xi },
      { team: teamB._id, players: teamB.xi },
    ],
    format: "T20",
    venue: "Krikbuzz Live Demo Arena",
    startTime: new Date(),
    status: "upcoming",
    createdBy: creatorId,
  });

  state.matchId = created._id.toString();
  return state.matchId;
}

export function getDemoMatchIdSync(): string | null {
  return state.matchId;
}

export async function resolveMatchIdOrDemo(rawId: string): Promise<string> {
  if (rawId === "demo") {
    return ensureDemoMatch();
  }
  return rawId;
}

async function resetDemoMatchData(matchId: string): Promise<void> {
  const matchObjectId = new mongoose.Types.ObjectId(matchId);
  const nextCycleId = randomUUID();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Promise.all([
        Ball.deleteMany({ matchId: matchObjectId }, { session }),
        Innings.deleteMany({ matchId: matchObjectId }, { session }),
        Match.updateOne(
          { _id: matchObjectId },
          { $set: { status: "upcoming", startTime: new Date() } },
          { session },
        ),
      ]);
    });
  } finally {
    await session.endSession();
  }
  state.cycleId = nextCycleId;
  state.lastResetAt = new Date().toISOString();
  state.pendingResetTicks = 0;
  broadcastMatchReset(matchId, nextCycleId);
}

async function startNextDemoInnings(matchId: string, inningsNumber: 1 | 2) {
  const match = await Match.findById(matchId).lean();
  if (!match) throw new Error("Demo match not found.");

  const [teamAId, teamBId] = match.teams.map((t) => t.toString()) as [string, string];
  const battingTeam = inningsNumber === 1 ? teamAId : teamBId;
  const bowlingTeam = inningsNumber === 1 ? teamBId : teamAId;

  const batEntry = match.playingXI.find((e) => e.team.toString() === battingTeam);
  const bowlEntry = match.playingXI.find((e) => e.team.toString() === bowlingTeam);

  const batPlayers = (batEntry?.players ?? []).map((p) => p.toString());
  const bowlPlayers = (bowlEntry?.players ?? []).map((p) => p.toString());

  if (batPlayers.length < 2 || bowlPlayers.length < 1) {
    throw new Error("Demo match teams need at least 2 batters and 1 bowler.");
  }

  const innings = await startInnings(matchId, {
    inningsNumber,
    battingTeam,
    bowlingTeam,
    striker: batPlayers[0]!,
    nonStriker: batPlayers[1]!,
    bowler: bowlPlayers[bowlPlayers.length - 1]!,
    maxOvers: 20,
  });

  broadcastInningsUpdated(matchId, innings);
  return innings;
}

async function runTick(adminUserId: string): Promise<void> {
  if (!state.running || state.inFlight) return;
  state.inFlight = true;

  try {
    const matchId = await ensureDemoMatch(adminUserId);
    const matchObjectId = new mongoose.Types.ObjectId(matchId);

    const inningsList = await Innings.find({ matchId: matchObjectId })
      .sort({ inningsNumber: 1 })
      .lean();

    if (inningsList.length === 0) {
      await startNextDemoInnings(matchId, 1);
      return;
    }

    const activeInnings = inningsList.find((i) => i.status === "in_progress");

    if (!activeInnings) {
      const hasSecond = inningsList.some((i) => i.inningsNumber === 2);
      if (!hasSecond) {
        await startNextDemoInnings(matchId, 2);
        return;
      }

      // Pause briefly for 1 tick after match ends, then reset and keep running
      if (state.pendingResetTicks < 1) {
        state.pendingResetTicks += 1;
        return;
      }
      await resetDemoMatchData(matchId);
      await startNextDemoInnings(matchId, 1);
      return;
    }

    const match = await Match.findById(matchObjectId).lean();
    if (!match) return;

    // Handle required new batter after wicket
    if (activeInnings.needsNewBatter) {
      const batTeamId = activeInnings.battingTeam.toString();
      const xi =
        match.playingXI
          .find((e) => e.team.toString() === batTeamId)
          ?.players.map((p) => p.toString()) ?? [];
      const blocked = new Set([
        ...activeInnings.dismissedPlayers.map((p) => p.toString()),
        ...(activeInnings.currentStriker ? [activeInnings.currentStriker.toString()] : []),
        ...(activeInnings.currentNonStriker ? [activeInnings.currentNonStriker.toString()] : []),
      ]);
      const nextBatter = xi.find((id) => !blocked.has(id));
      if (!nextBatter) {
        await resetDemoMatchData(matchId);
        await startNextDemoInnings(matchId, 1);
        return;
      }
      const updated = await setNextBatter(matchId, activeInnings.inningsNumber, nextBatter);
      broadcastInningsUpdated(matchId, updated);
      return;
    }

    // Handle required new bowler after over completion
    if (activeInnings.needsNewBowler) {
      const bowlTeamId = activeInnings.bowlingTeam.toString();
      const xi =
        match.playingXI
          .find((e) => e.team.toString() === bowlTeamId)
          ?.players.map((p) => p.toString()) ?? [];
      const lastBowler = activeInnings.lastOverBowler?.toString();
      const eligible = xi.filter((id) => id !== lastBowler);
      const nextBowler = eligible.length > 0 ? pick(eligible) : xi[0];
      if (!nextBowler) return;
      const updated = await setNextBowler(matchId, activeInnings.inningsNumber, nextBowler);
      broadcastInningsUpdated(matchId, updated);
      return;
    }

    const delivery = generateRealisticDelivery();
    const result = await recordDelivery(
      matchId,
      activeInnings.inningsNumber,
      adminUserId,
      {
        ...delivery,
        expectedSequence: activeInnings.lastBallSequence,
      },
    );

    if (!result.idempotentReplay && result.innings) {
      broadcastBallRecorded(matchId, result.ball, result.innings);
      state.deliveriesGenerated += 1;
    }
    state.lastError = null;
  } catch (err) {
    state.lastError = err instanceof Error ? err.message : "Demo simulator tick failed.";
    console.error("Demo simulator error:", state.lastError);
  } finally {
    state.inFlight = false;
  }
}

export async function startDemoSimulator(
  adminUserId: string,
  intervalMs?: number,
) {
  if (state.running && state.timer) {
    return getDemoSimulatorStatus();
  }

  const nextInterval = clampInterval(intervalMs);
  const matchId = await ensureDemoMatch(adminUserId);
  const userId = await resolveAdminUserId(adminUserId);

  state.intervalMs = nextInterval;
  state.matchId = matchId;
  setMatchCycleId(matchId, state.cycleId);
  state.running = true;
  state.startedAt = new Date().toISOString();
  state.lastError = null;

  state.timer = setInterval(() => {
    void runTick(userId);
  }, state.intervalMs);

  // Trigger an immediate first step so admin sees action right away
  void runTick(userId);

  return getDemoSimulatorStatus();
}

export function stopDemoSimulator() {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  state.running = false;
  return getDemoSimulatorStatus();
}

export async function restartDemoSimulator(
  adminUserId: string,
  intervalMs?: number,
) {
  stopDemoSimulator();

  // Wait briefly if a previous tick is wrapping up
  let attempts = 0;
  while (state.inFlight && attempts < 20) {
    await new Promise((r) => setTimeout(r, 100));
    attempts += 1;
  }

  const matchId = await ensureDemoMatch(adminUserId);
  await resetDemoMatchData(matchId);
  state.deliveriesGenerated = 0;

  return startDemoSimulator(adminUserId, intervalMs ?? state.intervalMs);
}

export function getDemoSimulatorStatus() {
  return {
    running: state.running,
    alias: "demo",
    matchId: state.matchId,
    cycleId: state.cycleId,
    title: DEMO_MATCH_TITLE,
    intervalMs: state.intervalMs,
    startedAt: state.startedAt,
    lastResetAt: state.lastResetAt,
    deliveriesGenerated: state.deliveriesGenerated,
    lastError: state.lastError,
  };
}
