import { Schema, model, type HydratedDocument, type Types } from "mongoose";

export const PLAYER_GENDERS = ["men", "women"] as const;
export type PlayerGender = (typeof PLAYER_GENDERS)[number];

export const PLAYER_ROLES = [
  "batter",
  "bowler",
  "all_rounder",
  "wicket_keeper",
] as const;
export type PlayerRole = (typeof PLAYER_ROLES)[number];

export const BATTING_STYLES = ["right_hand", "left_hand", "none"] as const;
export type BattingStyle = (typeof BATTING_STYLES)[number];

export const BOWLING_STYLES = [
  "fast",
  "medium",
  "off_spin",
  "leg_spin",
  "left_arm_orthodox",
  "chinaman",
  "none",
] as const;
export type BowlingStyle = (typeof BOWLING_STYLES)[number];

export const PLAYER_STATUSES = [
  "active",
  "inactive",
  "retired",
  "suspended",
] as const;
export type PlayerStatus = (typeof PLAYER_STATUSES)[number];

export interface IPlayer {
  fullName: string;
  displayName: string;
  slug: string;
  dateOfBirth?: Date;
  nationality: string;
  countryCode: string;
  state?: string;
  city?: string;
  gender: PlayerGender;
  profileImage?: string;
  role: PlayerRole;
  battingStyle: BattingStyle;
  bowlingStyle: BowlingStyle;
  height?: number;
  biography?: string;
  status: PlayerStatus;
  team?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type PlayerDocument = HydratedDocument<IPlayer>;

const playerSchema = new Schema<IPlayer>(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },
    dateOfBirth: {
      type: Date,
    },
    nationality: {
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
    gender: {
      type: String,
      enum: PLAYER_GENDERS,
      default: "men",
      required: true,
    },
    profileImage: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    role: {
      type: String,
      enum: PLAYER_ROLES,
      required: true,
    },
    battingStyle: {
      type: String,
      enum: BATTING_STYLES,
      default: "right_hand",
      required: true,
    },
    bowlingStyle: {
      type: String,
      enum: BOWLING_STYLES,
      default: "none",
      required: true,
    },
    height: {
      type: Number,
      min: 100,
      max: 250,
    },
    biography: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: PLAYER_STATUSES,
      default: "active",
      required: true,
    },
    team: {
      type: Schema.Types.ObjectId,
      ref: "Team",
    },
  },
  {
    timestamps: true,
  },
);

playerSchema.index({ status: 1, role: 1, gender: 1 });
playerSchema.index({ team: 1, status: 1 });
playerSchema.index({ nationality: 1 });
playerSchema.index({ createdAt: -1 });

export const Player = model<IPlayer>("Player", playerSchema);
