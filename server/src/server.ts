import { createServer } from "node:http";
import express from "express";
import dotenv from "dotenv";
import mongoose from "mongoose";
import helmet from "helmet";
import cors from "cors";
import bodyParser from "body-parser";
import cookieParser from "cookie-parser";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import teamRoutes from "./routes/team.routes.js";
import playerRoutes from "./routes/player.routes.js";
import uploadRoutes from "./routes/upload.routes.js";
import userRoutes from "./routes/user.routes.js";
import matchRoutes from "./routes/match.routes.js";
import scoringRoutes from "./routes/scoring.routes.js";
import commentaryRoutes from "./routes/commentary.routes.js";
import askMatchRoutes from "./routes/askMatch.routes.js";
import predictionRoutes, { leaderboardRouter } from "./routes/prediction.routes.js";
import moderationRoutes, { matchChatRouter } from "./routes/moderation.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import simulatorRoutes, { matchSimulateRouter } from "./routes/simulator.routes.js";
import { attachMatchWebSocket } from "./websocket/matchSocket.js";
import { stopDemoSimulator } from "./services/demoSimulator.service.js";
import { closeRedisConnections } from "./config/redis.js";
import { loadEnv } from "./config/env.js";
import {
  apiRateLimiter,
  errorHandler,
  sanitizeRequest,
} from "./middleware/security.middleware.js";

dotenv.config();
const env = loadEnv();

const app = express();
app.disable("x-powered-by");
if (env.isProduction) {
  app.set("trust proxy", 1);
}

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);
app.use(
  cors({
    origin: env.corsOrigins,
    credentials: true,
  }),
);
app.use(cookieParser());
app.use(bodyParser.json({ limit: "1mb" }));
app.use(bodyParser.urlencoded({ extended: true, limit: "1mb" }));
app.use(sanitizeRequest);
app.use("/api", apiRateLimiter);

app.get("/", (_req, res) => {
  res.send("Krikbuzz Live Backend is running!");
});

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/players", playerRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/users", userRoutes);
app.use("/api/matches", matchRoutes);
app.use("/api/matches", scoringRoutes);
app.use("/api/matches", commentaryRoutes);
app.use("/api/matches", askMatchRoutes);
app.use("/api/matches", predictionRoutes);
app.use("/api/matches", matchChatRouter);
app.use("/api/matches", matchSimulateRouter);
app.use("/api/predictions", leaderboardRouter);
app.use("/api/moderation", moderationRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/simulator", simulatorRoutes);

app.use(errorHandler);

const httpServer = createServer(app);
attachMatchWebSocket(httpServer, env.corsOrigins);

const shutdown = () => {
  stopDemoSimulator();
  httpServer.close(() => {
    void Promise.allSettled([mongoose.disconnect(), closeRedisConnections()]).finally(() =>
      process.exit(0),
    );
  });
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

mongoose
  .connect(env.mongodbUri, {
    minPoolSize: 2,
    serverSelectionTimeoutMS: 30000,
    socketTimeoutMS: 45000,
  })
  .then(() => {
    console.log("Connected to MongoDB");
    httpServer.listen(env.port, () => {
      console.log(`Server is running on port ${env.port} (${env.nodeEnv})`);
    });
  })
  .catch((error) => {
    console.error("Error connecting to MongoDB:", error);
  });
