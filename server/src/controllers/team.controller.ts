import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  TEAM_GENDERS,
  TEAM_STATUSES,
  TEAM_TYPES,
  Team,
  type ITeam,
} from "../models/team.model.js";

const OPTIONAL_TEXT_FIELDS = [
  "state",
  "city",
  "logo",
  "description",
  "homeGround",
  "primaryColor",
  "secondaryColor",
] as const;

const CURRENT_YEAR = new Date().getFullYear();

const logoSchema = z
  .string()
  .trim()
  .max(500, "Logo URL must be 500 characters or fewer.")
  .refine((val) => {
    if (!val) return true;
    try {
      const url = new URL(val);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Enter a valid http:// or https:// image URL.");

const hexColorSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(
    (val) => val === "" || /^#[0-9A-F]{6}$/.test(val),
    "Use a valid 6-digit hex color (e.g. #2563EB).",
  );

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine(
    (val) => val === "" || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(val),
    "Slug can only contain lowercase letters, numbers, and hyphens.",
  );

const baseTeamFields = {
  name: z
    .string()
    .trim()
    .min(2, "Team name must be at least 2 characters.")
    .max(80, "Team name must be 80 characters or fewer."),
  shortName: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,6}$/, "Short name must be 2–6 letters or numbers (e.g. IND, CSK)."),
  slug: slugSchema.optional(),
  teamType: z.enum(TEAM_TYPES),
  gender: z.enum(TEAM_GENDERS),
  country: z
    .string()
    .trim()
    .min(2, "Country must be at least 2 characters.")
    .max(60, "Country must be 60 characters or fewer."),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,3}$/, "Country code must be 2–3 uppercase letters (e.g. IND, AUS)."),
  state: z.string().trim().max(60, "State must be 60 characters or fewer.").optional(),
  city: z.string().trim().max(60, "City must be 60 characters or fewer.").optional(),
  logo: logoSchema.optional(),
  description: z
    .string()
    .trim()
    .max(500, "Description must be 500 characters or fewer.")
    .optional(),
  foundedYear: z
    .number()
    .int("Founded year must be a whole number.")
    .min(1800, "Founded year must be 1800 or later.")
    .max(CURRENT_YEAR, `Founded year cannot be later than ${CURRENT_YEAR}.`)
    .nullable()
    .optional(),
  homeGround: z
    .string()
    .trim()
    .max(120, "Home ground must be 120 characters or fewer.")
    .optional(),
  primaryColor: hexColorSchema.optional(),
  secondaryColor: hexColorSchema.optional(),
  status: z.enum(TEAM_STATUSES),
};

const createTeamSchema = z.object(baseTeamFields).superRefine((data, ctx) => {
  if (
    data.primaryColor &&
    data.secondaryColor &&
    data.primaryColor.toUpperCase() === data.secondaryColor.toUpperCase()
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["secondaryColor"],
      message: "Secondary color must be different from primary color.",
    });
  }
});

const updateTeamSchema = z
  .object(baseTeamFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

const listTeamsQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.enum(TEAM_STATUSES).optional(),
  teamType: z.enum(TEAM_TYPES).optional(),
  gender: z.enum(TEAM_GENDERS).optional(),
  country: z.string().trim().max(60).optional(),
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

function formatTeam(team: ITeam & { _id: mongoose.Types.ObjectId }) {
  return {
    id: team._id.toString(),
    name: team.name,
    shortName: team.shortName,
    slug: team.slug,
    teamType: team.teamType,
    gender: team.gender,
    country: team.country,
    countryCode: team.countryCode,
    ...(team.state ? { state: team.state } : {}),
    ...(team.city ? { city: team.city } : {}),
    status: team.status,
    ...(team.logo ? { logo: team.logo } : {}),
    ...(team.description ? { description: team.description } : {}),
    ...(team.foundedYear !== undefined ? { foundedYear: team.foundedYear } : {}),
    ...(team.homeGround ? { homeGround: team.homeGround } : {}),
    ...(team.primaryColor ? { primaryColor: team.primaryColor } : {}),
    ...(team.secondaryColor ? { secondaryColor: team.secondaryColor } : {}),
    createdAt: team.createdAt.toISOString(),
    updatedAt: team.updatedAt.toISOString(),
  };
}

export const listTeams: RequestHandler = async (req, res) => {
  const parsed = listTeamsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    });
    return;
  }

  const { search, status, teamType, gender, country } = parsed.data;
  const filter: Record<string, unknown> = {};

  if (status) filter.status = status;
  if (teamType) filter.teamType = teamType;
  if (gender) filter.gender = gender;
  if (country) filter.country = country;

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { name: regex },
      { shortName: regex },
      { slug: regex },
      { country: regex },
      { countryCode: regex },
      { state: regex },
      { city: regex },
    ];
  }

  try {
    const teams = await Team.find(filter).sort({ createdAt: -1 }).lean();
    res.status(200).json({ teams: teams.map(formatTeam) });
  } catch (err) {
    console.error("List teams error:", err);
    res.status(500).json({ error: "Failed to fetch teams." });
  }
};

export const getTeamById: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid team ID." });
    return;
  }

  try {
    const team = await Team.findById(id).lean();
    if (!team) {
      res.status(404).json({ error: "Team not found." });
      return;
    }

    res.status(200).json({ team: formatTeam(team) });
  } catch (err) {
    console.error("Get team error:", err);
    res.status(500).json({ error: "Failed to fetch team." });
  }
};

export const createTeam: RequestHandler = async (req, res) => {
  const parsed = createTeamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid team data.",
    });
    return;
  }

  const data = parsed.data;
  const slug = data.slug && data.slug.length > 0 ? data.slug : slugify(data.name);

  if (!slug) {
    res.status(400).json({ error: "Could not generate a valid slug from the team name." });
    return;
  }

  try {
    const existing = await Team.findOne({
      $or: [{ shortName: data.shortName }, { slug }],
    })
      .select("shortName slug")
      .lean();

    if (existing) {
      if (existing.shortName === data.shortName) {
        res.status(409).json({ error: `Short name "${data.shortName}" is already in use.` });
        return;
      }
      res.status(409).json({ error: `Slug "${slug}" is already in use.` });
      return;
    }

    const docData: Record<string, unknown> = {
      name: data.name,
      shortName: data.shortName,
      slug,
      teamType: data.teamType,
      gender: data.gender,
      country: data.country,
      countryCode: data.countryCode,
      status: data.status,
    };

    if (data.foundedYear !== undefined && data.foundedYear !== null) {
      docData.foundedYear = data.foundedYear;
    }

    for (const key of OPTIONAL_TEXT_FIELDS) {
      if (data.teamType === "international" && (key === "state" || key === "city")) {
        continue;
      }
      const value = data[key];
      if (value) docData[key] = value;
    }

    const team = await Team.create(docData);
    res.status(201).json({ team: formatTeam(team) });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
      res.status(409).json({ error: "Team short name or slug is already in use." });
      return;
    }
    console.error("Create team error:", err);
    res.status(500).json({ error: "Failed to create team." });
  }
};

export const updateTeam: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid team ID." });
    return;
  }

  const parsed = updateTeamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid team data.",
    });
    return;
  }

  const data = parsed.data;
  const resolvedSlug =
    data.slug === undefined ? undefined : data.slug || (data.name ? slugify(data.name) : "");

  try {
    const orConditions: Record<string, unknown>[] = [];
    if (data.shortName) orConditions.push({ shortName: data.shortName });
    if (resolvedSlug) orConditions.push({ slug: resolvedSlug });

    const existingTeam = await Team.findById(id)
      .select("primaryColor secondaryColor")
      .lean();
    if (!existingTeam) {
      res.status(404).json({ error: "Team not found." });
      return;
    }

    const nextPrimary = data.primaryColor ?? existingTeam.primaryColor ?? "";
    const nextSecondary = data.secondaryColor ?? existingTeam.secondaryColor ?? "";
    if (nextPrimary && nextSecondary && nextPrimary.toUpperCase() === nextSecondary.toUpperCase()) {
      res.status(400).json({
        error: "Secondary color must be different from primary color.",
      });
      return;
    }

    if (orConditions.length > 0) {
      const duplicate = await Team.findOne({
        _id: { $ne: id },
        $or: orConditions,
      })
        .select("shortName slug")
        .lean();

      if (duplicate) {
        if (data.shortName && duplicate.shortName === data.shortName) {
          res.status(409).json({ error: `Short name "${data.shortName}" is already in use.` });
          return;
        }
        res.status(409).json({ error: `Slug "${resolvedSlug}" is already in use.` });
        return;
      }
    }

    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};

    if (data.name !== undefined) $set.name = data.name;
    if (data.shortName !== undefined) $set.shortName = data.shortName;
    if (resolvedSlug) $set.slug = resolvedSlug;
    if (data.teamType !== undefined) $set.teamType = data.teamType;
    if (data.gender !== undefined) $set.gender = data.gender;
    if (data.country !== undefined) $set.country = data.country;
    if (data.countryCode !== undefined) $set.countryCode = data.countryCode;
    if (data.status !== undefined) $set.status = data.status;

    if (data.foundedYear === null) {
      $unset.foundedYear = 1;
    } else if (data.foundedYear !== undefined) {
      $set.foundedYear = data.foundedYear;
    }

    for (const key of OPTIONAL_TEXT_FIELDS) {
      if (data.teamType === "international" && (key === "state" || key === "city")) {
        $unset[key] = 1;
        continue;
      }
      const value = data[key];
      if (value === undefined) continue;
      if (value === "") {
        $unset[key] = 1;
      } else {
        $set[key] = value;
      }
    }

    const updateQuery: Record<string, unknown> = {};
    if (Object.keys($set).length > 0) updateQuery.$set = $set;
    if (Object.keys($unset).length > 0) updateQuery.$unset = $unset;

    const team = await Team.findByIdAndUpdate(id, updateQuery, {
      returnDocument: "after",
      runValidators: true,
    });

    if (!team) {
      res.status(404).json({ error: "Team not found." });
      return;
    }

    res.status(200).json({ team: formatTeam(team) });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === 11000) {
      res.status(409).json({ error: "Team short name or slug is already in use." });
      return;
    }
    console.error("Update team error:", err);
    res.status(500).json({ error: "Failed to update team." });
  }
};

export const deleteTeam: RequestHandler = async (req, res) => {
  const id = getParamId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid team ID." });
    return;
  }

  try {
    const team = await Team.findByIdAndDelete(id);
    if (!team) {
      res.status(404).json({ error: "Team not found." });
      return;
    }

    res.status(200).json({
      message: "Team deleted successfully.",
      id: team._id.toString(),
    });
  } catch (err) {
    console.error("Delete team error:", err);
    res.status(500).json({ error: "Failed to delete team." });
  }
};
