import { Schema, model, type HydratedDocument } from "mongoose";

export const TEAM_TYPES = [
  "international",
  "franchise",
  "domestic",
  "club",
  "other",
] as const;
export type TeamType = (typeof TEAM_TYPES)[number];

export const TEAM_GENDERS = ["men", "women", "mixed"] as const;
export type TeamGender = (typeof TEAM_GENDERS)[number];

export const TEAM_STATUSES = ["active", "inactive"] as const;
export type TeamStatus = (typeof TEAM_STATUSES)[number];

export interface ITeam {
  name: string;
  shortName: string;
  slug: string;
  teamType: TeamType;
  gender: TeamGender;
  country: string;
  countryCode: string;
  state?: string;
  city?: string;
  logo?: string;
  description?: string;
  foundedYear?: number;
  homeGround?: string;
  primaryColor?: string;
  secondaryColor?: string;
  status: TeamStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type TeamDocument = HydratedDocument<ITeam>;

const teamSchema = new Schema<ITeam>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    shortName: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      match: /^[A-Z0-9]{2,6}$/,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },
    teamType: {
      type: String,
      enum: TEAM_TYPES,
      default: "international",
      required: true,
    },
    gender: {
      type: String,
      enum: TEAM_GENDERS,
      default: "men",
      required: true,
    },
    country: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    countryCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      match: /^[A-Z]{2,3}$/,
    },
    state: {
      type: String,
      trim: true,
      maxlength: 60,
    },
    city: {
      type: String,
      trim: true,
      maxlength: 60,
    },
    logo: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    foundedYear: {
      type: Number,
      min: 1800,
      max: 2100,
      validate: {
        validator: Number.isInteger,
        message: "Founded year must be a whole number.",
      },
    },
    homeGround: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    primaryColor: {
      type: String,
      uppercase: true,
      trim: true,
      match: /^#[0-9A-F]{6}$/,
    },
    secondaryColor: {
      type: String,
      uppercase: true,
      trim: true,
      match: /^#[0-9A-F]{6}$/,
    },
    status: {
      type: String,
      enum: TEAM_STATUSES,
      default: "active",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

teamSchema.index({ status: 1, teamType: 1, gender: 1 });
teamSchema.index({ country: 1 });
teamSchema.index({ createdAt: -1 });

export const Team = model<ITeam>("Team", teamSchema);
