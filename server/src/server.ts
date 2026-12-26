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
import pushRoutes from "./routes/push.routes.js";
import { attachMatchWebSocket } from "./websocket/matchSocket.js";
import { startDemoSimulator, stopDemoSimulator } from "./services/demoSimulator.service.js";
import { getRuntimeSettings } from "./services/settings.service.js";
import { closeRedisConnections } from "./config/redis.js";
import { closeBullMQQueues } from "./queues/bullmq.js";
import { closeBullMQWorkers, startBullMQWorkers } from "./queues/workers.js";
import jwt from "jsonwebtoken";
import { AUTH_COOKIE_NAME, type AuthPayload } from "./middleware/auth.middleware.js";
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
app.use("/api/settings", settingsRoutes);

// Enforce Maintenance Mode for non-admin API traffic (admins & auth/health remain accessible)
app.use("/api", async (req, res, next) => {
  try {
    const settings = await getRuntimeSettings();
    if (!settings.maintenanceMode) {
      next();
      return;
    }

    const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
    const token = cookieToken || bearerToken;

    if (token && process.env.JWT_SECRET) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET) as AuthPayload;
        if (decoded.role === "admin") {
          next();
          return;
        }
      } catch {
        // Invalid token falls through to 503 maintenance response
      }
    }

    res.status(503).json({
      error: `${settings.platformName} is currently under maintenance. Please try again shortly.`,
    });
  } catch {
    next();
  }
});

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
app.use("/api/simulator", simulatorRoutes);
app.use("/api/push", pushRoutes);

app.use(errorHandler);

const httpServer = createServer(app);
const wss = attachMatchWebSocket(httpServer, env.corsOrigins);

let shuttingDown = false;

export function isServerDraining(): boolean {
  return shuttingDown;
}

const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Shutdown] Received ${signal}. Marking instance draining...`);

  // Hard safety timeout so a hung socket/driver never blocks container replacement forever
  const forceTimer = setTimeout(() => {
    console.warn("[Shutdown] Timeout reached (10s); forcing exit.");
    process.exit(1);
  }, 10_000);
  forceTimer.unref?.();

  // Step 1: Stop simulator & release Redis leader lease safely
  stopDemoSimulator();

  // Step 2: Notify & close active WebSocket clients immediately so httpServer.close() never hangs
  for (const client of wss.clients) {
    try {
      client.close(1001, "Server shutting down.");
    } catch {
      client.terminate();
    }
  }
  const wsTerminateTimer = setTimeout(() => {
    for (const client of wss.clients) {
      client.terminate();
    }
  }, 1500);
  wsTerminateTimer.unref?.();
  wss.close();

  // Step 3: Stop accepting new HTTP connections & wait for in-flight requests
  httpServer.close(() => {
    clearTimeout(wsTerminateTimer);
    // Step 4: Drain BullMQ workers safely, close queues, MongoDB, and Redis
    void Promise.allSettled([
      closeBullMQWorkers(),
      closeBullMQQueues(),
    ])
      .then(() =>
        Promise.allSettled([
          mongoose.disconnect(),
          closeRedisConnections(),
        ]),
      )
      .finally(() => {
        clearTimeout(forceTimer);
        console.log("[Shutdown] Clean shutdown complete.");
        process.exit(0);
      });
  });
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

mongoose
  .connect(env.mongodbUri, {
    minPoolSize: 2,
    serverSelectionTimeoutMS: 30000,
    socketTimeoutMS: 45000,
  })
  .then(async () => {
    console.log("Connected to MongoDB");
    await getRuntimeSettings();
    startBullMQWorkers();
    if (process.env.AUTO_START_DEMO_SIMULATOR?.trim().toLowerCase() !== "false") {
      const tryStartSimulator = (attempt = 0) => {
        void startDemoSimulator(undefined).catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(`[Simulator] Auto-start attempt ${attempt + 1} skipped: ${msg}`);
          if (attempt < 5 && !msg.includes("currently owns")) {
            const timer = setTimeout(() => tryStartSimulator(attempt + 1), 10_000);
            timer.unref?.();
          }
        });
      };
      tryStartSimulator();
    }
    httpServer.listen(env.port, () => {
      console.log(`Server is running on port ${env.port} (${env.nodeEnv})`);
    });
  })
  .catch((error) => {
    console.error("Error connecting to MongoDB:", error);
  });
