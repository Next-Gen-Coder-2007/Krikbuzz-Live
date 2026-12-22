import { Schema, model, type HydratedDocument, type Types } from "mongoose";

export const EXTRA_TYPES = [
  "none",
  "wide",
  "no_ball",
  "bye",
  "leg_bye",
  "penalty",
] as const;
export type ExtraType = (typeof EXTRA_TYPES)[number];

export const WICKET_KINDS = [
  "bowled",
  "caught",
  "lbw",
  "run_out",
  "stumped",
  "hit_wicket",
  "retired_out",
  "timed_out",
  "obstructing_field",
] as const;
export type WicketKind = (typeof WICKET_KINDS)[number];

export const BOUNDARY_TYPES = ["none", "four", "six"] as const;
export type BoundaryType = (typeof BOUNDARY_TYPES)[number];

export interface IBallExtras {
  type: ExtraType;
  wide: number;
  noBall: number;
  bye: number;
  legBye: number;
  penalty: number;
  total: number;
}

export interface IBallWicket {
  isWicket: boolean;
  kind?: WicketKind;
  playerOut?: Types.ObjectId;
  fielder?: Types.ObjectId;
}

export interface IBall {
  matchId: Types.ObjectId;
  inningsId: Types.ObjectId;
  inningsNumber: number;
  sequence: number;
  clientEventId?: string;
  over: number;
  ballInOver: number;
  isLegalDelivery: boolean;
  striker: Types.ObjectId;
  nonStriker: Types.ObjectId;
  bowler: Types.ObjectId;
  runsOffBat: number;
  extras: IBallExtras;
  totalRuns: number;
  bowlerRunsConceded: number;
  isBoundary: boolean;
  boundaryType: BoundaryType;
  wicket: IBallWicket;
  isBowlerWicket: boolean;
  strikeRotated: boolean;
  overCompleted: boolean;
  inningsCompleted: boolean;
  commentary?: string;
  recordedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type BallDocument = HydratedDocument<IBall>;

const ballExtrasSchema = new Schema<IBallExtras>(
  {
    type: { type: String, enum: EXTRA_TYPES, default: "none", required: true },
    wide: { type: Number, default: 0, min: 0 },
    noBall: { type: Number, default: 0, min: 0 },
    bye: { type: Number, default: 0, min: 0 },
    legBye: { type: Number, default: 0, min: 0 },
    penalty: { type: Number, default: 0, min: 0 },
    total: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const ballWicketSchema = new Schema<IBallWicket>(
  {
    isWicket: { type: Boolean, default: false, required: true },
    kind: { type: String, enum: WICKET_KINDS },
    playerOut: { type: Schema.Types.ObjectId, ref: "Player" },
    fielder: { type: Schema.Types.ObjectId, ref: "Player" },
  },
  { _id: false },
);

const ballSchema = new Schema<IBall>(
  {
    matchId: {
      type: Schema.Types.ObjectId,
      ref: "Match",
      required: true,
    },
    inningsId: {
      type: Schema.Types.ObjectId,
      ref: "Innings",
      required: true,
    },
    inningsNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 4,
    },
    sequence: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Ball sequence must be a positive integer.",
      },
    },
    clientEventId: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    over: {
      type: Number,
      required: true,
      min: 0,
    },
    ballInOver: {
      type: Number,
      required: true,
      min: 1,
      max: 6,
    },
    isLegalDelivery: {
      type: Boolean,
      required: true,
    },
    striker: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      required: true,
    },
    nonStriker: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      required: true,
    },
    bowler: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      required: true,
    },
    runsOffBat: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 6,
    },
    extras: {
      type: ballExtrasSchema,
      required: true,
    },
    totalRuns: {
      type: Number,
      required: true,
      min: 0,
    },
    bowlerRunsConceded: {
      type: Number,
      required: true,
      min: 0,
    },
    isBoundary: {
      type: Boolean,
      default: false,
      required: true,
    },
    boundaryType: {
      type: String,
      enum: BOUNDARY_TYPES,
      default: "none",
      required: true,
    },
    wicket: {
      type: ballWicketSchema,
      default: () => ({ isWicket: false }),
    },
    isBowlerWicket: {
      type: Boolean,
      default: false,
      required: true,
    },
    strikeRotated: {
      type: Boolean,
      default: false,
      required: true,
    },
    overCompleted: {
      type: Boolean,
      default: false,
      required: true,
    },
    inningsCompleted: {
      type: Boolean,
      default: false,
      required: true,
    },
    commentary: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    recordedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

// Unique, strictly increasing sequence per match
ballSchema.index({ matchId: 1, sequence: 1 }, { unique: true });

// Idempotency guard against duplicate delivery submissions
ballSchema.index(
  { matchId: 1, clientEventId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientEventId: { $type: "string" } },
  },
);

ballSchema.index({ inningsId: 1, sequence: 1 });
ballSchema.index({ matchId: 1, inningsNumber: 1, over: 1 });

export const Ball = model<IBall>("Ball", ballSchema);
