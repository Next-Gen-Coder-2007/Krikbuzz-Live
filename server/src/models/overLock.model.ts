import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";

/**
 * Shared atomic coordination document per (matchId, inningsNumber, over).
 * Both `recordDelivery()` and `submitPrediction()` write to this exact document
 * inside their MongoDB transactions so WiredTiger serializes them via write conflicts
 * instead of allowing a prediction to slip in after an over has started.
 */
const overLockSchema = new Schema(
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
    locked: {
      type: Boolean,
      required: true,
      default: false,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    version: {
      type: Number,
      required: true,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

overLockSchema.index(
  { matchId: 1, inningsNumber: 1, over: 1 },
  { unique: true },
);

export type IOverLock = InferSchemaType<typeof overLockSchema>;
export type OverLockDocument = HydratedDocument<IOverLock>;

export const OverLock = mongoose.model<IOverLock>("OverLock", overLockSchema);
