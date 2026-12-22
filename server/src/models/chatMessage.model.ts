import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";

export const CHAT_MESSAGE_STATUSES = ["visible", "flagged", "hidden"] as const;
export type ChatMessageStatus = (typeof CHAT_MESSAGE_STATUSES)[number];

const chatMessageSchema = new Schema(
  {
    matchId: {
      type: Schema.Types.ObjectId,
      ref: "Match",
      default: null,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    userRole: {
      type: String,
      enum: ["fan", "admin"],
      default: "fan",
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 400,
    },
    status: {
      type: String,
      enum: CHAT_MESSAGE_STATUSES,
      default: "visible",
    },
    flaggedReason: {
      type: String,
      trim: true,
      maxlength: 200,
      default: null,
    },
    moderatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    moderatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

chatMessageSchema.index({ status: 1, createdAt: -1 });
chatMessageSchema.index({ matchId: 1, createdAt: -1 });

export type IChatMessage = InferSchemaType<typeof chatMessageSchema>;
export type ChatMessageDocument = HydratedDocument<IChatMessage>;

export const ChatMessage = mongoose.model<IChatMessage>("ChatMessage", chatMessageSchema);
