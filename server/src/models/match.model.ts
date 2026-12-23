import { Schema, model, type HydratedDocument, type Types } from "mongoose";

export const MATCH_FORMATS = ["T20", "ODI", "TEST"] as const;
export type MatchFormat = (typeof MATCH_FORMATS)[number];

export const MATCH_STATUSES = ["upcoming", "live", "completed"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export interface IMatchPlayingXI {
  team: Types.ObjectId;
  players: Types.ObjectId[];
}

export interface IMatchResult {
  winnerTeamId: Types.ObjectId | null;
  winnerName: string | null;
  winnerShortName: string | null;
  margin: string;
  summary: string;
  isTie: boolean;
  completedAt: Date;
}

export interface IMatch {
  title: string;
  teams: [Types.ObjectId, Types.ObjectId];
  playingXI: IMatchPlayingXI[];
  format: MatchFormat;
  venue: string;
  startTime: Date;
  status: MatchStatus;
  result?: IMatchResult | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type MatchDocument = HydratedDocument<IMatch>;

const playingXISchema = new Schema<IMatchPlayingXI>(
  {
    team: {
      type: Schema.Types.ObjectId,
      ref: "Team",
      required: true,
    },
    players: [
      {
        type: Schema.Types.ObjectId,
        ref: "Player",
        required: true,
      },
    ],
  },
  { _id: false },
);

const matchResultSchema = new Schema<IMatchResult>(
  {
    winnerTeamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
    winnerName: { type: String, default: null },
    winnerShortName: { type: String, default: null },
    margin: { type: String, required: true },
    summary: { type: String, required: true },
    isTie: { type: Boolean, default: false },
    completedAt: { type: Date, required: true },
  },
  { _id: false },
);

const matchSchema = new Schema<IMatch>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 120,
    },
    teams: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: "Team",
          required: true,
        },
      ],
      required: true,
      validate: {
        validator: (value: Types.ObjectId[]) => {
          if (!Array.isArray(value) || value.length !== 2) return false;
          return value[0]?.toString() !== value[1]?.toString();
        },
        message: "A match must have exactly two different teams.",
      },
    },
    playingXI: {
      type: [playingXISchema],
      default: [],
      validate: {
        validator: (entries: IMatchPlayingXI[]) => {
          if (!Array.isArray(entries) || entries.length > 2) return false;
          const seenPlayers = new Set<string>();
          for (const entry of entries) {
            if (entry.players.length > 11) return false;
            for (const playerId of entry.players) {
              const id = playerId.toString();
              if (seenPlayers.has(id)) return false;
              seenPlayers.add(id);
            }
          }
          return true;
        },
        message: "Playing XI cannot exceed 11 players per team or contain duplicates.",
      },
    },
    format: {
      type: String,
      enum: MATCH_FORMATS,
      required: true,
    },
    venue: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    startTime: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: MATCH_STATUSES,
      default: "upcoming",
      required: true,
    },
    result: {
      type: matchResultSchema,
      default: null,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

matchSchema.index({ status: 1, startTime: -1 });
matchSchema.index({ format: 1, startTime: -1 });
matchSchema.index({ teams: 1 });
matchSchema.index({ startTime: -1, createdAt: -1 });

export const Match = model<IMatch>("Match", matchSchema);
