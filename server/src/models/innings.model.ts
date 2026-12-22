import { Schema, model, type HydratedDocument, type Types } from "mongoose";

export const INNINGS_STATUSES = ["in_progress", "completed"] as const;
export type InningsStatus = (typeof INNINGS_STATUSES)[number];

export const INNINGS_END_REASONS = [
  "all_out",
  "overs_completed",
  "target_reached",
  "declared",
  "manual",
] as const;
export type InningsEndReason = (typeof INNINGS_END_REASONS)[number];

export interface IInningsExtras {
  wide: number;
  noBall: number;
  bye: number;
  legBye: number;
  penalty: number;
  total: number;
}

export interface IInnings {
  matchId: Types.ObjectId;
  inningsNumber: number;
  battingTeam: Types.ObjectId;
  bowlingTeam: Types.ObjectId;
  maxOvers: number | null;
  target: number | null;
  status: InningsStatus;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  extras: IInningsExtras;
  currentStriker: Types.ObjectId | null;
  currentNonStriker: Types.ObjectId | null;
  currentBowler: Types.ObjectId | null;
  lastOverBowler: Types.ObjectId | null;
  needsNewBatter: boolean;
  needsNewBowler: boolean;
  dismissedPlayers: Types.ObjectId[];
  endReason: InningsEndReason | null;
  lastBallSequence: number;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export type InningsDocument = HydratedDocument<IInnings>;

const extrasSchema = new Schema<IInningsExtras>(
  {
    wide: { type: Number, default: 0, min: 0 },
    noBall: { type: Number, default: 0, min: 0 },
    bye: { type: Number, default: 0, min: 0 },
    legBye: { type: Number, default: 0, min: 0 },
    penalty: { type: Number, default: 0, min: 0 },
    total: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const inningsSchema = new Schema<IInnings>(
  {
    matchId: {
      type: Schema.Types.ObjectId,
      ref: "Match",
      required: true,
    },
    inningsNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 4,
      validate: {
        validator: Number.isInteger,
        message: "Innings number must be a whole number between 1 and 4.",
      },
    },
    battingTeam: {
      type: Schema.Types.ObjectId,
      ref: "Team",
      required: true,
    },
    bowlingTeam: {
      type: Schema.Types.ObjectId,
      ref: "Team",
      required: true,
    },
    maxOvers: {
      type: Number,
      default: null,
      min: 1,
      validate: {
        validator: (value: number | null) => value === null || Number.isInteger(value),
        message: "maxOvers must be a positive integer or null.",
      },
    },
    target: {
      type: Number,
      default: null,
      min: 1,
    },
    status: {
      type: String,
      enum: INNINGS_STATUSES,
      default: "in_progress",
      required: true,
    },
    totalRuns: {
      type: Number,
      default: 0,
      min: 0,
    },
    wickets: {
      type: Number,
      default: 0,
      min: 0,
      max: 10,
    },
    legalBalls: {
      type: Number,
      default: 0,
      min: 0,
    },
    extras: {
      type: extrasSchema,
      default: () => ({ wide: 0, noBall: 0, bye: 0, legBye: 0, penalty: 0, total: 0 }),
    },
    currentStriker: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      default: null,
    },
    currentNonStriker: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      default: null,
    },
    currentBowler: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      default: null,
    },
    lastOverBowler: {
      type: Schema.Types.ObjectId,
      ref: "Player",
      default: null,
    },
    needsNewBatter: {
      type: Boolean,
      default: false,
    },
    needsNewBowler: {
      type: Boolean,
      default: false,
    },
    dismissedPlayers: [
      {
        type: Schema.Types.ObjectId,
        ref: "Player",
      },
    ],
    endReason: {
      type: String,
      enum: [...INNINGS_END_REASONS, null],
      default: null,
    },
    lastBallSequence: {
      type: Number,
      default: 0,
      min: 0,
    },
    version: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  },
);

inningsSchema.index({ matchId: 1, inningsNumber: 1 }, { unique: true });
inningsSchema.index({ matchId: 1, status: 1 });

export const Innings = model<IInnings>("Innings", inningsSchema);
