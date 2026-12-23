import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Ball } from "../models/ball.model.js";
import { Innings } from "../models/innings.model.js";
import { Prediction } from "../models/prediction.model.js";
import {
  MATCH_FORMATS,
  MATCH_STATUSES,
  Match,
  type IMatch,
} from "../models/match.model.js";
import { Player } from "../models/player.model.js";
import { Team } from "../models/team.model.js";
import { OverLock } from "../models/overLock.model.js";
import { deleteCommentaryForMatch } from "../services/commentary.service.js";

const playingXIEntrySchema = z.object({
  team: z.string().trim().min(1, "Team ID is required for Playing XI."),
  players: z
    .array(z.string().trim().min(1))
    .max(11, "A team's Playing XI cannot have more than 11 players."),
});

const dateStringSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), "Enter a valid start date and time.");

const createMatchSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Match title must be at least 3 characters.")
    .max(120, "Match title must be 120 characters or fewer."),
  teams: z
    .array(z.string().trim().min(1))
    .length(2, "A match must have exactly two teams."),
  playingXI: z.array(playingXIEntrySchema).max(2).optional().default([]),
  format: z.enum(MATCH_FORMATS),
  venue: z
    .string()
    .trim()
    .min(2, "Venue must be at least 2 characters.")
    .max(120, "Venue must be 120 characters or fewer."),
  startTime: dateStringSchema,
  status: z.enum(MATCH_STATUSES).optional().default("upcoming"),
});

const updateMatchSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Match title must be at least 3 characters.")
      .max(120, "Match title must be 120 characters or fewer.")
      .optional(),
    teams: z
      .array(z.string().trim().min(1))
      .length(2, "A match must have exactly two teams.")
      .optional(),
    playingXI: z.array(playingXIEntrySchema).max(2).optional(),
    format: z.enum(MATCH_FORMATS).optional(),
    venue: z
      .string()
      .trim()
      .min(2, "Venue must be at least 2 characters.")
      .max(120, "Venue must be 120 characters or fewer.")
      .optional(),
    startTime: dateStringSchema.optional(),
    status: z.enum(MATCH_STATUSES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

const listMatchesQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.enum(MATCH_STATUSES).optional(),
  format: z.enum(MATCH_FORMATS).optional(),
  team: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getParamId(raw: string | string[] | undefined): string | null {
  if (typeof raw !== "string") return null;
  return mongoose.Types.ObjectId.isValid(raw) ? raw : null;
}

interface PopulatedTeam {
  _id: mongoose.Types.ObjectId;
  name: string;
  shortName: string;
  country: string;
  countryCode: string;
  logo?: string;
  primaryColor?: string;
  status: string;
}

interface PopulatedPlayer {
  _id: mongoose.Types.ObjectId;
  fullName: string;
  displayName: string;
  role: string;
  profileImage?: string;
  battingStyle: string;
  bowlingStyle: string;
  team?: mongoose.Types.ObjectId;
}

interface PopulatedUser {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
}

function formatTeamRef(team: PopulatedTeam) {
  return {
    id: team._id.toString(),
    name: team.name,
    shortName: team.shortName,
    country: team.country,
    countryCode: team.countryCode,
    status: team.status,
    ...(team.logo ? { logo: team.logo } : {}),
    ...(team.primaryColor ? { primaryColor: team.primaryColor } : {}),
  };
}

function formatMatch(match: IMatch & { _id: mongoose.Types.ObjectId }) {
  const populatedTeams = (match.teams as unknown as PopulatedTeam[]).map((t) =>
    formatTeamRef(t),
  );

  const playingXI = match.playingXI.map((entry) => {
    const teamId = entry.team.toString();
    const players = (entry.players as unknown as PopulatedPlayer[]).map((p) => ({
      id: p._id.toString(),
      fullName: p.fullName,
      displayName: p.displayName,
      role: p.role,
      battingStyle: p.battingStyle,
      bowlingStyle: p.bowlingStyle,
      ...(p.profileImage ? { profileImage: p.profileImage } : {}),
      ...(p.team ? { teamId: p.team.toString() } : {}),
    }));
    return { team: teamId, players };
  });

  const rawCreator = match.createdBy as unknown as PopulatedUser | mongoose.Types.ObjectId;
  const createdBy =
    rawCreator && typeof rawCreator === "object" && "name" in rawCreator
      ? {
          id: rawCreator._id.toString(),
          name: rawCreator.name,
          email: rawCreator.email,
        }
      : { id: rawCreator.toString() };

  return {
    id: match._id.toString(),
    title: match.title,
    teams: populatedTeams,
    playingXI,
    format: match.format,
    venue: match.venue,
    startTime: match.startTime.toISOString(),
    status: match.status,
    result: match.result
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
      : null,
    createdBy,
    createdAt: match.createdAt.toISOString(),
    updatedAt: match.updatedAt.toISOString(),
  };
}

async function validateTeamsAndPlayingXI(
  teamIds: string[],
  playingXI: { team: string; players: string[] }[],
): Promise<{ error: string; status: number } | null> {
  if (teamIds.length !== 2) {
    return { status: 400, error: "A match must have exactly two teams." };
  }

  const [teamAId, teamBId] = teamIds as [string, string];
  if (!mongoose.Types.ObjectId.isValid(teamAId) || !mongoose.Types.ObjectId.isValid(teamBId)) {
    return { status: 400, error: "One or more team IDs are invalid." };
  }

  if (teamAId === teamBId) {
    return { status: 400, error: "A match must have two different teams." };
  }

  const teams = await Team.find({ _id: { $in: [teamAId, teamBId] } })
    .select("name status")
    .lean();

  if (teams.length !== 2) {
    return { status: 404, error: "One or both selected teams do not exist." };
  }

  for (const team of teams) {
    if (team.status !== "active") {
      return {
        status: 400,
        error: `Team "${team.name}" is inactive and cannot be added to a match.`,
      };
    }
  }

  const teamNameMap = new Map(teams.map((t) => [t._id.toString(), t.name]));
  const allowedTeams = new Set([teamAId, teamBId]);
  const seenTeamsInXI = new Set<string>();
  const allPlayerIds: string[] = [];
  const seenPlayerIds = new Set<string>();

  for (const entry of playingXI) {
    if (!mongoose.Types.ObjectId.isValid(entry.team) || !allowedTeams.has(entry.team)) {
      return {
        status: 400,
        error: "Playing XI entries must belong to the two selected match teams.",
      };
    }

    if (seenTeamsInXI.has(entry.team)) {
      return {
        status: 400,
        error: "Duplicate Playing XI entry for the same team.",
      };
    }
    seenTeamsInXI.add(entry.team);

    if (entry.players.length > 11) {
      return {
        status: 400,
        error: `Team "${teamNameMap.get(entry.team)}" cannot have more than 11 players in Playing XI.`,
      };
    }

    for (const playerId of entry.players) {
      if (!mongoose.Types.ObjectId.isValid(playerId)) {
        return { status: 400, error: "One or more player IDs are invalid." };
      }
      if (seenPlayerIds.has(playerId)) {
        return {
          status: 400,
          error: "Duplicate players are not allowed in a match.",
        };
      }
      seenPlayerIds.add(playerId);
      allPlayerIds.push(playerId);
    }
  }

  if (allPlayerIds.length > 0) {
    const players = await Player.find({ _id: { $in: allPlayerIds } })
      .select("displayName team")
      .lean();

    if (players.length !== allPlayerIds.length) {
      return { status: 404, error: "One or more selected players do not exist." };
    }

    const playerMap = new Map(players.map((p) => [p._id.toString(), p]));

    for (const entry of playingXI) {
      const teamName = teamNameMap.get(entry.team) ?? "selected team";
      for (const playerId of entry.players) {
        const player = playerMap.get(playerId);
        if (!player || !player.team || player.team.toString() !== entry.team) {
          return {
            status: 400,
            error: `Player "${player?.displayName ?? playerId}" does not belong to ${teamName}.`,
          };
        }
      }
    }
  }

  return null;
}

function normalizePlayingXI(
  teamIds: string[],
  playingXI: { team: string; players: string[] }[],
) {
  const byTeam = new Map(playingXI.map((entry) => [entry.team, entry.players]));
  return teamIds.map((team) => ({
    team,
    players: byTeam.get(team) ?? [],
  }));
}

const MATCH_POPULATE = [
  { path: "teams", select: "name shortName country countryCode logo primaryColor status" },
  {
    path: "playingXI.players",
    select: "fullName displayName role profileImage battingStyle bowlingStyle team",
  },
  { path: "createdBy", select: "name email" },
];

export const listMatches: RequestHandler = async (req, res) => {
  const parsed = listMatchesQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    });
    return;
  }

  const { search, status, format, team, page, limit } = parsed.data;
  const filter: Record<string, unknown> = {};

  if (status) filter.status = status;
  if (format) filter.format = format;

  if (team) {
    if (!mongoose.Types.ObjectId.isValid(team)) {
      res.status(400).json({ error: "Invalid team ID filter." });
      return;
    }
    filter.teams = team;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ title: regex }, { venue: regex }];
  }

  const skip = (page - 1) * limit;

  try {
    const [total, matches] = await Promise.all([
      Match.countDocuments(filter),
      Match.find(filter)
        .populate("teams", "name shortName country countryCode logo primaryColor status")
        .populate(
          "playingXI.players",
          "fullName displayName role profileImage battingStyle bowlingStyle team",
        )
        .populate("createdBy", "name email")
        .sort({ startTime: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    res.status(200).json({
      matches: matches.map(formatMatch),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    console.error("List matches error:", err);
    res.status(500).json({ error: "Failed to fetch matches." });
  }
};

export const getMatchById: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  try {
    const match = await Match.findById(id).populate(MATCH_POPULATE).lean();
    if (!match) {
      res.status(404).json({ error: "Match not found." });
      return;
    }

    res.status(200).json({ match: formatMatch(match) });
  } catch (err) {
    console.error("Get match error:", err);
    res.status(500).json({ error: "Failed to fetch match." });
  }
};

export const createMatch: RequestHandler = async (req, res) => {
  const parsed = createMatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid match data.",
    });
    return;
  }

  const creatorId = res.locals.user?.id as string | undefined;
  if (!creatorId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const data = parsed.data;

  try {
    const ruleError = await validateTeamsAndPlayingXI(data.teams, data.playingXI);
    if (ruleError) {
      res.status(ruleError.status).json({ error: ruleError.error });
      return;
    }

    const match = await Match.create({
      title: data.title,
      teams: data.teams,
      playingXI: normalizePlayingXI(data.teams, data.playingXI),
      format: data.format,
      venue: data.venue,
      startTime: new Date(data.startTime),
      status: data.status,
      createdBy: creatorId,
    });

    const populated = await Match.findById(match._id).populate(MATCH_POPULATE);
    res.status(201).json({ match: formatMatch(populated!) });
  } catch (err) {
    console.error("Create match error:", err);
    res.status(500).json({ error: "Failed to create match." });
  }
};

export const updateMatch: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const parsed = updateMatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid match data.",
    });
    return;
  }

  const data = parsed.data;

  try {
    const existing = await Match.findById(id).lean();
    if (!existing) {
      res.status(404).json({ error: "Match not found." });
      return;
    }

    const normalizeXISignature = (
      entries: { team: { toString(): string }; players: { toString(): string }[] }[],
    ) =>
      entries
        .map((e) => `${e.team.toString()}:${e.players.map((p) => p.toString()).sort().join(",")}`)
        .sort()
        .join("|");

    const teamsChanged =
      data.teams !== undefined &&
      existing.teams.map((t) => t.toString()).sort().join(",") !==
        [...data.teams].sort().join(",");

    const playingXIChanged =
      data.playingXI !== undefined &&
      normalizeXISignature(existing.playingXI) !== normalizeXISignature(data.playingXI);

    // Completed matches are permanently locked and cannot be reopened or made live again
    if (existing.status === "completed") {
      if (data.status !== undefined && data.status !== "completed") {
        res.status(409).json({
          error: "Completed matches cannot be reopened or changed back to live. Create a new match instead.",
        });
        return;
      }
      if (teamsChanged || (data.format !== undefined && data.format !== existing.format) || playingXIChanged) {
        res.status(409).json({
          error: "Completed match teams, format, and Playing XI cannot be modified.",
        });
        return;
      }
    }

    const scoringStarted = Boolean(await Innings.exists({ matchId: id }));

    if (scoringStarted) {
      if (teamsChanged) {
        res.status(409).json({
          error: "Cannot change match teams after scoring has started.",
        });
        return;
      }
      if (data.format !== undefined && data.format !== existing.format) {
        res.status(409).json({
          error: "Cannot change match format after scoring has started.",
        });
        return;
      }
      if (playingXIChanged) {
        res.status(409).json({
          error: "Cannot replace Playing XI after scoring has started.",
        });
        return;
      }
      if (data.status === "upcoming") {
        res.status(409).json({
          error: "Cannot revert a match back to 'upcoming' after scoring has started.",
        });
        return;
      }
    }

    const nextTeams = data.teams ?? existing.teams.map((t) => t.toString());
    const nextPlayingXI =
      data.playingXI ??
      existing.playingXI.map((entry) => ({
        team: entry.team.toString(),
        players: entry.players.map((p) => p.toString()),
      }));

    if (data.teams !== undefined || data.playingXI !== undefined) {
      const ruleError = await validateTeamsAndPlayingXI(nextTeams, nextPlayingXI);
      if (ruleError) {
        res.status(ruleError.status).json({ error: ruleError.error });
        return;
      }
    }

    const $set: Record<string, unknown> = {};
    if (data.title !== undefined) $set.title = data.title;
    if (data.teams !== undefined) $set.teams = nextTeams;
    if (data.playingXI !== undefined || data.teams !== undefined) {
      $set.playingXI = normalizePlayingXI(nextTeams, nextPlayingXI);
    }
    if (data.format !== undefined) $set.format = data.format;
    if (data.venue !== undefined) $set.venue = data.venue;
    if (data.startTime !== undefined) $set.startTime = new Date(data.startTime);
    if (data.status !== undefined) $set.status = data.status;

    if (data.status === "completed" && existing.status !== "completed") {
      // Close any lingering in-progress innings and lock open predictions
      // when an admin manually marks an incomplete match as completed.
      await Promise.all([
        Innings.updateMany(
          { matchId: id, status: "in_progress" },
          {
            $set: {
              status: "completed",
              endReason: "manual",
              needsNewBatter: false,
              needsNewBowler: false,
            },
          },
        ),
        Prediction.updateMany(
          { matchId: id, status: "open" },
          { $set: { status: "locked" } },
        ),
      ]);
    }

    const updated = await Match.findByIdAndUpdate(
      id,
      { $set },
      { returnDocument: "after", runValidators: true },
    ).populate(MATCH_POPULATE);

    if (!updated) {
      res.status(404).json({ error: "Match not found." });
      return;
    }

    res.status(200).json({ match: formatMatch(updated) });
  } catch (err) {
    console.error("Update match error:", err);
    res.status(500).json({ error: "Failed to update match." });
  }
};

export const deleteMatch: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid match ID." });
    return;
  }

  const session = await mongoose.startSession();
  try {
    let deletedId: string | null = null;
    await session.withTransaction(async () => {
      const existing = await Match.findById(id).session(session).lean();
      if (!existing) {
        return;
      }
      if (existing.status === "live") {
        throw new Error("LIVE_MATCH_DELETE_BLOCKED");
      }

      const matchObjectId = new mongoose.Types.ObjectId(id);
      // Execute sequentially: MongoDB replica-set transactions forbid concurrent ops on the same session
      await Ball.deleteMany({ matchId: matchObjectId }, { session });
      await Innings.deleteMany({ matchId: matchObjectId }, { session });
      await OverLock.deleteMany({ matchId: matchObjectId }, { session });
      await deleteCommentaryForMatch(matchObjectId, session);
      await Match.deleteOne({ _id: matchObjectId }, { session });
      deletedId = id;
    });

    if (!deletedId) {
      res.status(404).json({ error: "Match not found." });
      return;
    }

    res.status(200).json({
      message: "Match and dependent scoring records deleted successfully.",
      id: deletedId,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "LIVE_MATCH_DELETE_BLOCKED") {
      res.status(409).json({
        error: "Cannot delete a live match while scoring is in progress. Complete it first.",
      });
      return;
    }
    console.error("Delete match error:", err);
    res.status(500).json({ error: "Failed to delete match." });
  } finally {
    await session.endSession();
  }
};
