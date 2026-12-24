import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import {
  COMMENTARY_SOURCES,
  COMMENTARY_STATUSES,
  COMMENTARY_TYPES,
} from "../services/commentary.types.js";

const commentarySchema = new Schema(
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
    },
    over: {
      type: Number,
      required: true,
      min: 0,
    },
    ball: {
      type: Number,
      required: true,
      min: 0,
    },
    eventSequence: {
      type: Number,
      required: true,
      min: 0,
    },
    type: {
      type: String,
      enum: COMMENTARY_TYPES,
      required: true,
      default: "BALL_COMMENTARY",
    },
    commentary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1500,
    },
    generatedBy: {
      type: String,
      enum: COMMENTARY_SOURCES,
      required: true,
    },
    status: {
      type: String,
      enum: COMMENTARY_STATUSES,
      required: true,
      default: "published",
    },
    cycleId: {
      type: String,
      default: null,
    },
    model: {
      type: String,
      default: null,
    },
    attempts: {
      type: Number,
      default: 1,
      min: 1,
    },
    lastError: {
      type: String,
      default: null,
      maxlength: 300,
    },
  },
  {
    timestamps: true,
  },
);

// Prevent duplicate commentary generation for the same match event & type
commentarySchema.index({ matchId: 1, eventSequence: 1, type: 1 }, { unique: true });

// Fast paginated retrieval by match and innings in reverse chronological order
commentarySchema.index({ matchId: 1, inningsNumber: 1, eventSequence: -1 });
commentarySchema.index({ matchId: 1, createdAt: -1 });

export type ICommentary = InferSchemaType<typeof commentarySchema>;
export type CommentaryDocument = HydratedDocument<ICommentary>;

export const Commentary = mongoose.model<ICommentary>("Commentary", commentarySchema);
