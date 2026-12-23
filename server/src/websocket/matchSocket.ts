import type { Server as HttpServer } from "node:http";
import mongoose from "mongoose";
import { WebSocket, WebSocketServer } from "ws";
import { Ball } from "../models/ball.model.js";
import { Innings } from "../models/innings.model.js";
import { formatBall, formatInnings } from "../services/scoring.service.js";
import {
  initRedis,
  isRedisReady,
  publishMatchEvent,
  subscribeMatchChannel,
  unsubscribeMatchChannel,
} from "../config/redis.js";

type ClientSyncState = "synchronizing" | "live";

interface BufferedEvent {
  sequence: number | null;
  payload: Record<string, unknown>;
}

interface MatchClient {
  ws: WebSocket;
  matchId: string;
  ip: string;
  isAlive: boolean;
  state: ClientSyncState;
  buffer: BufferedEvent[];
  bufferOverflow: boolean;
}

const rooms = new Map<string, Set<MatchClient>>();
const matchCycles = new Map<string, string>();
const ipConnections = new Map<string, number>();
function getPositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const MAX_REPLAY_BALLS = 2000;
const REPLAY_CHUNK_SIZE = 100;
const MAX_SYNC_BUFFER = 500;
const MAX_WS_PAYLOAD_BYTES = 4096;
const MAX_CONNECTIONS_PER_IP = getPositiveIntEnv("WS_MAX_CONNECTIONS_PER_IP", 100);
const MAX_TOTAL_CONNECTIONS = getPositiveIntEnv("WS_MAX_TOTAL_CONNECTIONS", 10_000);
const HEARTBEAT_INTERVAL_MS = 30_000;
let totalConnections = 0;

export function getWebSocketStats() {
  return {
    totalConnections,
    activeRooms: rooms.size,
    maxTotalConnections: MAX_TOTAL_CONNECTIONS,
    maxConnectionsPerIp: MAX_CONNECTIONS_PER_IP,
    redisPubSubReady: isRedisReady(),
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
  const isNewRoom = !room;
  if (!room) {
    room = new Set<MatchClient>();
    rooms.set(client.matchId, room);
  }
  room.add(client);
  totalConnections += 1;
  ipConnections.set(client.ip, (ipConnections.get(client.ip) ?? 0) + 1);
  if (isNewRoom) {
    void subscribeMatchChannel(client.matchId);
  }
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
    void unsubscribeMatchChannel(client.matchId);
  }
}

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function deliverToLocalRoom(
  matchId: string,
  payload: Record<string, unknown>,
  sequence: number | null = null,
): void {
  const room = rooms.get(matchId);
  if (!room || room.size === 0) return;

  let serialized: string | null = null;
  for (const client of room) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;

    // Buffer live events while the client is replaying historical events to prevent out-of-order delivery
    if (client.state === "synchronizing") {
      if (client.buffer.length >= MAX_SYNC_BUFFER) {
        client.bufferOverflow = true;
        client.buffer.length = 0;
      } else if (!client.bufferOverflow) {
        client.buffer.push({ sequence, payload });
      }
      continue;
    }

    if (serialized === null) {
      serialized = JSON.stringify(payload);
    }
    client.ws.send(serialized);
  }
}

function broadcastToMatch(
  matchId: string,
  payload: Record<string, unknown>,
  sequence: number | null = null,
): void {
  deliverToLocalRoom(matchId, payload, sequence);
  // Fan out across all other backend instances when Redis pub/sub is configured
  publishMatchEvent(matchId, payload, sequence);
}

export function broadcastBallRecorded(
  matchId: string,
  ball: { sequence: number } & Record<string, unknown>,
  innings: Record<string, unknown>,
): void {
  const cycleId = getMatchCycleId(matchId);
  broadcastToMatch(
    matchId,
    {
      type: "ball",
      matchId,
      ...(cycleId ? { cycleId } : {}),
      seq: ball.sequence,
      sequence: ball.sequence,
      ball,
      innings,
    },
    ball.sequence,
  );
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

export function broadcastPredictionsUpdated(
  matchId: string,
  payload: Record<string, unknown>,
): void {
  const cycleId = getMatchCycleId(matchId);
  broadcastToMatch(matchId, {
    type: "predictions_updated",
    matchId,
    ...(cycleId ? { cycleId } : {}),
    ...payload,
  });
}

export function broadcastChatMessage(
  matchId: string,
  chatMessage: Record<string, unknown>,
): void {
  const cycleId = getMatchCycleId(matchId);
  broadcastToMatch(matchId, {
    type: "chat_message",
    matchId,
    ...(cycleId ? { cycleId } : {}),
    message: chatMessage,
  });
}

export function attachMatchWebSocket(
  httpServer: HttpServer,
  allowedOrigins?: string[],
): WebSocketServer {
  // Enable cross-instance Redis pub/sub fan-out if REDIS_URL is configured
  initRedis((envelope) => {
    deliverToLocalRoom(envelope.matchId, envelope.payload, envelope.sequence);
  });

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

    // Step 1: Register the socket in a synchronizing state (live events are buffered)
    const client: MatchClient = {
      ws,
      matchId,
      ip: clientIp,
      isAlive: true,
      state: "synchronizing",
      buffer: [],
      bufferOverflow: false,
    };
    addClientToRoom(client);

    // Public read-only live stream: ignore incoming client frames safely
    ws.on("message", () => {
      // No client-initiated mutations allowed over WebSocket
    });

    ws.on("pong", () => {
      client.isAlive = true;
    });

    ws.on("close", () => {
      client.buffer = [];
      removeClientFromRoom(client);
    });

    ws.on("error", () => {
      client.buffer = [];
      removeClientFromRoom(client);
    });

    try {
      const matchObjectId = new mongoose.Types.ObjectId(matchId);
      const cycleId = getMatchCycleId(matchId);

      // Step 3: Read historical events after the client's last sequence
      const latestBall = await Ball.findOne({ matchId: matchObjectId })
        .sort({ sequence: -1 })
        .select("sequence")
        .lean();
      const latestSequence = latestBall?.sequence ?? 0;

      if (ws.readyState !== WebSocket.OPEN) return;

      let lastSentSequence = since ?? latestSequence;

      // Step 4: Send ALL missed events in ascending sequence order using chunked replay
      if (since !== null && since < latestSequence) {
        let cursorSeq = since;
        let totalReplayed = 0;

        while (true) {
          const chunk = await Ball.find({
            matchId: matchObjectId,
            sequence: { $gt: cursorSeq },
          })
            .sort({ sequence: 1 })
            .limit(REPLAY_CHUNK_SIZE)
            .populate("striker", "displayName fullName role")
            .populate("nonStriker", "displayName fullName role")
            .populate("bowler", "displayName fullName role")
            .populate("wicket.playerOut", "displayName fullName")
            .populate("wicket.fielder", "displayName fullName");

          if (ws.readyState !== WebSocket.OPEN) return;
          if (chunk.length === 0) break;

          if (totalReplayed + chunk.length > MAX_REPLAY_BALLS) {
            client.buffer = [];
            client.state = "live";
            safeSend(ws, {
              type: "resync_required",
              matchId,
              ...(cycleId ? { cycleId } : {}),
              latestSequence,
              reason: "replay_window_exceeded",
            });
            return;
          }

          for (const ball of chunk) {
            safeSend(ws, {
              type: "ball",
              replayed: true,
              matchId,
              ...(cycleId ? { cycleId } : {}),
              seq: ball.sequence,
              sequence: ball.sequence,
              ball: formatBall(ball),
            });
            cursorSeq = ball.sequence;
            if (ball.sequence > lastSentSequence) {
              lastSentSequence = ball.sequence;
            }
            totalReplayed += 1;
          }

          if (chunk.length < REPLAY_CHUNK_SIZE) break;
        }
      }

      // Step 5: Send a consistent snapshot / synchronization marker
      const inningsList = await Innings.find({ matchId: matchObjectId }).sort({
        inningsNumber: 1,
      });

      if (ws.readyState !== WebSocket.OPEN) return;

      safeSend(ws, {
        type: "snapshot",
        matchId,
        ...(cycleId ? { cycleId } : {}),
        lastSequence: Math.max(latestSequence, lastSentSequence),
        innings: inningsList.map(formatInnings),
      });

      // Step 6: Flush buffered live events in ascending sequence order (or request REST resync on overflow)
      if (client.bufferOverflow) {
        client.buffer = [];
        client.bufferOverflow = false;
        client.state = "live";
        safeSend(ws, {
          type: "resync_required",
          matchId,
          ...(cycleId ? { cycleId } : {}),
          latestSequence: Math.max(latestSequence, lastSentSequence),
          reason: "sync_buffer_overflow",
        });
        return;
      }

      const bufferedBalls = client.buffer
        .filter(
          (evt): evt is BufferedEvent & { sequence: number } =>
            evt.sequence !== null && evt.sequence > lastSentSequence,
        )
        .sort((a, b) => a.sequence - b.sequence);
      const bufferedOthers = client.buffer.filter((evt) => evt.sequence === null);
      client.buffer = [];

      const flushedSequences = new Set<number>();
      for (const evt of bufferedBalls) {
        if (flushedSequences.has(evt.sequence)) continue;
        flushedSequences.add(evt.sequence);
        safeSend(ws, evt.payload);
        if (evt.sequence > lastSentSequence) {
          lastSentSequence = evt.sequence;
        }
      }

      for (const evt of bufferedOthers) {
        safeSend(ws, evt.payload);
      }

      // Step 7: Switch connection into normal live mode
      client.state = "live";
    } catch (err) {
      client.buffer = [];
      client.state = "live";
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
