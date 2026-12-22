import type { Server as HttpServer } from "node:http";
import mongoose from "mongoose";
import { WebSocket, WebSocketServer } from "ws";
import { Ball } from "../models/ball.model.js";
import { Innings } from "../models/innings.model.js";
import { resolveMatchIdOrDemo } from "../services/demoSimulator.service.js";
import { formatBall, formatInnings } from "../services/scoring.service.js";

interface MatchClient {
  ws: WebSocket;
  matchId: string;
  isAlive: boolean;
}

const rooms = new Map<string, Set<MatchClient>>();
const MAX_REPLAY_BALLS = 200;
const HEARTBEAT_INTERVAL_MS = 30_000;

function addClientToRoom(client: MatchClient): void {
  let room = rooms.get(client.matchId);
  if (!room) {
    room = new Set<MatchClient>();
    rooms.set(client.matchId, room);
  }
  room.add(client);
}

function removeClientFromRoom(client: MatchClient): void {
  const room = rooms.get(client.matchId);
  if (!room) return;
  room.delete(client);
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
  broadcastToMatch(matchId, {
    type: "ball",
    matchId,
    sequence: ball.sequence,
    ball,
    innings,
  });
}

export function broadcastInningsUpdated(
  matchId: string,
  innings: Record<string, unknown>,
): void {
  broadcastToMatch(matchId, {
    type: "innings_update",
    matchId,
    innings,
  });
}

export function attachMatchWebSocket(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  wss.on("connection", async (ws, req) => {
    const requestUrl = new URL(req.url ?? "/ws", `http://${req.headers.host ?? "localhost"}`);
    const rawMatchId = requestUrl.searchParams.get("matchId")?.trim() ?? "";
    const sinceRaw = requestUrl.searchParams.get("since");

    let matchId = rawMatchId;
    if (rawMatchId === "demo") {
      try {
        matchId = await resolveMatchIdOrDemo("demo");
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

    const client: MatchClient = { ws, matchId, isAlive: true };
    addClientToRoom(client);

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

      // Replay missed deliveries in strict ascending sequence order on reconnect
      if (since !== null) {
        const missedBalls = await Ball.find({
          matchId: matchObjectId,
          sequence: { $gt: since },
        })
          .sort({ sequence: 1 })
          .limit(MAX_REPLAY_BALLS)
          .populate("striker", "displayName fullName role")
          .populate("nonStriker", "displayName fullName role")
          .populate("bowler", "displayName fullName role")
          .populate("wicket.playerOut", "displayName fullName")
          .populate("wicket.fielder", "displayName fullName");

        for (const ball of missedBalls) {
          safeSend(ws, {
            type: "replay_ball",
            matchId,
            sequence: ball.sequence,
            ball: formatBall(ball),
          });
        }
      }

      const [inningsList, latestBall] = await Promise.all([
        Innings.find({ matchId: matchObjectId }).sort({ inningsNumber: 1 }),
        Ball.findOne({ matchId: matchObjectId }).sort({ sequence: -1 }).select("sequence").lean(),
      ]);

      safeSend(ws, {
        type: "snapshot",
        matchId,
        lastSequence: latestBall?.sequence ?? 0,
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
