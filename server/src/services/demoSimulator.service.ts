import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { Ball } from "../models/ball.model.js";
import { Innings } from "../models/innings.model.js";
import { Match } from "../models/match.model.js";
import { OverLock } from "../models/overLock.model.js";
import { Player } from "../models/player.model.js";
import { Team } from "../models/team.model.js";
import { User } from "../models/user.model.js";
import {
  broadcastBallRecorded,
  broadcastInningsUpdated,
  broadcastMatchCompleted,
  broadcastMatchReset,
  registerDemoMatchResolver,
  setMatchCycleId,
} from "../websocket/matchSocket.js";
import { getMaxOversPerBowler, type DeliveryInput } from "./scoring.engine.js";
import {
  completeInnings,
  recordDelivery,
  setNextBatter,
  setNextBowler,
  startInnings,
} from "./scoring.service.js";
import {
  deleteCommentaryForMatch,
  scheduleBallCommentary,
  scheduleMatchResultWrapUp,
} from "./commentary.service.js";
import { handleBallCommittedForPredictions } from "./prediction.service.js";
import { scheduleWicketPush } from "./push.service.js";
import {
  acquireDistributedLock,
  releaseDistributedLock,
  renewDistributedLock,
} from "../config/redis.js";
import { getRuntimeSettings } from "./settings.service.js";

const SIMULATOR_LOCK_KEY = "krikbuzz:lock:demo-simulator";
const SIMULATOR_LOCK_TTL_MS = 15_000;

export const DEMO_MATCH_TITLE = "Krikbuzz Live Demo Match";
const DEFAULT_INTERVAL_MS = 2000;
const MIN_INTERVAL_MS = 2000;
const MAX_INTERVAL_MS = 10000;

const DEMO_VENUES = [
  "Melbourne Cricket Ground, Australia",
  "Wankhede Stadium, Mumbai",
  "Lord's Cricket Ground, London",
  "Eden Gardens, Kolkata",
  "Newlands, Cape Town",
  "Gaddafi Stadium, Lahore",
  "Sydney Cricket Ground, Australia",
  "M. Chinnaswamy Stadium, Bengaluru",
];

interface SimulatorState {
  running: boolean;
  intervalMs: number;
  matchId: string | null;
  isCustomMatch: boolean;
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
  isCustomMatch: false,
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

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function clampInterval(ms?: number): number {
  if (typeof ms !== "number" || Number.isNaN(ms)) return DEFAULT_INTERVAL_MS;
  return Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, Math.round(ms)));
}

/**
 * Generates realistic T20 delivery outcomes weighted by match phase
 * (powerplay, middle overs, death overs).
 * Commentary text is intentionally omitted so Gemini AI generates it asynchronously.
 */
function generateRealisticDelivery(legalBalls: number): DeliveryInput {
  const over = Math.floor(legalBalls / 6);
  const isPowerplay = over < 6;
  const isDeath = over >= 16;
  const roll = Math.random() * 100;
  const eventId = `demo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  // Slightly more aggressive scoring and wickets in death overs; tighter in middle overs
  const dotCutoff = isPowerplay ? 30 : isDeath ? 20 : 32;
  const oneCutoff = dotCutoff + (isPowerplay ? 24 : isDeath ? 26 : 36);
  const twoCutoff = oneCutoff + (isPowerplay ? 9 : isDeath ? 11 : 10);
  const threeCutoff = twoCutoff + 1.5;
  const fourCutoff = threeCutoff + (isPowerplay ? 16 : isDeath ? 14 : 9);
  const sixCutoff = fourCutoff + (isPowerplay ? 6 : isDeath ? 12 : 4);
  const wideCutoff = sixCutoff + 3;
  const noBallCutoff = wideCutoff + 1.5;
  const byeCutoff = noBallCutoff + 1.5;

  if (roll < dotCutoff) {
    return { runsOffBat: 0, clientEventId: eventId };
  }
  if (roll < oneCutoff) {
    return { runsOffBat: 1, clientEventId: eventId };
  }
  if (roll < twoCutoff) {
    return { runsOffBat: 2, clientEventId: eventId };
  }
  if (roll < threeCutoff) {
    return { runsOffBat: 3, clientEventId: eventId };
  }
  if (roll < fourCutoff) {
    return { runsOffBat: 4, clientEventId: eventId };
  }
  if (roll < sixCutoff) {
    return { runsOffBat: 6, clientEventId: eventId };
  }
  if (roll < wideCutoff) {
    return { extraType: "wide", extraRuns: 0, clientEventId: eventId };
  }
  if (roll < noBallCutoff) {
    const runs = Math.random() < 0.25 ? 4 : Math.random() < 0.5 ? 1 : 0;
    return { extraType: "no_ball", runsOffBat: runs, clientEventId: eventId };
  }
  if (roll < byeCutoff) {
    return {
      extraType: Math.random() < 0.5 ? "bye" : "leg_bye",
      extraRuns: 1,
      clientEventId: eventId,
    };
  }

  const wicketKind = pick(["bowled", "caught", "lbw", "stumped", "run_out"] as const);
  return {
    runsOffBat: 0,
    wicket: { kind: wicketKind },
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

  // Auto-seed a non-interactive system user on a fresh empty database (idempotent across instances)
  const systemEmail = "simulator@krikbuzz.live";
  const hashedPassword = await bcrypt.hash(randomBytes(24).toString("hex"), 12);
  const upserted = await User.findOneAndUpdate(
    { email: systemEmail },
    {
      $setOnInsert: {
        name: "Krikbuzz Simulator",
        email: systemEmail,
        password: hashedPassword,
        role: "admin",
      },
    },
    { upsert: true, returnDocument: "after" },
  )
    .select("_id")
    .lean();
  return upserted!._id.toString();
}

const BATTING_ORDER_WEIGHT: Record<string, number> = {
  batter: 1,
  wicket_keeper: 2,
  all_rounder: 3,
  bowler: 4,
};

const BOWLING_ORDER_WEIGHT: Record<string, number> = {
  bowler: 1,
  all_rounder: 2,
  batter: 3,
  wicket_keeper: 4,
};

async function getTeamPlayersOrderedForMatch(
  teamId: mongoose.Types.ObjectId,
): Promise<{
  battingOrder: mongoose.Types.ObjectId[];
  bowlingPool: mongoose.Types.ObjectId[];
}> {
  const players = await Player.find({ team: teamId, status: "active" })
    .select("_id role")
    .lean();

  // Select up to 11 balanced players ordered like a real XI
  const selected = [...players]
    .sort((a, b) => (BATTING_ORDER_WEIGHT[a.role] ?? 5) - (BATTING_ORDER_WEIGHT[b.role] ?? 5))
    .slice(0, 11);

  const battingOrder = selected.map((p) => p._id);
  const bowlingPool = [...selected]
    .sort((a, b) => (BOWLING_ORDER_WEIGHT[a.role] ?? 5) - (BOWLING_ORDER_WEIGHT[b.role] ?? 5))
    .map((p) => p._id);

  return { battingOrder, bowlingPool };
}

const AUTO_DEMO_TEAMS = [
  {
    name: "India Demo XI",
    shortName: "IND",
    slug: "india-demo-xi",
    country: "India",
    countryCode: "IN",
    accentColor: "#1D4ED8",
    players: [
      { firstName: "Rohit", lastName: "Sharma", role: "batter", jerseyNumber: 45 },
      { firstName: "Virat", lastName: "Kohli", role: "batter", jerseyNumber: 18 },
      { firstName: "Suryakumar", lastName: "Yadav", role: "batter", jerseyNumber: 63 },
      { firstName: "Rishabh", lastName: "Pant", role: "wicket_keeper", jerseyNumber: 17 },
      { firstName: "Hardik", lastName: "Pandya", role: "all_rounder", jerseyNumber: 33 },
      { firstName: "Ravindra", lastName: "Jadeja", role: "all_rounder", jerseyNumber: 8 },
      { firstName: "Jasprit", lastName: "Bumrah", role: "bowler", jerseyNumber: 93 },
      { firstName: "Mohammed", lastName: "Siraj", role: "bowler", jerseyNumber: 73 },
      { firstName: "Arshdeep", lastName: "Singh", role: "bowler", jerseyNumber: 2 },
      { firstName: "Kuldeep", lastName: "Yadav", role: "bowler", jerseyNumber: 23 },
      { firstName: "Shubman", lastName: "Gill", role: "batter", jerseyNumber: 77 },
    ],
  },
  {
    name: "Australia Demo XI",
    shortName: "AUS",
    slug: "australia-demo-xi",
    country: "Australia",
    countryCode: "AU",
    accentColor: "#CA8A04",
    players: [
      { firstName: "Travis", lastName: "Head", role: "batter", jerseyNumber: 62 },
      { firstName: "David", lastName: "Warner", role: "batter", jerseyNumber: 31 },
      { firstName: "Mitchell", lastName: "Marsh", role: "all_rounder", jerseyNumber: 8 },
      { firstName: "Glenn", lastName: "Maxwell", role: "all_rounder", jerseyNumber: 32 },
      { firstName: "Josh", lastName: "Inglis", role: "wicket_keeper", jerseyNumber: 48 },
      { firstName: "Marcus", lastName: "Stoinis", role: "all_rounder", jerseyNumber: 17 },
      { firstName: "Pat", lastName: "Cummins", role: "bowler", jerseyNumber: 30 },
      { firstName: "Mitchell", lastName: "Starc", role: "bowler", jerseyNumber: 56 },
      { firstName: "Josh", lastName: "Hazlewood", role: "bowler", jerseyNumber: 38 },
      { firstName: "Adam", lastName: "Zampa", role: "bowler", jerseyNumber: 88 },
      { firstName: "Steve", lastName: "Smith", role: "batter", jerseyNumber: 49 },
    ],
  },
] as const;

async function ensureMinimumDemoTeamsAndPlayers(): Promise<void> {
  const actorId = new mongoose.Types.ObjectId(await resolveAdminUserId());
  for (const t of AUTO_DEMO_TEAMS) {
    const teamDoc = await Team.findOneAndUpdate(
      { shortName: t.shortName },
      {
        $setOnInsert: {
          name: t.name,
          shortName: t.shortName,
          slug: t.slug,
          country: t.country,
          countryCode: t.countryCode,
          accentColor: t.accentColor,
          teamType: "international",
          gender: "men",
          status: "active",
          createdBy: actorId,
        },
      },
      { upsert: true, returnDocument: "after" },
    )
      .select("_id")
      .lean();

    if (!teamDoc) continue;
    for (const p of t.players) {
      const fullName = `${p.firstName} ${p.lastName}`;
      const slug = `${t.shortName.toLowerCase()}-${p.firstName.toLowerCase()}-${p.lastName.toLowerCase()}`;
      await Player.findOneAndUpdate(
        { slug },
        {
          $setOnInsert: {
            fullName,
            displayName: fullName,
            slug,
            nationality: t.country,
            countryCode: t.countryCode,
            gender: "men",
            role: p.role,
            jerseyNumber: p.jerseyNumber,
            team: teamDoc._id,
            status: "active",
            createdBy: actorId,
          },
        },
        { upsert: true },
      );
    }
  }
}

async function pickTwoRandomDemoTeams(): Promise<
  [
    { _id: mongoose.Types.ObjectId; name: string; shortName: string; xi: mongoose.Types.ObjectId[] },
    { _id: mongoose.Types.ObjectId; name: string; shortName: string; xi: mongoose.Types.ObjectId[] },
  ]
> {
  const findEligible = async () => {
    const activeTeams = await Team.find({ status: "active" })
      .select("_id name shortName")
      .lean();

    const shuffled = shuffle(activeTeams);
    const eligible: {
      _id: mongoose.Types.ObjectId;
      name: string;
      shortName: string;
      xi: mongoose.Types.ObjectId[];
    }[] = [];

    for (const team of shuffled) {
      const { battingOrder } = await getTeamPlayersOrderedForMatch(team._id);
      if (battingOrder.length >= 6) {
        eligible.push({
          _id: team._id,
          name: team.name,
          shortName: team.shortName,
          xi: battingOrder,
        });
      }
      if (eligible.length === 2) break;
    }
    return eligible;
  };

  let eligible = await findEligible();
  if (eligible.length < 2) {
    await ensureMinimumDemoTeamsAndPlayers();
    eligible = await findEligible();
  }

  if (eligible.length < 2) {
    throw new Error(
      "At least 2 active teams with 6+ active players each are required for a realistic demo match.",
    );
  }

  return [eligible[0]!, eligible[1]!];
}

export async function ensureDemoMatch(adminUserId?: string): Promise<string> {
  if (state.matchId && mongoose.Types.ObjectId.isValid(state.matchId)) {
    const existingStateMatch = await Match.findById(state.matchId)
      .select("status")
      .lean();
    if (existingStateMatch && existingStateMatch.status !== "completed") {
      return state.matchId;
    }
  }

  // Resume only an active/upcoming demo match; never overwrite or delete a completed match
  const existing = await Match.findOne({
    title: { $regex: /Live Demo T20$|^Krikbuzz Live Demo Match$/i },
    status: { $ne: "completed" },
  })
    .sort({ createdAt: -1 })
    .lean();
  if (existing) {
    state.matchId = existing._id.toString();
    return state.matchId;
  }

  return createFreshDemoMatch(adminUserId);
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

async function resetDemoMatchData(matchId: string, randomizeTeams = true): Promise<void> {
  const matchObjectId = new mongoose.Types.ObjectId(matchId);
  const nextCycleId = randomUUID();

  let newTeamsPayload:
    | {
        title: string;
        teams: [mongoose.Types.ObjectId, mongoose.Types.ObjectId];
        playingXI: { team: mongoose.Types.ObjectId; players: mongoose.Types.ObjectId[] }[];
        venue: string;
      }
    | null = null;

  if (randomizeTeams) {
    const [teamA, teamB] = await pickTwoRandomDemoTeams();
    newTeamsPayload = {
      title: `${teamA.name} vs ${teamB.name} — Live Demo T20`,
      teams: [teamA._id, teamB._id],
      playingXI: [
        { team: teamA._id, players: teamA.xi },
        { team: teamB._id, players: teamB.xi },
      ],
      venue: pick(DEMO_VENUES),
    };
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // Execute sequentially: MongoDB replica-set transactions forbid concurrent ops on the same session
      await Ball.deleteMany({ matchId: matchObjectId }, { session });
      await Innings.deleteMany({ matchId: matchObjectId }, { session });
      await OverLock.deleteMany({ matchId: matchObjectId }, { session });
      await deleteCommentaryForMatch(matchObjectId, session);
      await Match.updateOne(
        { _id: matchObjectId },
        {
          $set: {
            status: "upcoming",
            startTime: new Date(),
            ...(newTeamsPayload ?? {}),
          },
        },
        { session },
      );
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

  const { battingOrder } = await getTeamPlayersOrderedForMatch(
    new mongoose.Types.ObjectId(battingTeam),
  );
  const { bowlingPool } = await getTeamPlayersOrderedForMatch(
    new mongoose.Types.ObjectId(bowlingTeam),
  );

  // Align strictly with the match's saved Playing XI
  const batEntry = match.playingXI.find((e) => e.team.toString() === battingTeam);
  const bowlEntry = match.playingXI.find((e) => e.team.toString() === bowlingTeam);
  const batXI = new Set((batEntry?.players ?? []).map((p) => p.toString()));
  const bowlXI = new Set((bowlEntry?.players ?? []).map((p) => p.toString()));

  const orderedBatters = battingOrder.map((p) => p.toString()).filter((id) => batXI.has(id));
  const orderedBowlers = bowlingPool.map((p) => p.toString()).filter((id) => bowlXI.has(id));

  if (orderedBatters.length < 2 || orderedBowlers.length < 1) {
    throw new Error("Demo match teams need at least 2 batters and 1 bowler in Playing XI.");
  }

  const innings = await startInnings(matchId, {
    inningsNumber,
    battingTeam,
    bowlingTeam,
    striker: orderedBatters[0]!,
    nonStriker: orderedBatters[1]!,
    bowler: orderedBowlers[0]!,
    maxOvers: 20,
  });

  broadcastInningsUpdated(matchId, innings);
  return innings;
}

async function pickEligibleBowler(
  matchId: mongoose.Types.ObjectId,
  inningsNumber: number,
  bowlingTeamId: string,
  xiPlayers: string[],
  lastBowlerId: string | undefined,
  maxOversPerBowler: number | null,
): Promise<string | null> {
  // Fetch legal balls already bowled by each bowler in this innings
  const bowlerBallsAgg = await Ball.aggregate<{ _id: mongoose.Types.ObjectId; legalBalls: number }>([
    {
      $match: {
        matchId,
        inningsNumber,
        isLegalDelivery: true,
      },
    },
    { $group: { _id: "$bowler", legalBalls: { $sum: 1 } } },
  ]);

  const legalBallsByBowler = new Map(
    bowlerBallsAgg.map((b) => [b._id.toString(), b.legalBalls]),
  );

  // Sort preferred bowlers first (bowler -> all_rounder -> batter -> wk)
  const playerDocs = await Player.find({
    _id: { $in: xiPlayers.map((id) => new mongoose.Types.ObjectId(id)) },
    team: new mongoose.Types.ObjectId(bowlingTeamId),
  })
    .select("_id role")
    .lean();

  const roleMap = new Map(playerDocs.map((p) => [p._id.toString(), p.role]));

  const maxLegalBalls = maxOversPerBowler !== null ? maxOversPerBowler * 6 : Infinity;

  const eligible = xiPlayers
    .filter((id) => id !== lastBowlerId)
    .filter((id) => (legalBallsByBowler.get(id) ?? 0) < maxLegalBalls)
    .sort((a, b) => {
      const weightDiff =
        (BOWLING_ORDER_WEIGHT[roleMap.get(a) ?? "batter"] ?? 5) -
        (BOWLING_ORDER_WEIGHT[roleMap.get(b) ?? "batter"] ?? 5);
      if (weightDiff !== 0) return weightDiff;
      return (legalBallsByBowler.get(a) ?? 0) - (legalBallsByBowler.get(b) ?? 0);
    });

  if (eligible.length > 0) return eligible[0]!;

  // Fallback if only 1 bowler left under quota
  const anyUnderQuota = xiPlayers.filter(
    (id) => (legalBallsByBowler.get(id) ?? 0) < maxLegalBalls,
  );
  return anyUnderQuota[0] ?? null;
}

async function runTick(adminUserId: string): Promise<void> {
  if (!state.running || state.inFlight) return;
  state.inFlight = true;

  try {
    // Verify and renew the distributed leader lease before generating any delivery
    const stillOwner = await renewDistributedLock(SIMULATOR_LOCK_KEY, SIMULATOR_LOCK_TTL_MS);
    if (!stillOwner) {
      console.warn("Demo simulator lease lost to another instance — stopping local loop.");
      stopDemoSimulator();
      return;
    }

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
        const runtimeSettings = await getRuntimeSettings();
        if (!runtimeSettings.autoAdvanceDemoInnings) {
          stopDemoSimulator();
          state.lastError = null;
          return;
        }
        // 1-tick innings break so fans see Innings 1 final summary before chase starts
        if (state.pendingResetTicks < 1) {
          state.pendingResetTicks += 1;
          return;
        }
        state.pendingResetTicks = 0;
        await startNextDemoInnings(matchId, 2);
        return;
      }

      // Match finished: preserve the completed match & summary permanently.
      // For custom admin matches, stop cleanly. For the always-live demo match,
      // wait briefly then spin up a brand-new demo match and continue forever.
      if (state.isCustomMatch) {
        stopDemoSimulator();
        state.pendingResetTicks = 0;
        state.lastError = null;
        return;
      }

      if (state.pendingResetTicks < 2) {
        state.pendingResetTicks += 1;
        return;
      }

      state.pendingResetTicks = 0;
      const previousMatchId = state.matchId;
      state.matchId = null;
      const nextCycleId = randomUUID();
      state.cycleId = nextCycleId;
      const nextMatchId = await ensureDemoMatch();
      state.matchId = nextMatchId;
      state.lastResetAt = new Date().toISOString();
      state.lastError = null;
      setMatchCycleId(nextMatchId, nextCycleId);
      if (previousMatchId && previousMatchId !== nextMatchId) {
        broadcastMatchReset(nextMatchId, nextCycleId);
      }
      return;
    }

    const match = await Match.findById(matchObjectId).lean();
    if (!match) return;

    let currentInnings = activeInnings;

    // Handle required new batter inline (never waste a full 2s tick after a wicket)
    if (currentInnings.needsNewBatter) {
      const batTeamId = currentInnings.battingTeam.toString();
      const xi =
        match.playingXI
          .find((e) => e.team.toString() === batTeamId)
          ?.players.map((p) => p.toString()) ?? [];
      const blocked = new Set([
        ...currentInnings.dismissedPlayers.map((p) => p.toString()),
        ...(currentInnings.currentStriker ? [currentInnings.currentStriker.toString()] : []),
        ...(currentInnings.currentNonStriker ? [currentInnings.currentNonStriker.toString()] : []),
      ]);
      const nextBatter = xi.find((id) => !blocked.has(id));
      if (!nextBatter) {
        const completed = await completeInnings(matchId, currentInnings.inningsNumber, "all_out");
        broadcastInningsUpdated(matchId, completed);
        return;
      }
      const updated = await setNextBatter(matchId, currentInnings.inningsNumber, nextBatter);
      broadcastInningsUpdated(matchId, updated);
      const refreshed = await Innings.findById(currentInnings._id).lean();
      if (!refreshed || refreshed.status !== "in_progress") return;
      currentInnings = refreshed;
    }

    // Handle required new bowler inline (never waste a full 2s tick after an over completes)
    if (currentInnings.needsNewBowler) {
      const bowlTeamId = currentInnings.bowlingTeam.toString();
      const xi =
        match.playingXI
          .find((e) => e.team.toString() === bowlTeamId)
          ?.players.map((p) => p.toString()) ?? [];
      const maxPerBowler = getMaxOversPerBowler(match.format, currentInnings.maxOvers);
      const nextBowler = await pickEligibleBowler(
        matchObjectId,
        currentInnings.inningsNumber,
        bowlTeamId,
        xi,
        currentInnings.lastOverBowler?.toString(),
        maxPerBowler,
      );
      if (!nextBowler) {
        const completed = await completeInnings(matchId, currentInnings.inningsNumber, "manual");
        broadcastInningsUpdated(matchId, completed);
        return;
      }
      const updated = await setNextBowler(matchId, currentInnings.inningsNumber, nextBowler);
      broadcastInningsUpdated(matchId, updated);
      const refreshed = await Innings.findById(currentInnings._id).lean();
      if (!refreshed || refreshed.status !== "in_progress") return;
      currentInnings = refreshed;
    }

    const delivery = generateRealisticDelivery(currentInnings.legalBalls);
    const result = await recordDelivery(
      matchId,
      currentInnings.inningsNumber,
      adminUserId,
      {
        ...delivery,
        expectedSequence: currentInnings.lastBallSequence,
      },
    );

    if (!result.idempotentReplay && result.innings) {
      broadcastBallRecorded(matchId, result.ball, result.innings);
      if ("matchCompleted" in result && result.matchCompleted && result.matchResult) {
        broadcastMatchCompleted(matchId, result.matchResult);
        // Generate Match Overview + Winner + Prediction Leaderboard recap & ElevenLabs audio
        scheduleMatchResultWrapUp(matchId, result.matchResult);
        if (state.isCustomMatch) {
          // Stop simulator cleanly when a custom admin-selected match completes
          stopDemoSimulator();
        }
        // For the always-live demo match, keep interval + Redis lease alive so the
        // next ticks pause briefly for the summary, then transition to a fresh demo match.
        state.pendingResetTicks = 0;
      }
      scheduleBallCommentary(matchId, result.ball, result.innings);
      scheduleWicketPush(matchId, result.ball, result.innings);
      void handleBallCommittedForPredictions(matchId, result.ball);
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
  adminUserId?: string,
  intervalMs?: number,
  targetMatchId?: string,
) {
  if (state.running && state.timer) {
    return getDemoSimulatorStatus();
  }

  const runtimeSettings = await getRuntimeSettings();
  const nextInterval = clampInterval(intervalMs ?? runtimeSettings.defaultDemoIntervalMs);
  const userId = await resolveAdminUserId(adminUserId);

  const acquired = await acquireDistributedLock(SIMULATOR_LOCK_KEY, SIMULATOR_LOCK_TTL_MS);
  if (!acquired) {
    throw new Error("Another backend instance currently owns the demo simulator.");
  }

  let matchId: string;

  if (targetMatchId && targetMatchId !== "demo") {
    if (!mongoose.Types.ObjectId.isValid(targetMatchId)) {
      throw new Error("Invalid match ID selected for simulation.");
    }
    const targetMatch = await Match.findById(targetMatchId).select("status").lean();
    if (!targetMatch) {
      throw new Error("Selected match not found.");
    }
    if (targetMatch.status === "completed") {
      throw new Error("Cannot simulate a completed match.");
    }
    matchId = targetMatchId;
    state.isCustomMatch = true;
    state.cycleId = randomUUID();
  } else {
    matchId = await ensureDemoMatch(adminUserId);
    state.isCustomMatch = false;
  }

  state.intervalMs = nextInterval;
  state.matchId = matchId;
  setMatchCycleId(matchId, state.cycleId);
  state.running = true;
  state.startedAt = new Date().toISOString();
  state.lastError = null;

  state.timer = setInterval(() => {
    void runTick(userId);
  }, state.intervalMs);

  void runTick(userId);

  return getDemoSimulatorStatus();
}

export function stopDemoSimulator() {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  state.running = false;
  void releaseDistributedLock(SIMULATOR_LOCK_KEY);
  return getDemoSimulatorStatus();
}

export async function createFreshDemoMatch(adminUserId?: string): Promise<string> {
  const [teamA, teamB] = await pickTwoRandomDemoTeams();
  const creatorId = await resolveAdminUserId(adminUserId);
  const created = await Match.create({
    title: `${teamA.name} vs ${teamB.name} — Live Demo T20`,
    teams: [teamA._id, teamB._id],
    playingXI: [
      { team: teamA._id, players: teamA.xi },
      { team: teamB._id, players: teamB.xi },
    ],
    format: "T20",
    venue: pick(DEMO_VENUES),
    startTime: new Date(),
    status: "upcoming",
    createdBy: creatorId,
  });

  state.matchId = created._id.toString();
  state.cycleId = randomUUID();
  state.lastResetAt = new Date().toISOString();
  state.pendingResetTicks = 0;
  setMatchCycleId(state.matchId, state.cycleId);
  return state.matchId;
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

  // Keep the previous demo match saved in MongoDB (still in progress/live) and create a brand new match
  state.isCustomMatch = false;
  const matchId = await createFreshDemoMatch(adminUserId);
  state.deliveriesGenerated = 0;

  return startDemoSimulator(adminUserId, intervalMs ?? state.intervalMs, matchId);
}

export function getDemoSimulatorStatus() {
  return {
    running: state.running,
    alias: state.isCustomMatch ? "custom" : "demo",
    isCustomMatch: state.isCustomMatch,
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
