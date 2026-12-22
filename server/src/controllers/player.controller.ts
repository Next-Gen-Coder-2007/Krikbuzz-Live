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
