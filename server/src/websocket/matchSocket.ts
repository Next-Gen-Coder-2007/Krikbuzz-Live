import type { Server as HttpServer } from "node:http";
import mongoose from "mongoose";
import { WebSocket, WebSocketServer } from "ws";
import { Ball } from "../models/ball.model.js";
import { Innings } from "../models/innings.model.js";
import { formatBall, formatInnings } from "../services/scoring.service.js";

interface MatchClient {
  ws: WebSocket;
  matchId: string;
  ip: string;
  isAlive: boolean;
}

const rooms = new Map<string, Set<MatchClient>>();
const matchCycles = new Map<string, string>();
const ipConnections = new Map<string, number>();
const MAX_REPLAY_BALLS = 200;
const MAX_WS_PAYLOAD_BYTES = 4096;
const MAX_CONNECTIONS_PER_IP = 20;
const MAX_TOTAL_CONNECTIONS = 1000;
const HEARTBEAT_INTERVAL_MS = 30_000;
let totalConnections = 0;

export function getWebSocketStats() {
  return {
    totalConnections,
    activeRooms: rooms.size,
  };
}

let demoResolver: (() => Promise<string>) | null = null;

export function registerDemoMatchResolver(resolver: () => Promise<string>): void {
  demoResolver = resolver;
}

export function setMatchCycleId(matchId: string, cycleId: string): void {
  matchCycles.set(matchId, cycleId);
}

export function getMatchCycleId(matchId: string): string | null {
  return matchCycles.get(matchId) ?? null;
}

function addClientToRoom(client: MatchClient): void {
  let room = rooms.get(client.matchId);
  if (!room) {
    room = new Set<MatchClient>();
    rooms.set(client.matchId, room);
  }
  room.add(client);
  totalConnections += 1;
  ipConnections.set(client.ip, (ipConnections.get(client.ip) ?? 0) + 1);
}

function removeClientFromRoom(client: MatchClient): void {
  const room = rooms.get(client.matchId);
  if (!room || !room.has(client)) return;
  room.delete(client);
  totalConnections = Math.max(0, totalConnections - 1);
  const ipCount = (ipConnections.get(client.ip) ?? 1) - 1;
  if (ipCount <= 0) {
    ipConnections.delete(client.ip);
  } else {
    ipConnections.set(client.ip, ipCount);
  }
  if (room.size === 0) {
    rooms.delete(client.matchId);
  }
}

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToMatch(matchId: string, payload: unknown): void {
  const room = rooms.get(matchId);
  if (!room || room.size === 0) return;

  const serialized = JSON.stringify(payload);
  for (const client of room) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

export function broadcastBallRecorded(
  matchId: string,
  ball: { sequence: number } & Record<string, unknown>,
  innings: Record<string, unknown>,
): void {
  const cycleId = getMatchCycleId(matchId);
  broadcastToMatch(matchId, {
    type: "ball",
    matchId,
    ...(cycleId ? { cycleId } : {}),
    sequence: ball.sequence,
    ball,
    innings,
  });
}

export function broadcastInningsUpdated(
  matchId: string,
  innings: Record<string, unknown>,
): void {
  const cycleId = getMatchCycleId(matchId);
  broadcastToMatch(matchId, {
    type: "innings_update",
    matchId,
    ...(cycleId ? { cycleId } : {}),
    innings,
  });
}

export function broadcastMatchReset(matchId: string, cycleId: string): void {
  setMatchCycleId(matchId, cycleId);
  broadcastToMatch(matchId, {
    type: "reset",
    matchId,
    cycleId,
  });
}

export function broadcastCommentaryGenerated(
  matchId: string,
  commentary: { eventSequence: number } & Record<string, unknown>,
): void {
  const cycleId = getMatchCycleId(matchId);
  broadcastToMatch(matchId, {
    type: "COMMENTARY_GENERATED",
    matchId,
    ...(cycleId ? { cycleId } : {}),
    eventSequence: commentary.eventSequence,
    commentary,
  });
}

export function broadcastMatchCompleted(
  matchId: string,
  result: Record<string, unknown>,
): void {
  const cycleId = getMatchCycleId(matchId);
  broadcastToMatch(matchId, {
    type: "match_completed",
    matchId,
    ...(cycleId ? { cycleId } : {}),
    status: "completed",
    result,
  });
}

export function attachMatchWebSocket(
  httpServer: HttpServer,
  allowedOrigins?: string[],
): WebSocketServer {
  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  wss.on("connection", async (ws, req) => {
    const clientIp =
      (typeof req.headers["x-forwarded-for"] === "string"
        ? req.headers["x-forwarded-for"].split(",")[0]?.trim()
        : undefined) ||
      req.socket.remoteAddress ||
      "unknown";

    if (
      process.env.NODE_ENV === "production" &&
      allowedOrigins &&
      allowedOrigins.length > 0 &&
      req.headers.origin &&
      !allowedOrigins.includes(req.headers.origin)
    ) {
      ws.close(1008, "Origin not allowed.");
      return;
    }

    if (totalConnections >= MAX_TOTAL_CONNECTIONS) {
      ws.close(1013, "Server connection limit reached.");
      return;
    }

    if ((ipConnections.get(clientIp) ?? 0) >= MAX_CONNECTIONS_PER_IP) {
      ws.close(1008, "Too many connections from this IP.");
      return;
    }

    const requestUrl = new URL(req.url ?? "/ws", `http://${req.headers.host ?? "localhost"}`);
    const rawMatchId = requestUrl.searchParams.get("matchId")?.trim() ?? "";
    const sinceRaw = requestUrl.searchParams.get("since");

    let matchId = rawMatchId;
    if (rawMatchId === "demo") {
      if (!demoResolver) {
        ws.close(1011, "Demo match resolver is not configured.");
        return;
      }
      try {
        matchId = await demoResolver();
      } catch {
        ws.close(1011, "Demo match is not ready yet.");
        return;
      }
    }

    if (!matchId || !mongoose.Types.ObjectId.isValid(matchId)) {
      ws.close(1008, "Valid matchId query parameter is required.");
      return;
    }

    const since =
      sinceRaw !== null && /^\d+$/.test(sinceRaw) ? Number.parseInt(sinceRaw, 10) : null;

    const client: MatchClient = { ws, matchId, ip: clientIp, isAlive: true };
    addClientToRoom(client);

    // Public read-only live stream: ignore incoming client frames safely
    ws.on("message", () => {
      // No client-initiated mutations allowed over WebSocket
    });

    ws.on("pong", () => {
      client.isAlive = true;
    });

    ws.on("close", () => {
      removeClientFromRoom(client);
    });

    ws.on("error", () => {
      removeClientFromRoom(client);
    });

    try {
      const matchObjectId = new mongoose.Types.ObjectId(matchId);
      const cycleId = getMatchCycleId(matchId);

      const latestBall = await Ball.findOne({ matchId: matchObjectId })
        .sort({ sequence: -1 })
        .select("sequence")
        .lean();
      const latestSequence = latestBall?.sequence ?? 0;

      // Replay missed deliveries in ascending sequence order (or request full resync if window exceeded)
      if (since !== null && since < latestSequence) {
        const missedBalls = await Ball.find({
          matchId: matchObjectId,
          sequence: { $gt: since },
        })
          .sort({ sequence: 1 })
          .limit(MAX_REPLAY_BALLS + 1)
          .populate("striker", "displayName fullName role")
          .populate("nonStriker", "displayName fullName role")
          .populate("bowler", "displayName fullName role")
          .populate("wicket.playerOut", "displayName fullName")
          .populate("wicket.fielder", "displayName fullName");

        if (missedBalls.length > MAX_REPLAY_BALLS) {
          safeSend(ws, {
            type: "resync_required",
            matchId,
            ...(cycleId ? { cycleId } : {}),
            latestSequence,
            reason: "replay_window_exceeded",
          });
          return;
        }

        for (const ball of missedBalls) {
          safeSend(ws, {
            type: "replay_ball",
            matchId,
            ...(cycleId ? { cycleId } : {}),
            sequence: ball.sequence,
            ball: formatBall(ball),
          });
        }
      }

      const inningsList = await Innings.find({ matchId: matchObjectId }).sort({
        inningsNumber: 1,
      });

      safeSend(ws, {
        type: "snapshot",
        matchId,
        ...(cycleId ? { cycleId } : {}),
        lastSequence: latestSequence,
        innings: inningsList.map(formatInnings),
      });
    } catch (err) {
      console.error("WebSocket initial sync error:", err);
      safeSend(ws, { type: "error", message: "Failed to sync match state." });
    }
  });

  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          removeClientFromRoom(client);
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  wss.on("close", () => {
    clearInterval(heartbeat);
    rooms.clear();
  });

  return wss;
}
