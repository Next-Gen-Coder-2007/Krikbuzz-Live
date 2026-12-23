import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  BATTING_STYLES,
  BOWLING_STYLES,
  PLAYER_GENDERS,
  PLAYER_ROLES,
  PLAYER_STATUSES,
  Player,
  type IPlayer,
} from "../models/player.model.js";
import { Ball } from "../models/ball.model.js";
import { Match } from "../models/match.model.js";
import { Team } from "../models/team.model.js";

const OPTIONAL_TEXT_FIELDS = ["state", "city", "profileImage", "biography"] as const;

const MIN_DOB = new Date("1900-01-01T00:00:00.000Z");

function getMaxDob(): Date {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 5);
  return date;
}

const urlSchema = z
  .string()
  .trim()
  .max(500, "Profile image URL must be 500 characters or fewer.")
  .refine((val) => {
    if (!val) return true;
    try {
      const url = new URL(val);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Enter a valid http:// or https:// image URL.");

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine(
    (val) => val === "" || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(val),
    "Slug can only contain lowercase letters, numbers, and hyphens.",
  );

const dateStringSchema = z
  .string()
  .trim()
  .refine((val) => {
    if (!val) return true;
    const ms = Date.parse(val);
    if (Number.isNaN(ms)) return false;
    const date = new Date(ms);
    return date >= MIN_DOB && date <= getMaxDob();
  }, "Player must be at least 5 years old (date of birth between 1900 and 5 years ago).");

const basePlayerFields = {
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Full name must be 100 characters or fewer."),
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(60, "Display name must be 60 characters or fewer."),
  slug: slugSchema.optional(),
  dateOfBirth: dateStringSchema.nullable().optional(),
  nationality: z
    .string()
    .trim()
    .min(2, "Nationality must be at least 2 characters.")
    .max(60, "Nationality must be 60 characters or fewer."),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,3}$/, "Country code must be 2–3 uppercase letters (e.g. IND, AUS)."),
  state: z.string().trim().max(60, "State must be 60 characters or fewer.").optional(),
  city: z.string().trim().max(60, "City must be 60 characters or fewer.").optional(),
  gender: z.enum(PLAYER_GENDERS),
  profileImage: urlSchema.optional(),
  role: z.enum(PLAYER_ROLES),
  battingStyle: z.enum(BATTING_STYLES),
  bowlingStyle: z.enum(BOWLING_STYLES),
  height: z
    .number()
    .min(100, "Height must be between 100 and 250 cm.")
    .max(250, "Height must be between 100 and 250 cm.")
    .nullable()
    .optional(),
  biography: z
    .string()
    .trim()
    .max(1000, "Biography must be 1000 characters or fewer.")
    .optional(),
  status: z.enum(PLAYER_STATUSES),
  team: z.string().trim().nullable().optional(),
};

const createPlayerSchema = z.object(basePlayerFields).superRefine((data, ctx) => {
  const needsBatting =
    data.role === "batter" || data.role === "wicket_keeper" || data.role === "all_rounder";
  const needsBowling = data.role === "bowler" || data.role === "all_rounder";

  if (needsBatting && data.battingStyle === "none") {
    ctx.addIssue({
      code: "custom",
      path: ["battingStyle"],
      message: "Select a batting style for this role.",
    });
  }
  if (needsBowling && data.bowlingStyle === "none") {
    ctx.addIssue({
      code: "custom",
      path: ["bowlingStyle"],
      message: "Select a bowling style for bowlers and all-rounders.",
    });
  }
});

const updatePlayerSchema = z
  .object(basePlayerFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

const listPlayersQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.enum(PLAYER_STATUSES).optional(),
  role: z.enum(PLAYER_ROLES).optional(),
  gender: z.enum(PLAYER_GENDERS).optional(),
  nationality: z.string().trim().max(60).optional(),
  team: z.string().trim().optional(),
});

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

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
  primaryColor?: string;
  logo?: string;
}

function formatPlayer(player: IPlayer & { _id: mongoose.Types.ObjectId }) {
  const rawTeam = player.team as unknown as PopulatedTeam | mongoose.Types.ObjectId | undefined;
  let teamRef:
    | {
        id: string;
        name: string;
        shortName: string;
        primaryColor?: string;
        logo?: string;
      }
    | undefined;

  if (rawTeam && typeof rawTeam === "object" && "name" in rawTeam && "_id" in rawTeam) {
    teamRef = {
      id: rawTeam._id.toString(),
      name: rawTeam.name,
      shortName: rawTeam.shortName,
      ...(rawTeam.primaryColor ? { primaryColor: rawTeam.primaryColor } : {}),
      ...(rawTeam.logo ? { logo: rawTeam.logo } : {}),
    };
  }

  return {
    id: player._id.toString(),
    fullName: player.fullName,
    displayName: player.displayName,
    slug: player.slug,
    ...(player.dateOfBirth ? { dateOfBirth: player.dateOfBirth.toISOString().slice(0, 10) } : {}),
    nationality: player.nationality,
    countryCode: player.countryCode,
    ...(player.state ? { state: player.state } : {}),
    ...(player.city ? { city: player.city } : {}),
    gender: player.gender,
    ...(player.profileImage ? { profileImage: player.profileImage } : {}),
    role: player.role,
    battingStyle: player.battingStyle,
    bowlingStyle: player.bowlingStyle,
    ...(player.height !== undefined ? { height: player.height } : {}),
    ...(player.biography ? { biography: player.biography } : {}),
    status: player.status,
    ...(teamRef ? { team: teamRef } : {}),
    createdAt: player.createdAt.toISOString(),
    updatedAt: player.updatedAt.toISOString(),
  };
}

export const listPlayers: RequestHandler = async (req, res) => {
  const parsed = listPlayersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    });
    return;
  }

  const { search, status, role, gender, nationality, team } = parsed.data;
  const filter: Record<string, unknown> = {};

  if (status) filter.status = status;
  if (role) filter.role = role;
  if (gender) filter.gender = gender;
  if (nationality) filter.nationality = nationality;

  if (team) {
    if (team === "unassigned") {
      filter.team = { $exists: false };
    } else if (!mongoose.Types.ObjectId.isValid(team)) {
      res.status(400).json({ error: "Invalid team ID filter." });
      return;
    } else {
      filter.team = team;
    }
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { fullName: regex },
      { displayName: regex },
      { slug: regex },
      { nationality: regex },
      { countryCode: regex },
      { state: regex },
      { city: regex },
    ];
  }

  try {
    const players = await Player.find(filter)
      .populate("team", "name shortName primaryColor logo")
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ players: players.map(formatPlayer) });
  } catch (err) {
    console.error("List players error:", err);
    res.status(500).json({ error: "Failed to fetch players." });
  }
};

export const getPlayerById: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid player ID." });
    return;
  }

  try {
    const player = await Player.findById(id)
      .populate("team", "name shortName primaryColor logo")
      .lean();
    if (!player) {
      res.status(404).json({ error: "Player not found." });
      return;
    }

    res.status(200).json({ player: formatPlayer(player) });
  } catch (err) {
    console.error("Get player error:", err);
    res.status(500).json({ error: "Failed to fetch player." });
  }
};

export const createPlayer: RequestHandler = async (req, res) => {
  const parsed = createPlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid player data.",
    });
    return;
  }

  const data = parsed.data;
  const slug = data.slug && data.slug.length > 0 ? data.slug : slugify(data.fullName);

  if (!slug) {
    res.status(400).json({ error: "Could not generate a valid slug from the player name." });
    return;
  }

  try {
    const existing = await Player.exists({ slug });
    if (existing) {
      res.status(409).json({ error: `Slug "${slug}" is already in use.` });
      return;
    }

    const effectiveBattingStyle = data.role === "bowler" ? "none" : data.battingStyle;
    const effectiveBowlingStyle =
      data.role === "batter" || data.role === "wicket_keeper" ? "none" : data.bowlingStyle;

    const docData: Record<string, unknown> = {
      fullName: data.fullName,
      displayName: data.displayName,
      slug,
      nationality: data.nationality,
      countryCode: data.countryCode,
      gender: data.gender,
      role: data.role,
      battingStyle: effectiveBattingStyle,
      bowlingStyle: effectiveBowlingStyle,
      status: data.status,
    };

    if (data.dateOfBirth) {
      docData.dateOfBirth = new Date(data.dateOfBirth);
    }

    if (data.height !== undefined && data.height !== null) {
      docData.height = data.height;
    }

    for (const key of OPTIONAL_TEXT_FIELDS) {
      const value = data[key];
      if (value) docData[key] = value;
    }

    if (data.team) {
      if (!mongoose.Types.ObjectId.isValid(data.team)) {
        res.status(400).json({ error: "Invalid team ID." });
        return;
      }
      const teamExists = await Team.exists({ _id: data.team });
      if (!teamExists) {
        res.status(404).json({ error: "Selected team not found." });
        return;
      }
      docData.team = data.team;
    }

    const player = await Player.create(docData);
    await player.populate("team", "name shortName primaryColor logo");
    res.status(201).json({ player: formatPlayer(player) });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
      res.status(409).json({ error: `Slug "${slug}" is already in use.` });
      return;
    }
    console.error("Create player error:", err);
    res.status(500).json({ error: "Failed to create player." });
  }
};

export const updatePlayer: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid player ID." });
    return;
  }

  const parsed = updatePlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid player data.",
    });
    return;
  }

  const data = parsed.data;
  const resolvedSlug =
    data.slug === undefined ? undefined : data.slug || (data.fullName ? slugify(data.fullName) : "");

  try {
    if (resolvedSlug) {
      const duplicate = await Player.exists({
        slug: resolvedSlug,
        _id: { $ne: id },
      });
      if (duplicate) {
        res.status(409).json({ error: `Slug "${resolvedSlug}" is already in use.` });
        return;
      }
    }

    const existingPlayer = await Player.findById(id)
      .select("role battingStyle bowlingStyle")
      .lean();
    if (!existingPlayer) {
      res.status(404).json({ error: "Player not found." });
      return;
    }

    const nextRole = data.role ?? existingPlayer.role;
    const isPureBowler = nextRole === "bowler";
    const isNonBowler = nextRole === "batter" || nextRole === "wicket_keeper";

    const nextBattingStyle = isPureBowler
      ? "none"
      : (data.battingStyle ?? existingPlayer.battingStyle);
    const nextBowlingStyle = isNonBowler
      ? "none"
      : (data.bowlingStyle ?? existingPlayer.bowlingStyle);

    if (!isPureBowler && nextBattingStyle === "none") {
      res.status(400).json({
        error: "Select a batting style for this role.",
      });
      return;
    }

    if (!isNonBowler && nextBowlingStyle === "none") {
      res.status(400).json({
        error: "Select a bowling style for bowlers and all-rounders.",
      });
      return;
    }

    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};

    if (data.fullName !== undefined) $set.fullName = data.fullName;
    if (data.displayName !== undefined) $set.displayName = data.displayName;
    if (resolvedSlug) $set.slug = resolvedSlug;
    if (data.nationality !== undefined) $set.nationality = data.nationality;
    if (data.countryCode !== undefined) $set.countryCode = data.countryCode;
    if (data.gender !== undefined) $set.gender = data.gender;
    if (data.role !== undefined) $set.role = data.role;
    if (isPureBowler || data.battingStyle !== undefined) {
      $set.battingStyle = nextBattingStyle;
    }
    if (isNonBowler || data.bowlingStyle !== undefined) {
      $set.bowlingStyle = nextBowlingStyle;
    }
    if (data.status !== undefined) $set.status = data.status;

    if (data.dateOfBirth === null || data.dateOfBirth === "") {
      $unset.dateOfBirth = 1;
    } else if (data.dateOfBirth !== undefined) {
      $set.dateOfBirth = new Date(data.dateOfBirth);
    }

    if (data.height === null) {
      $unset.height = 1;
    } else if (data.height !== undefined) {
      $set.height = data.height;
    }

    for (const key of OPTIONAL_TEXT_FIELDS) {
      const value = data[key];
      if (value === undefined) continue;
      if (value === "") {
        $unset[key] = 1;
      } else {
        $set[key] = value;
      }
    }

    if (data.team === null || data.team === "") {
      $unset.team = 1;
    } else if (data.team !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(data.team)) {
        res.status(400).json({ error: "Invalid team ID." });
        return;
      }
      const teamExists = await Team.exists({ _id: data.team });
      if (!teamExists) {
        res.status(404).json({ error: "Selected team not found." });
        return;
      }
      $set.team = data.team;
    }

    const updateQuery: Record<string, unknown> = {};
    if (Object.keys($set).length > 0) updateQuery.$set = $set;
    if (Object.keys($unset).length > 0) updateQuery.$unset = $unset;

    const player = await Player.findByIdAndUpdate(id, updateQuery, {
      returnDocument: "after",
      runValidators: true,
    }).populate("team", "name shortName primaryColor logo");

    if (!player) {
      res.status(404).json({ error: "Player not found." });
      return;
    }

    res.status(200).json({ player: formatPlayer(player) });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
      res.status(409).json({ error: "Player slug is already in use." });
      return;
    }
    console.error("Update player error:", err);
    res.status(500).json({ error: "Failed to update player." });
  }
};

export const deletePlayer: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid player ID." });
    return;
  }

  try {
    const player = await Player.findByIdAndDelete(id);
    if (!player) {
      res.status(404).json({ error: "Player not found." });
      return;
    }

    res.status(200).json({
      message: "Player deleted successfully.",
      id: player._id.toString(),
    });
  } catch (err) {
    console.error("Delete player error:", err);
    res.status(500).json({ error: "Failed to delete player." });
  }
};

export const getPlayerStats: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: "Invalid player ID." });
    return;
  }

  try {
    const playerObjectId = new mongoose.Types.ObjectId(id);
    const player = await Player.findById(playerObjectId).select("_id displayName").lean();
    if (!player) {
      res.status(404).json({ error: "Player not found." });
      return;
    }

    const balls = await Ball.find({
      $or: [
        { striker: playerObjectId },
        { nonStriker: playerObjectId },
        { bowler: playerObjectId },
        { "wicket.playerOut": playerObjectId },
      ],
    })
      .select(
        "matchId inningsNumber striker nonStriker bowler runsOffBat extras isLegalDelivery bowlerRunsConceded boundaryType wicket isBowlerWicket",
      )
      .lean();

    interface MatchContribution {
      matchId: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      isOut: boolean;
      batted: boolean;
      bowledLegalBalls: number;
      runsConceded: number;
      wickets: number;
      wides: number;
      noBalls: number;
    }

    const byMatch = new Map<string, MatchContribution>();
    const getEntry = (matchId: string): MatchContribution => {
      let entry = byMatch.get(matchId);
      if (!entry) {
        entry = {
          matchId,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false,
          batted: false,
          bowledLegalBalls: 0,
          runsConceded: 0,
          wickets: 0,
          wides: 0,
          noBalls: 0,
        };
        byMatch.set(matchId, entry);
      }
      return entry;
    };

    const playerIdStr = playerObjectId.toString();
    let totalRuns = 0;
    let totalBalls = 0;
    let totalFours = 0;
    let totalSixes = 0;
    let timesOut = 0;
    let totalWickets = 0;
    let totalLegalBowled = 0;
    let totalRunsConceded = 0;
    let totalWides = 0;
    let totalNoBalls = 0;

    for (const ball of balls) {
      const mId = ball.matchId.toString();
      const entry = getEntry(mId);

      if (ball.striker.toString() === playerIdStr) {
        entry.batted = true;
        if (ball.extras?.type !== "wide" && ball.extras?.type !== "penalty") {
          entry.balls += 1;
          totalBalls += 1;
        }
        entry.runs += ball.runsOffBat;
        totalRuns += ball.runsOffBat;
        if (ball.boundaryType === "four") {
          entry.fours += 1;
          totalFours += 1;
        }
        if (ball.boundaryType === "six") {
          entry.sixes += 1;
          totalSixes += 1;
        }
      }

      if (ball.nonStriker.toString() === playerIdStr) {
        entry.batted = true;
      }

      if (ball.wicket?.isWicket && ball.wicket.playerOut?.toString() === playerIdStr) {
        entry.isOut = true;
        timesOut += 1;
      }

      if (ball.bowler.toString() === playerIdStr) {
        if (ball.isLegalDelivery) {
          entry.bowledLegalBalls += 1;
          totalLegalBowled += 1;
        }
        entry.runsConceded += ball.bowlerRunsConceded;
        totalRunsConceded += ball.bowlerRunsConceded;
        entry.wides += ball.extras?.wide ?? 0;
        totalWides += ball.extras?.wide ?? 0;
        entry.noBalls += ball.extras?.noBall ?? 0;
        totalNoBalls += ball.extras?.noBall ?? 0;
        if (ball.isBowlerWicket) {
          entry.wickets += 1;
          totalWickets += 1;
        }
      }
    }

    let highestScore = 0;
    let fifties = 0;
    let hundreds = 0;
    let ducks = 0;
    let bestWickets = 0;
    let bestRuns = Infinity;

    for (const entry of byMatch.values()) {
      if (entry.batted) {
        if (entry.runs > highestScore) highestScore = entry.runs;
        if (entry.runs >= 100) hundreds += 1;
        else if (entry.runs >= 50) fifties += 1;
        if (entry.isOut && entry.runs === 0) ducks += 1;
      }
      if (
        entry.bowledLegalBalls > 0 &&
        (entry.wickets > bestWickets ||
          (entry.wickets === bestWickets && entry.runsConceded < bestRuns))
      ) {
        bestWickets = entry.wickets;
        bestRuns = entry.runsConceded;
      }
    }

    const matchIds = Array.from(byMatch.keys()).map((mId) => new mongoose.Types.ObjectId(mId));
    const matches =
      matchIds.length > 0
        ? await Match.find({ _id: { $in: matchIds } })
            .select("title format status venue startTime result")
            .sort({ startTime: -1 })
            .lean()
        : [];

    const matchMap = new Map(matches.map((m) => [m._id.toString(), m]));
    const formatOv = (lb: number) => `${Math.floor(lb / 6)}.${lb % 6}`;

    const matchBreakdown = matches.map((m) => {
      const mId = m._id.toString();
      const entry = byMatch.get(mId)!;
      return {
        matchId: mId,
        title: m.title,
        format: m.format,
        status: m.status,
        venue: m.venue,
        startTime: m.startTime.toISOString(),
        resultSummary: m.result?.summary ?? null,
        batting: {
          batted: entry.batted,
          runs: entry.runs,
          balls: entry.balls,
          fours: entry.fours,
          sixes: entry.sixes,
          isOut: entry.isOut,
          strikeRate: entry.balls > 0 ? Number(((entry.runs * 100) / entry.balls).toFixed(2)) : 0,
        },
        bowling: {
          overs: formatOv(entry.bowledLegalBalls),
          legalBalls: entry.bowledLegalBalls,
          runsConceded: entry.runsConceded,
          wickets: entry.wickets,
          economy:
            entry.bowledLegalBalls > 0
              ? Number(((entry.runsConceded * 6) / entry.bowledLegalBalls).toFixed(2))
              : 0,
        },
      };
    });

    // Ensure matches even if a match doc was missing won't break count
    const matchesPlayed = matchMap.size;

    res.status(200).json({
      playerId: id,
      summary: {
        matchesPlayed,
        batting: {
          runs: totalRuns,
          balls: totalBalls,
          fours: totalFours,
          sixes: totalSixes,
          highestScore,
          timesOut,
          average:
            timesOut > 0
              ? Number((totalRuns / timesOut).toFixed(2))
              : totalRuns,
          strikeRate:
            totalBalls > 0 ? Number(((totalRuns * 100) / totalBalls).toFixed(2)) : 0,
          fifties,
          hundreds,
          ducks,
        },
        bowling: {
          wickets: totalWickets,
          legalBalls: totalLegalBowled,
          overs: formatOv(totalLegalBowled),
          runsConceded: totalRunsConceded,
          economy:
            totalLegalBowled > 0
              ? Number(((totalRunsConceded * 6) / totalLegalBowled).toFixed(2))
              : 0,
          wides: totalWides,
          noBalls: totalNoBalls,
          bestBowling:
            totalLegalBowled > 0 && Number.isFinite(bestRuns)
              ? `${bestWickets}/${bestRuns}`
              : "—",
        },
      },
      matches: matchBreakdown,
    });
  } catch (err) {
    console.error("Get player stats error:", err);
    res.status(500).json({ error: "Failed to load player statistics." });
  }
};
