import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";

export const PREDICTION_BUCKETS = ["0-5", "6-10", "11+"] as const;
export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];

export const PREDICTION_STATUSES = ["open", "locked", "scored"] as const;
export type PredictionStatus = (typeof PREDICTION_STATUSES)[number];

const predictionSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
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
    bucket: {
      type: String,
      enum: PREDICTION_BUCKETS,
      required: true,
    },
    actualRuns: {
      type: Number,
      default: null,
      min: 0,
    },
    actualBucket: {
      type: String,
      enum: [...PREDICTION_BUCKETS, null],
      default: null,
    },
    points: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: PREDICTION_STATUSES,
      required: true,
      default: "open",
    },
  },
  {
    timestamps: true,
  },
);

// Strictly enforce one prediction per fan per over
predictionSchema.index(
  { userId: 1, matchId: 1, inningsNumber: 1, over: 1 },
  { unique: true },
);

// Fast lookup for locking/scoring all predictions in an over
predictionSchema.index({ matchId: 1, inningsNumber: 1, over: 1, status: 1 });

// Fast leaderboard aggregation over scored predictions
predictionSchema.index({ status: 1, matchId: 1, points: -1 });
predictionSchema.index({ userId: 1, createdAt: -1 });

export type IPrediction = InferSchemaType<typeof predictionSchema>;
export type PredictionDocument = HydratedDocument<IPrediction>;

export const Prediction = mongoose.model<IPrediction>("Prediction", predictionSchema);
