import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";

const appSettingsSchema = new Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: "global",
    },
    platformName: {
      type: String,
      default: "Krikbuzz Live",
      trim: true,
      maxlength: 80,
    },
    supportEmail: {
      type: String,
      default: "support@krikbuzz.live",
      trim: true,
      maxlength: 120,
    },
    maintenanceMode: {
      type: Boolean,
      default: false,
    },
    allowRegistrations: {
      type: Boolean,
      default: true,
    },
    defaultDemoIntervalMs: {
      type: Number,
      default: 2000,
      min: 2000,
      max: 10000,
    },
    autoAdvanceDemoInnings: {
      type: Boolean,
      default: true,
    },
    geminiCommentaryEnabled: {
      type: Boolean,
      default: true,
    },
    geminiAskEnabled: {
      type: Boolean,
      default: true,
    },
    geminiSummaryEnabled: {
      type: Boolean,
      default: true,
    },
    geminiModerationEnabled: {
      type: Boolean,
      default: true,
    },
    elevenLabsVoiceEnabled: {
      type: Boolean,
      default: true,
    },
    geminiModel: {
      type: String,
      default: "gemini-2.5-flash",
      trim: true,
      maxlength: 80,
    },
    geminiMaxRetries: {
      type: Number,
      default: 2,
      min: 0,
      max: 5,
    },
    geminiTimeoutMs: {
      type: Number,
      default: 15000,
      min: 2000,
      max: 60000,
    },
    chatEnabled: {
      type: Boolean,
      default: true,
    },
    autoFlagProfanity: {
      type: Boolean,
      default: true,
    },
    maxMessageLength: {
      type: Number,
      default: 400,
      min: 50,
      max: 1000,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

export type IAppSettings = InferSchemaType<typeof appSettingsSchema>;
export type AppSettingsDocument = HydratedDocument<IAppSettings>;

export const AppSettings = mongoose.model<IAppSettings>("AppSettings", appSettingsSchema);
