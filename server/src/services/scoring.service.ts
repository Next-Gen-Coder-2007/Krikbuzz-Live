import mongoose from "mongoose";
import { Ball, type BallDocument, type ExtraType, type WicketKind } from "../models/ball.model.js";
import {
  Innings,
  type InningsDocument,
  type InningsEndReason,
} from "../models/innings.model.js";
import { Match } from "../models/match.model.js";
import { OverLock } from "../models/overLock.model.js";
import { Player } from "../models/player.model.js";
import { Team } from "../models/team.model.js";
import {
  calculateOversDecimal,
  calculateRequiredRunRate,
  calculateRunRate,
  computeDeliveryOutcome,
  computeMatchResult,
  formatOvers,
  getDefaultMaxOversForFormat,
  getMaxOversPerBowler,
  ScoringRuleError,
  type DeliveryInput,
} from "./scoring.engine.js";

function toObjectId(id: string, label: string): mongoose.Types.ObjectId {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ScoringRuleError(`Invalid ${label} ID.`, 400);
  }
  return new mongoose.Types.ObjectId(id);
}

function getPlayingXISet(
  match: { playingXI: { team: mongoose.Types.ObjectId; players: mongoose.Types.ObjectId[] }[] },
  teamId: string,
): Set<string> {
  const entry = match.playingXI.find((item) => item.team.toString() === teamId);
  return new Set((entry?.players ?? []).map((p) => p.toString()));
}

async function assertPlayerBelongsToTeam(
  playerId: string,
  teamId: string,
  match: { playingXI: { team: mongoose.Types.ObjectId; players: mongoose.Types.ObjectId[] }[] },
  label: string,
): Promise<void> {
  const playerObjectId = toObjectId(playerId, label);
  const xiSet = getPlayingXISet(match, teamId);

  if (xiSet.size > 0 && !xiSet.has(playerId)) {
    throw new ScoringRuleError(`${label} must be in the team's Playing XI.`, 400);
  }

  const player = await Player.findById(playerObjectId).select("displayName team").lean();
  if (!player) {
    throw new ScoringRuleError(`${label} not found.`, 404);
  }
  if (!player.team || player.team.toString() !== teamId) {
    throw new ScoringRuleError(`${label} (${player.displayName}) does not belong to this team.`, 400);
  }
}

export function formatInnings(innings: InningsDocument) {
  return {
    id: innings._id.toString(),
    matchId: innings.matchId.toString(),
    inningsNumber: innings.inningsNumber,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    maxOvers: innings.maxOvers,
    target: innings.target,
    status: innings.status,
    totalRuns: innings.totalRuns,
    wickets: innings.wickets,
    legalBalls: innings.legalBalls,
    overs: formatOvers(innings.legalBalls),
    oversDecimal: calculateOversDecimal(innings.legalBalls),
    runRate: calculateRunRate(innings.totalRuns, innings.legalBalls),
    requiredRunRate: calculateRequiredRunRate(
      innings.target,
      innings.totalRuns,
      innings.maxOvers,
      innings.legalBalls,
    ),
    extras: innings.extras,
    currentStriker: innings.currentStriker,
    currentNonStriker: innings.currentNonStriker,
    currentBowler: innings.currentBowler,
    lastOverBowler: innings.lastOverBowler,
    needsNewBatter: innings.needsNewBatter,
    needsNewBowler: innings.needsNewBowler,
    endReason: innings.endReason,
    lastBallSequence: innings.lastBallSequence,
    version: innings.version,
    createdAt: innings.createdAt.toISOString(),
    updatedAt: innings.updatedAt.toISOString(),
  };
}

export function formatBall(ball: BallDocument) {
  const extras = ball.extras
    ? {
        type: ball.extras.type,
        wide: ball.extras.wide,
        noBall: ball.extras.noBall,
        bye: ball.extras.bye,
        legBye: ball.extras.legBye,
        penalty: ball.extras.penalty,
        total: ball.extras.total,
      }
    : { type: "none", wide: 0, noBall: 0, bye: 0, legBye: 0, penalty: 0, total: 0 };

  const wicket = ball.wicket
    ? {
        isWicket: Boolean(ball.wicket.isWicket),
        ...(ball.wicket.kind ? { kind: ball.wicket.kind } : {}),
        ...(ball.wicket.playerOut ? { playerOut: ball.wicket.playerOut } : {}),
        ...(ball.wicket.fielder ? { fielder: ball.wicket.fielder } : {}),
      }
    : { isWicket: false };

  return {
    id: ball._id.toString(),
    matchId: ball.matchId.toString(),
    inningsId: ball.inningsId.toString(),
    inningsNumber: ball.inningsNumber,
    sequence: ball.sequence,
    ...(ball.clientEventId ? { clientEventId: ball.clientEventId } : {}),
    over: ball.over,
    ballInOver: ball.ballInOver,
    isLegalDelivery: ball.isLegalDelivery,
    striker: ball.striker,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extras,
    totalRuns: ball.totalRuns,
    bowlerRunsConceded: ball.bowlerRunsConceded,
    isBoundary: ball.isBoundary,
    boundaryType: ball.boundaryType,
    wicket,
    isBowlerWicket: ball.isBowlerWicket,
    strikeRotated: ball.strikeRotated,
    overCompleted: ball.overCompleted,
    inningsCompleted: ball.inningsCompleted,
    ...(ball.commentary ? { commentary: ball.commentary } : {}),
    recordedBy: ball.recordedBy ? ball.recordedBy.toString() : undefined,
    createdAt: ball.createdAt.toISOString(),
  };
}

export interface StartInningsInput {
  inningsNumber?: number | undefined;
  battingTeam: string;
  bowlingTeam: string;
  striker: string;
  nonStriker: string;
  bowler: string;
  maxOvers?: number | null | undefined;
  target?: number | null | undefined;
}

export async function startInnings(matchId: string, input: StartInningsInput) {
  const matchObjectId = toObjectId(matchId, "match");
  const match = await Match.findById(matchObjectId).lean();
  if (!match) {
    throw new ScoringRuleError("Match not found.", 404);
  }
  if (match.status === "completed") {
    throw new ScoringRuleError("Cannot start an innings for a completed match.", 400);
  }

  const matchTeamIds = new Set(match.teams.map((t) => t.toString()));
  if (!matchTeamIds.has(input.battingTeam) || !matchTeamIds.has(input.bowlingTeam)) {
    throw new ScoringRuleError("Batting and bowling teams must be the two match teams.", 400);
  }
  if (input.battingTeam === input.bowlingTeam) {
    throw new ScoringRuleError("Batting and bowling teams must be different.", 400);
  }
  if (input.striker === input.nonStriker) {
    throw new ScoringRuleError("Striker and non-striker must be different players.", 400);
  }

  await Promise.all([
    assertPlayerBelongsToTeam(input.striker, input.battingTeam, match, "Striker"),
    assertPlayerBelongsToTeam(input.nonStriker, input.battingTeam, match, "Non-striker"),
    assertPlayerBelongsToTeam(input.bowler, input.bowlingTeam, match, "Bowler"),
  ]);

  const existingInnings = await Innings.find({ matchId: matchObjectId })
    .sort({ inningsNumber: 1 })
    .lean();

  const active = existingInnings.find((inn) => inn.status === "in_progress");
  if (active) {
    throw new ScoringRuleError(
      `Innings ${active.inningsNumber} is already in progress. Complete it first.`,
      409,
    );
  }

  const maxAllowed = match.format === "TEST" ? 4 : 2;
  const expectedNextNumber = existingInnings.length + 1;
  const inningsNumber = input.inningsNumber ?? expectedNextNumber;
  if (inningsNumber < 1 || inningsNumber > maxAllowed) {
    throw new ScoringRuleError(
      `Invalid innings number ${inningsNumber} for ${match.format} match (max ${maxAllowed}).`,
      400,
    );
  }
  if (existingInnings.some((inn) => inn.inningsNumber === inningsNumber)) {
    throw new ScoringRuleError(`Innings ${inningsNumber} already exists for this match.`, 409);
  }
  if (inningsNumber !== expectedNextNumber) {
    throw new ScoringRuleError(
      `Cannot start Innings ${inningsNumber} before Innings ${expectedNextNumber} is completed.`,
      400,
    );
  }

  // Enforce team alternation across innings (no back-to-back innings by same team in limited overs)
  if (existingInnings.length > 0 && match.format !== "TEST") {
    const prev = existingInnings[existingInnings.length - 1]!;
    if (prev.battingTeam.toString() === input.battingTeam) {
      throw new ScoringRuleError(
        "Batting and bowling teams must alternate between innings.",
        400,
      );
    }
  }

  // Default maxOvers by format, and auto-calculate target for limited-overs chase & TEST 4th innings
  const maxOvers =
    input.maxOvers !== undefined ? input.maxOvers : getDefaultMaxOversForFormat(match.format);
  let target: number | null = input.target ?? null;

  if (target === null && match.format !== "TEST" && inningsNumber === 2) {
    const first = existingInnings.find((inn) => inn.inningsNumber === 1);
    if (first) {
      target = first.totalRuns + 1;
    }
  } else if (target === null && match.format === "TEST" && inningsNumber === 4) {
    const battingTeamRuns = existingInnings
      .filter((inn) => inn.battingTeam.toString() === input.battingTeam)
      .reduce((sum, inn) => sum + inn.totalRuns, 0);
    const bowlingTeamRuns = existingInnings
      .filter((inn) => inn.battingTeam.toString() === input.bowlingTeam)
      .reduce((sum, inn) => sum + inn.totalRuns, 0);
    if (bowlingTeamRuns >= battingTeamRuns) {
      target = bowlingTeamRuns - battingTeamRuns + 1;
    }
  }

  const session = await mongoose.startSession();
  try {
    let createdDoc: InningsDocument | null = null;
    await session.withTransaction(async () => {
      // Carry forward match-wide latest sequence so new innings never starts at stale 0
      const latestMatchBall = await Ball.findOne({ matchId: matchObjectId })
        .sort({ sequence: -1 })
        .select("sequence")
        .session(session)
        .lean();

      const [created] = await Innings.create(
        [
          {
            matchId: matchObjectId,
            inningsNumber,
            battingTeam: toObjectId(input.battingTeam, "battingTeam"),
            bowlingTeam: toObjectId(input.bowlingTeam, "bowlingTeam"),
            maxOvers,
            target,
            status: "in_progress",
            currentStriker: toObjectId(input.striker, "striker"),
            currentNonStriker: toObjectId(input.nonStriker, "nonStriker"),
            currentBowler: toObjectId(input.bowler, "bowler"),
            lastBallSequence: latestMatchBall?.sequence ?? 0,
          },
        ],
        { session },
      );
      createdDoc = created!;

      if (match.status !== "live") {
        await Match.updateOne(
          { _id: matchObjectId },
          { $set: { status: "live" } },
          { session },
        );
      }
    });

    return formatInnings(createdDoc!);
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
      throw new ScoringRuleError(
        `Innings ${inningsNumber} already exists for this match.`,
        409,
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

export interface RecordDeliveryRequest extends DeliveryInput {
  expectedSequence?: number | undefined;
  fielder?: string | undefined;
}

export async function recordDelivery(
  matchId: string,
  inningsNumber: number,
  userId: string,
  input: RecordDeliveryRequest,
) {
  const matchObjectId = toObjectId(matchId, "match");
  const userObjectId = toObjectId(userId, "user");

  // Idempotency shortcut if clientEventId was already recorded
  if (input.clientEventId) {
    const duplicate = await Ball.findOne({
      matchId: matchObjectId,
      clientEventId: input.clientEventId,
    });
    if (duplicate) {
      const currentInnings = await Innings.findById(duplicate.inningsId);
      return {
        ball: formatBall(duplicate),
        innings: currentInnings ? formatInnings(currentInnings) : null,
        idempotentReplay: true,
      };
    }
  }

  const session = await mongoose.startSession();
  try {
    let result: {
      ball: { sequence: number } & Record<string, unknown>;
      innings: ReturnType<typeof formatInnings>;
      idempotentReplay: boolean;
      matchCompleted: boolean;
      matchResult: Record<string, unknown> | null;
    } | null = null;

    await session.withTransaction(async () => {
      const match = await Match.findById(matchObjectId).session(session).lean();
      if (!match) {
        throw new ScoringRuleError("Match not found.", 404);
      }
      if (match.status === "completed") {
        throw new ScoringRuleError(
          "This match is already completed and cannot accept more deliveries.",
          409,
        );
      }

      const innings = await Innings.findOne({
        matchId: matchObjectId,
        inningsNumber,
      }).session(session);

      if (!innings) {
        throw new ScoringRuleError(`Innings ${inningsNumber} not found.`, 404);
      }
      if (innings.status !== "in_progress") {
        throw new ScoringRuleError(`Innings ${inningsNumber} is already completed.`, 400);
      }
      if (innings.needsNewBatter || !innings.currentStriker || !innings.currentNonStriker) {
        throw new ScoringRuleError("Select the next batter before recording the next delivery.", 400);
      }
      if (innings.needsNewBowler || !innings.currentBowler) {
        throw new ScoringRuleError("Select the next bowler before recording the next delivery.", 400);
      }

      const lastMatchBall = await Ball.findOne({ matchId: matchObjectId })
        .sort({ sequence: -1 })
        .select("sequence")
        .session(session)
        .lean();

      const nextSequence = (lastMatchBall?.sequence ?? 0) + 1;

      if (
        input.expectedSequence !== undefined &&
        (lastMatchBall?.sequence ?? 0) !== input.expectedSequence
      ) {
        throw new ScoringRuleError(
          `Concurrent update conflict: expected sequence ${input.expectedSequence}, but current sequence is ${lastMatchBall?.sequence ?? 0}.`,
          409,
        );
      }

      const strikerId = innings.currentStriker.toString();
      const nonStrikerId = innings.currentNonStriker.toString();
      const bowlerId = innings.currentBowler.toString();

      const outcome = computeDeliveryOutcome(
        {
          totalRuns: innings.totalRuns,
          wickets: innings.wickets,
          legalBalls: innings.legalBalls,
          maxOvers: innings.maxOvers,
          target: innings.target,
          currentStriker: strikerId,
          currentNonStriker: nonStrikerId,
          currentBowler: bowlerId,
          extras: innings.extras,
        },
        input,
      );

      const wicketSubdoc: {
        isWicket: boolean;
        kind?: WicketKind;
        playerOut?: mongoose.Types.ObjectId;
        fielder?: mongoose.Types.ObjectId;
      } = { isWicket: outcome.isWicket };

      if (outcome.isWicket && outcome.wicketKind) {
        wicketSubdoc.kind = outcome.wicketKind;
      }
      if (outcome.isWicket && outcome.playerOut) {
        wicketSubdoc.playerOut = toObjectId(outcome.playerOut, "playerOut");
      }
      if (outcome.isWicket && outcome.fielder) {
        wicketSubdoc.fielder = toObjectId(outcome.fielder, "fielder");
      }

      const [ballDoc] = await Ball.create(
        [
          {
            matchId: matchObjectId,
            inningsId: innings._id,
            inningsNumber,
            sequence: nextSequence,
            ...(input.clientEventId ? { clientEventId: input.clientEventId } : {}),
            over: outcome.over,
            ballInOver: outcome.ballInOver,
            isLegalDelivery: outcome.isLegalDelivery,
            striker: innings.currentStriker,
            nonStriker: innings.currentNonStriker,
            bowler: innings.currentBowler,
            runsOffBat: outcome.runsOffBat,
            extras: outcome.extras,
            totalRuns: outcome.totalRuns,
            bowlerRunsConceded: outcome.bowlerRunsConceded,
            isBoundary: outcome.isBoundary,
            boundaryType: outcome.boundaryType,
            wicket: wicketSubdoc,
            isBowlerWicket: outcome.isBowlerWicket,
            strikeRotated: outcome.strikeRotated,
            overCompleted: outcome.overCompleted,
            inningsCompleted: outcome.inningsCompleted,
            ...(input.commentary ? { commentary: input.commentary } : {}),
            recordedBy: userObjectId,
          },
        ],
        { session },
      );

      // Atomically lock this over's shared OverLock document inside the scoring transaction
      // so concurrent `submitPrediction()` transactions serialize cleanly via WriteConflict.
      await OverLock.findOneAndUpdate(
        {
          matchId: matchObjectId,
          inningsNumber,
          over: outcome.over,
        },
        {
          $set: { locked: true, lockedAt: new Date() },
          $inc: { version: 1 },
          $setOnInsert: {
            matchId: matchObjectId,
            inningsNumber,
            over: outcome.over,
          },
        },
        { upsert: true, session, returnDocument: "after" },
      );

      // Optimistic version check ensures two concurrent requests cannot overwrite each other
      const dismissedToAdd =
        outcome.isWicket && outcome.playerOut
          ? [toObjectId(outcome.playerOut, "playerOut")]
          : [];

      const updateSet: Record<string, unknown> = {
        totalRuns: outcome.nextTotalRuns,
        wickets: outcome.nextWickets,
        legalBalls: outcome.nextLegalBalls,
        extras: outcome.nextExtras,
        currentStriker: outcome.nextStriker ? new mongoose.Types.ObjectId(outcome.nextStriker) : null,
        currentNonStriker: outcome.nextNonStriker
          ? new mongoose.Types.ObjectId(outcome.nextNonStriker)
          : null,
        currentBowler: outcome.nextBowler ? new mongoose.Types.ObjectId(outcome.nextBowler) : null,
        needsNewBatter: outcome.needsNewBatter,
        needsNewBowler: outcome.needsNewBowler,
        lastBallSequence: nextSequence,
      };

      if (outcome.lastOverBowler) {
        updateSet.lastOverBowler = new mongoose.Types.ObjectId(outcome.lastOverBowler);
      }
      if (outcome.inningsCompleted) {
        updateSet.status = "completed";
        updateSet.endReason = outcome.endReason;
      }

      const updatedInnings = await Innings.findOneAndUpdate(
        { _id: innings._id, version: innings.version },
        {
          $set: updateSet,
          $inc: { version: 1 },
          ...(dismissedToAdd.length > 0
            ? { $addToSet: { dismissedPlayers: { $each: dismissedToAdd } } }
            : {}),
        },
        { session, returnDocument: "after", runValidators: true },
      );

      if (!updatedInnings) {
        throw new ScoringRuleError(
          "Concurrent scoring conflict detected. Please refresh and retry.",
          409,
        );
      }

      // Mark match completed when chase ends or final innings finishes
      let matchCompleted = false;
      let matchResultPayload: Record<string, unknown> | null = null;
      if (
        outcome.inningsCompleted &&
        (outcome.endReason === "target_reached" ||
          (match.format !== "TEST" && inningsNumber >= 2) ||
          (match.format === "TEST" && inningsNumber >= 4))
      ) {
        const allInnings = await Innings.find({ matchId: matchObjectId })
          .sort({ inningsNumber: 1 })
          .session(session)
          .lean();
        const teamDocs = await Team.find({ _id: { $in: match.teams } })
          .select("name shortName")
          .session(session)
          .lean();

        const computed = computeMatchResult(
          match.format,
          teamDocs.map((t) => ({ id: t._id.toString(), name: t.name, shortName: t.shortName })),
          allInnings.map((i) => ({
            inningsNumber: i.inningsNumber,
            battingTeamId: i.battingTeam.toString(),
            totalRuns: i._id.toString() === updatedInnings._id.toString() ? updatedInnings.totalRuns : i.totalRuns,
            wickets: i._id.toString() === updatedInnings._id.toString() ? updatedInnings.wickets : i.wickets,
            endReason: i._id.toString() === updatedInnings._id.toString() ? updatedInnings.endReason : i.endReason,
          })),
        );
        const completedAt = new Date();
        await Match.updateOne(
          { _id: matchObjectId },
          {
            $set: {
              status: "completed",
              result: {
                winnerTeamId: computed.winnerTeamId
                  ? new mongoose.Types.ObjectId(computed.winnerTeamId)
                  : null,
                winnerName: computed.winnerName,
                winnerShortName: computed.winnerShortName,
                margin: computed.margin,
                summary: computed.summary,
                isTie: computed.isTie,
                completedAt,
              },
            },
          },
          { session },
        );
        matchCompleted = true;
        matchResultPayload = {
          ...computed,
          completedAt: completedAt.toISOString(),
        };
      }

      // Hydrate player summaries in a single query so WS clients and AI commentary always get real names
      const playerIdSet = new Set<string>([
        ballDoc!.striker.toString(),
        ballDoc!.nonStriker.toString(),
        ballDoc!.bowler.toString(),
      ]);
      if (ballDoc!.wicket?.playerOut) playerIdSet.add(ballDoc!.wicket.playerOut.toString());
      if (ballDoc!.wicket?.fielder) playerIdSet.add(ballDoc!.wicket.fielder.toString());

      const playerDocs = await Player.find({
        _id: { $in: Array.from(playerIdSet).map((id) => new mongoose.Types.ObjectId(id)) },
      })
        .select("displayName fullName role")
        .session(session)
        .lean();
      const playerMap = new Map(playerDocs.map((p) => [p._id.toString(), p]));
      const pickPlayer = (id: mongoose.Types.ObjectId | undefined | null) => {
        if (!id) return undefined;
        const found = playerMap.get(id.toString());
        return found
          ? {
              _id: found._id.toString(),
              displayName: found.displayName,
              fullName: found.fullName,
              role: found.role,
            }
          : id.toString();
      };

      const rawBall = formatBall(ballDoc!);
      const hydratedBall = {
        ...rawBall,
        striker: pickPlayer(ballDoc!.striker) ?? rawBall.striker.toString(),
        nonStriker: pickPlayer(ballDoc!.nonStriker) ?? rawBall.nonStriker.toString(),
        bowler: pickPlayer(ballDoc!.bowler) ?? rawBall.bowler.toString(),
        wicket: rawBall.wicket.isWicket
          ? {
              isWicket: true,
              ...(rawBall.wicket.kind ? { kind: rawBall.wicket.kind } : {}),
              ...(ballDoc!.wicket?.playerOut
                ? { playerOut: pickPlayer(ballDoc!.wicket.playerOut) ?? ballDoc!.wicket.playerOut.toString() }
                : {}),
              ...(ballDoc!.wicket?.fielder
                ? { fielder: pickPlayer(ballDoc!.wicket.fielder) ?? ballDoc!.wicket.fielder.toString() }
                : {}),
            }
          : { isWicket: false },
      };

      result = {
        ball: hydratedBall,
        innings: formatInnings(updatedInnings),
        idempotentReplay: false,
        matchCompleted,
        matchResult: matchResultPayload,
      };
    });

    return result!;
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
      throw new ScoringRuleError(
        "Duplicate delivery detected (sequence or clientEventId conflict).",
        409,
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

export async function setNextBatter(
  matchId: string,
  inningsNumber: number,
  playerId: string,
) {
  const matchObjectId = toObjectId(matchId, "match");
  const [match, innings] = await Promise.all([
    Match.findById(matchObjectId).lean(),
    Innings.findOne({ matchId: matchObjectId, inningsNumber }),
  ]);

  if (!match) throw new ScoringRuleError("Match not found.", 404);
  if (!innings) throw new ScoringRuleError(`Innings ${inningsNumber} not found.`, 404);
  if (innings.status !== "in_progress") {
    throw new ScoringRuleError(`Innings ${inningsNumber} is completed.`, 400);
  }
  if (!innings.needsNewBatter && innings.currentStriker && innings.currentNonStriker) {
    throw new ScoringRuleError("No replacement batter is currently required.", 400);
  }

  await assertPlayerBelongsToTeam(
    playerId,
    innings.battingTeam.toString(),
    match,
    "New batter",
  );

  if (
    innings.currentStriker?.toString() === playerId ||
    innings.currentNonStriker?.toString() === playerId
  ) {
    throw new ScoringRuleError("This player is already at the crease.", 400);
  }

  if (innings.dismissedPlayers.some((id) => id.toString() === playerId)) {
    throw new ScoringRuleError("A dismissed player cannot bat again in this innings.", 400);
  }

  const playerObjId = new mongoose.Types.ObjectId(playerId);
  const updateSet: Record<string, unknown> = { needsNewBatter: false };
  if (!innings.currentStriker) {
    updateSet.currentStriker = playerObjId;
  } else {
    updateSet.currentNonStriker = playerObjId;
  }

  const updated = await Innings.findOneAndUpdate(
    { _id: innings._id, version: innings.version },
    { $set: updateSet, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true },
  );

  if (!updated) {
    throw new ScoringRuleError(
      "Concurrent batter update conflict. Please refresh and retry.",
      409,
    );
  }

  return formatInnings(updated);
}

export async function setNextBowler(
  matchId: string,
  inningsNumber: number,
  playerId: string,
) {
  const matchObjectId = toObjectId(matchId, "match");
  const [match, innings] = await Promise.all([
    Match.findById(matchObjectId).lean(),
    Innings.findOne({ matchId: matchObjectId, inningsNumber }),
  ]);

  if (!match) throw new ScoringRuleError("Match not found.", 404);
  if (!innings) throw new ScoringRuleError(`Innings ${inningsNumber} not found.`, 404);
  if (innings.status !== "in_progress") {
    throw new ScoringRuleError(`Innings ${inningsNumber} is completed.`, 400);
  }

  await assertPlayerBelongsToTeam(
    playerId,
    innings.bowlingTeam.toString(),
    match,
    "New bowler",
  );

  if (innings.needsNewBowler && innings.lastOverBowler?.toString() === playerId) {
    throw new ScoringRuleError("The same bowler cannot bowl consecutive overs.", 400);
  }

  // Enforce centralized format-specific bowling quota (e.g. T20 max 4 ov, ODI max 10 ov)
  const maxOversPerBowler = getMaxOversPerBowler(match.format, innings.maxOvers);
  if (maxOversPerBowler !== null) {
    const bowlerLegalBalls = await Ball.countDocuments({
      inningsId: innings._id,
      bowler: new mongoose.Types.ObjectId(playerId),
      isLegalDelivery: true,
    });
    if (bowlerLegalBalls >= maxOversPerBowler * 6) {
      throw new ScoringRuleError(
        `Bowler has reached the maximum quota of ${maxOversPerBowler} overs for this match.`,
        400,
      );
    }
  }

  const updated = await Innings.findOneAndUpdate(
    { _id: innings._id, version: innings.version },
    {
      $set: {
        currentBowler: new mongoose.Types.ObjectId(playerId),
        needsNewBowler: false,
      },
      $inc: { version: 1 },
    },
    { returnDocument: "after", runValidators: true },
  );

  if (!updated) {
    throw new ScoringRuleError(
      "Concurrent bowler update conflict. Please refresh and retry.",
      409,
    );
  }

  return formatInnings(updated);
}

export async function completeInnings(
  matchId: string,
  inningsNumber: number,
  reason: InningsEndReason = "manual",
) {
  const matchObjectId = toObjectId(matchId, "match");
  const session = await mongoose.startSession();
  try {
    let resultDoc: InningsDocument | null = null;
    let matchCompleted = false;
    let matchResultPayload: Record<string, unknown> | null = null;
    await session.withTransaction(async () => {
      // Execute sequentially: MongoDB replica-set transactions forbid concurrent ops on the same session
      const match = await Match.findById(matchObjectId).session(session).lean();
      const innings = await Innings.findOne({ matchId: matchObjectId, inningsNumber }).session(session);

      if (!match) throw new ScoringRuleError("Match not found.", 404);
      if (match.status === "completed") {
        throw new ScoringRuleError("This match is already completed.", 409);
      }
      if (!innings) throw new ScoringRuleError(`Innings ${inningsNumber} not found.`, 404);
      if (innings.status === "completed") {
        throw new ScoringRuleError(`Innings ${inningsNumber} is already completed.`, 400);
      }

      const updated = await Innings.findOneAndUpdate(
        { _id: innings._id, version: innings.version },
        {
          $set: {
            status: "completed",
            endReason: reason,
            needsNewBatter: false,
            needsNewBowler: false,
          },
          $inc: { version: 1 },
        },
        { session, returnDocument: "after", runValidators: true },
      );

      if (!updated) {
        throw new ScoringRuleError(
          "Concurrent innings completion conflict. Please refresh and retry.",
          409,
        );
      }

      if (
        (match.format !== "TEST" && inningsNumber >= 2) ||
        (match.format === "TEST" && inningsNumber >= 4)
      ) {
        const allInnings = await Innings.find({ matchId: matchObjectId })
          .sort({ inningsNumber: 1 })
          .session(session)
          .lean();
        const teamDocs = await Team.find({ _id: { $in: match.teams } })
          .select("name shortName")
          .session(session)
          .lean();

        const computed = computeMatchResult(
          match.format,
          teamDocs.map((t) => ({ id: t._id.toString(), name: t.name, shortName: t.shortName })),
          allInnings.map((i) => ({
            inningsNumber: i.inningsNumber,
            battingTeamId: i.battingTeam.toString(),
            totalRuns: i.totalRuns,
            wickets: i.wickets,
            endReason: i.endReason,
          })),
        );
        const completedAt = new Date();
        await Match.updateOne(
          { _id: matchObjectId },
          {
            $set: {
              status: "completed",
              result: {
                winnerTeamId: computed.winnerTeamId
                  ? new mongoose.Types.ObjectId(computed.winnerTeamId)
                  : null,
                winnerName: computed.winnerName,
                winnerShortName: computed.winnerShortName,
                margin: computed.margin,
                summary: computed.summary,
                isTie: computed.isTie,
                completedAt,
              },
            },
          },
          { session },
        );
        matchCompleted = true;
        matchResultPayload = {
          ...computed,
          completedAt: completedAt.toISOString(),
        };
      }

      resultDoc = updated;
    });

    const formatted = formatInnings(resultDoc!);
    return matchCompleted
      ? { ...formatted, matchCompleted: true, matchResult: matchResultPayload }
      : formatted;
  } finally {
    await session.endSession();
  }
}

export async function getBallHistory(
  matchId: string,
  options: {
    since?: number | undefined;
    inningsNumber?: number | undefined;
    over?: number | undefined;
    page?: number | undefined;
    limit?: number | undefined;
    order?: "asc" | "desc" | undefined;
  },
) {
  const matchObjectId = toObjectId(matchId, "match");
  const filter: Record<string, unknown> = { matchId: matchObjectId };
  if (options.inningsNumber !== undefined) filter.inningsNumber = options.inningsNumber;
  if (options.over !== undefined) filter.over = options.over;

  // Sequence-based replay contract: return every ball after `since` in ascending order without pagination
  if (options.since !== undefined) {
    filter.sequence = { $gt: options.since };
    const balls = await Ball.find(filter)
      .sort({ sequence: 1 })
      .populate("striker", "displayName fullName role")
      .populate("nonStriker", "displayName fullName role")
      .populate("bowler", "displayName fullName role")
      .populate("wicket.playerOut", "displayName fullName")
      .populate("wicket.fielder", "displayName fullName");

    return {
      balls: balls.map(formatBall),
    };
  }

  const page = options.page ?? 1;
  const limit = options.limit ?? 30;
  const sortDir = options.order === "asc" ? 1 : -1;
  const skip = (page - 1) * limit;

  const [total, balls] = await Promise.all([
    Ball.countDocuments(filter),
    Ball.find(filter)
      .sort({ sequence: sortDir })
      .skip(skip)
      .limit(limit)
      .populate("striker", "displayName fullName role")
      .populate("nonStriker", "displayName fullName role")
      .populate("bowler", "displayName fullName role")
      .populate("wicket.playerOut", "displayName fullName")
      .populate("wicket.fielder", "displayName fullName"),
  ]);

  return {
    balls: balls.map(formatBall),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

interface BatterRow {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string;
  order: number;
}

interface BowlerRow {
  playerId: string;
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
}

export async function buildScorecard(matchId: string) {
  const matchObjectId = toObjectId(matchId, "match");
  const match = await Match.findById(matchObjectId)
    .populate("teams", "name shortName logo primaryColor country countryCode")
    .lean();

  if (!match) {
    throw new ScoringRuleError("Match not found.", 404);
  }

  const inningsList = await Innings.find({ matchId: matchObjectId })
    .populate("battingTeam", "name shortName logo primaryColor")
    .populate("bowlingTeam", "name shortName logo primaryColor")
    .sort({ inningsNumber: 1 });

  const allBalls = await Ball.find({ matchId: matchObjectId })
    .sort({ sequence: 1 })
    .populate("striker", "displayName fullName")
    .populate("nonStriker", "displayName fullName")
    .populate("bowler", "displayName fullName")
    .populate("wicket.playerOut", "displayName fullName")
    .populate("wicket.fielder", "displayName fullName")
    .lean();

  const getPlayerName = (p: unknown): { id: string; name: string } => {
    if (p && typeof p === "object" && "displayName" in p && "_id" in p) {
      const obj = p as { _id: mongoose.Types.ObjectId; displayName: string };
      return { id: obj._id.toString(), name: obj.displayName };
    }
    return { id: String(p ?? ""), name: "Unknown" };
  };

  const formattedInnings = inningsList.map((inn) => {
    const balls = allBalls.filter((b) => b.inningsId.toString() === inn._id.toString());

    const batterMap = new Map<string, BatterRow>();
    const bowlerMap = new Map<string, BowlerRow>();
    const overRunsByBowler = new Map<string, { bowlerId: string; runs: number; legalBalls: number }>();
    const fallOfWickets: {
      wicketNumber: number;
      runs: number;
      overs: string;
      playerOut: string;
      kind: string;
    }[] = [];

    let orderCounter = 1;
    let runningRuns = 0;
    let runningLegalBalls = 0;
    let runningWickets = 0;

    const ensureBatter = (id: string, name: string): BatterRow => {
      let row = batterMap.get(id);
      if (!row) {
        row = {
          playerId: id,
          name,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: false,
          dismissal: "not out",
          order: orderCounter++,
        };
        batterMap.set(id, row);
      }
      return row;
    };

    const ensureBowler = (id: string, name: string): BowlerRow => {
      let row = bowlerMap.get(id);
      if (!row) {
        row = {
          playerId: id,
          name,
          legalBalls: 0,
          overs: "0.0",
          maidens: 0,
          runs: 0,
          wickets: 0,
          wides: 0,
          noBalls: 0,
          economy: 0,
        };
        bowlerMap.set(id, row);
      }
      return row;
    };

    for (const ball of balls) {
      const striker = getPlayerName(ball.striker);
      const nonStriker = getPlayerName(ball.nonStriker);
      const bowler = getPlayerName(ball.bowler);

      const batterRow = ensureBatter(striker.id, striker.name);
      ensureBatter(nonStriker.id, nonStriker.name);
      const bowlerRow = ensureBowler(bowler.id, bowler.name);

      const extraType: ExtraType = ball.extras.type;

      // Batter stats: wides & penalty do NOT count as a ball faced
      if (extraType !== "wide" && extraType !== "penalty") {
        batterRow.balls += 1;
      }
      batterRow.runs += ball.runsOffBat;
      if (ball.boundaryType === "four") batterRow.fours += 1;
      if (ball.boundaryType === "six") batterRow.sixes += 1;

      // Bowler stats: exclude byes, leg-byes, penalty
      if (ball.isLegalDelivery) bowlerRow.legalBalls += 1;
      bowlerRow.runs += ball.bowlerRunsConceded;
      bowlerRow.wides += ball.extras.wide;
      bowlerRow.noBalls += ball.extras.noBall;
      if (ball.isBowlerWicket) bowlerRow.wickets += 1;

      const overKey = `${ball.over}:${bowler.id}`;
      const overEntry = overRunsByBowler.get(overKey) ?? {
        bowlerId: bowler.id,
        runs: 0,
        legalBalls: 0,
      };
      overEntry.runs += ball.bowlerRunsConceded;
      if (ball.isLegalDelivery) overEntry.legalBalls += 1;
      overRunsByBowler.set(overKey, overEntry);

      runningRuns += ball.totalRuns;
      if (ball.isLegalDelivery) runningLegalBalls += 1;

      if (ball.wicket?.isWicket) {
        runningWickets += 1;
        const outPlayer = getPlayerName(ball.wicket.playerOut);
        const outRow = ensureBatter(outPlayer.id, outPlayer.name);
        outRow.isOut = true;
        const fielder = ball.wicket.fielder ? getPlayerName(ball.wicket.fielder).name : null;
        const kind = ball.wicket.kind ?? "out";
        outRow.dismissal =
          kind === "caught" && fielder
            ? `c ${fielder} b ${bowler.name}`
            : kind === "run_out" && fielder
              ? `run out (${fielder})`
              : kind === "stumped" && fielder
                ? `st ${fielder} b ${bowler.name}`
                : kind === "bowled"
                  ? `b ${bowler.name}`
                  : kind === "lbw"
                    ? `lbw b ${bowler.name}`
                    : kind.replace(/_/g, " ");

        fallOfWickets.push({
          wicketNumber: runningWickets,
          runs: runningRuns,
          overs: formatOvers(runningLegalBalls),
          playerOut: outPlayer.name,
          kind,
        });
      }
    }

    // Count maidens (6 legal balls, 0 bowler-conceded runs)
    for (const entry of overRunsByBowler.values()) {
      if (entry.legalBalls === 6 && entry.runs === 0) {
        const b = bowlerMap.get(entry.bowlerId);
        if (b) b.maidens += 1;
      }
    }

    const batting = Array.from(batterMap.values())
      .sort((a, b) => a.order - b.order)
      .map(({ order: _order, ...row }) => ({
        ...row,
        strikeRate: row.balls > 0 ? Number(((row.runs * 100) / row.balls).toFixed(2)) : 0,
      }));

    const bowling = Array.from(bowlerMap.values()).map((row) => ({
      ...row,
      overs: formatOvers(row.legalBalls),
      economy: calculateRunRate(row.runs, row.legalBalls),
    }));

    return {
      ...formatInnings(inn),
      batting,
      bowling,
      fallOfWickets,
    };
  });

  let formattedResult = match.result
    ? {
        winnerTeamId: match.result.winnerTeamId?.toString() ?? null,
        winnerName: match.result.winnerName ?? null,
        winnerShortName: match.result.winnerShortName ?? null,
        margin: match.result.margin,
        summary: match.result.summary,
        isTie: Boolean(match.result.isTie),
        completedAt:
          match.result.completedAt instanceof Date
            ? match.result.completedAt.toISOString()
            : String(match.result.completedAt),
      }
    : null;

  // Backfill/compute result on the fly for matches completed before result persistence existed
  if (match.status === "completed" && !formattedResult && formattedInnings.length > 0) {
    const teamInfos = (
      match.teams as unknown as { _id: mongoose.Types.ObjectId; name: string; shortName: string }[]
    ).map((t) => ({
      id: t._id.toString(),
      name: t.name,
      shortName: t.shortName,
    }));
    const computed = computeMatchResult(
      match.format,
      teamInfos,
      formattedInnings.map((inn) => ({
        inningsNumber: inn.inningsNumber,
        battingTeamId:
          typeof inn.battingTeam === "object" && inn.battingTeam !== null
            ? (inn.battingTeam as { _id?: mongoose.Types.ObjectId })._id?.toString() ?? ""
            : String(inn.battingTeam),
        totalRuns: inn.totalRuns,
        wickets: inn.wickets,
        endReason: inn.endReason,
      })),
    );
    formattedResult = {
      ...computed,
      completedAt: match.updatedAt.toISOString(),
    };
  }

  return {
    match: {
      id: match._id.toString(),
      title: match.title,
      format: match.format,
      venue: match.venue,
      startTime: match.startTime.toISOString(),
      status: match.status,
      result: formattedResult,
      teams: match.teams,
    },
    innings: formattedInnings,
  };
}
