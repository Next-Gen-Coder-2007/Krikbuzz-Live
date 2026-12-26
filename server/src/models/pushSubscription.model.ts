import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";

const pushSubscriptionSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    endpoint: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 2048,
    },
    keys: {
      p256dh: {
        type: String,
        required: true,
        trim: true,
        maxlength: 512,
      },
      auth: {
        type: String,
        required: true,
        trim: true,
        maxlength: 256,
      },
    },
    matchId: {
      type: Schema.Types.ObjectId,
      ref: "Match",
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

pushSubscriptionSchema.index({ matchId: 1, userId: 1 });

export type PushSubscriptionDoc = InferSchemaType<typeof pushSubscriptionSchema>;
export type PushSubscriptionDocument = HydratedDocument<PushSubscriptionDoc>;

export const PushSubscription = mongoose.model(
  "PushSubscription",
  pushSubscriptionSchema,
);
