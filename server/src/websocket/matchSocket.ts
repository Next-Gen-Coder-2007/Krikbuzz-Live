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
  highWaterSequence: number;
  overflowFromSeq: number | null;
  overflowToSeq: number | null;
}

const rooms = new Map<string, Set<MatchClient>>();
const matchCycles = new Map<string, string>();
const lastSeenSeqByMatch = new Map<string, number>();
const ipConnections = new Map<string, number>();
function getPositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const REPLAY_CHUNK_SIZE = getPositiveIntEnv("WS_REPLAY_CHUNK_SIZE", 100);
const MAX_SYNC_BUFFER = getPositiveIntEnv("WS_MAX_SYNC_BUFFER", 500);
const MAX_CATCHUP_PASSES = 5;
const MAX_WS_PAYLOAD_BYTES = 4096;
const MAX_BUFFERED_BYTES = getPositiveIntEnv("WS_MAX_BUFFERED_BYTES", 1024 * 1024);
const MAX_CONNECTIONS_PER_IP = getPositiveIntEnv("WS_MAX_CONNECTIONS_PER_IP", 100);
const MAX_TOTAL_CONNECTIONS = getPositiveIntEnv("WS_MAX_TOTAL_CONNECTIONS", 10_000);
const HEARTBEAT_INTERVAL_MS = 30_000;
let totalConnections = 0;
let slowClientDisconnects = 0;

export function getWebSocketStats() {
  return {
    totalConnections,
    activeRooms: rooms.size,
    maxTotalConnections: MAX_TOTAL_CONNECTIONS,
    maxConnectionsPerIp: MAX_CONNECTIONS_PER_IP,
    maxBufferedBytes: MAX_BUFFERED_BYTES,
    slowClientDisconnects,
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

function addClientToRoom(client: MatchClient): Promise<void> {
  let room = rooms.get(client.matchId);
  if (!room) {
    room = new Set<MatchClient>();
    rooms.set(client.matchId, room);
  }
  room.add(client);
  totalConnections += 1;
  ipConnections.set(client.ip, (ipConnections.get(client.ip) ?? 0) + 1);
  // Always await (deduplicated in-flight inside redis.ts) so no client reads the replay boundary
  // before this instance's Redis match channel subscription is guaranteed active.
  return subscribeMatchChannel(client.matchId);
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
    lastSeenSeqByMatch.delete(client.matchId);
    void unsubscribeMatchChannel(client.matchId);
  }
}

function sendSerialized(ws: WebSocket, serialized: string): boolean {
  if (ws.readyState !== WebSocket.OPEN) return false;
  if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
    slowClientDisconnects += 1;
    // Disconnect slow consumer so it reconnects cleanly and replays missed balls from MongoDB
    ws.close(4008, "Client too slow");
    return false;
  }
  ws.send(serialized);
  return true;
}

function safeSend(ws: WebSocket, payload: unknown): boolean {
  if (ws.readyState !== WebSocket.OPEN) return false;
  return sendSerialized(ws, JSON.stringify(payload));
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
      if (sequence !== null && sequence > client.highWaterSequence) {
        client.highWaterSequence = sequence;
      }
      if (client.buffer.length >= MAX_SYNC_BUFFER || client.bufferOverflow) {
        client.bufferOverflow = true;
        if (sequence !== null) {
          client.overflowFromSeq =
            client.overflowFromSeq === null
              ? sequence
              : Math.min(client.overflowFromSeq, sequence);
          client.overflowToSeq =
            client.overflowToSeq === null
              ? sequence
              : Math.max(client.overflowToSeq, sequence);
        }
        client.buffer.length = 0;
      } else {
        client.buffer.push({ sequence, payload });
      }
      continue;
    }

    if (serialized === null) {
      serialized = JSON.stringify(payload);
    }
    sendSerialized(client.ws, serialized);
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

async function recoverCrossInstanceGap(
  matchId: string,
  fromExclusive: number,
  toExclusive: number,
): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(matchId)) return;
  try {
    const missingBalls = await Ball.find({
      matchId: new mongoose.Types.ObjectId(matchId),
      sequence: { $gt: fromExclusive, $lt: toExclusive },
    })
      .sort({ sequence: 1 })
      .limit(REPLAY_CHUNK_SIZE)
      .populate("striker", "displayName fullName role")
      .populate("nonStriker", "displayName fullName role")
      .populate("bowler", "displayName fullName role")
      .populate("wicket.playerOut", "displayName fullName")
      .populate("wicket.fielder", "displayName fullName");

    const cycleId = getMatchCycleId(matchId);
    for (const ball of missingBalls) {
      deliverToLocalRoom(
        matchId,
        {
          type: "ball",
          replayed: true,
          matchId,
          ...(cycleId ? { cycleId } : {}),
          seq: ball.sequence,
          sequence: ball.sequence,
          ball: formatBall(ball),
        },
        ball.sequence,
      );
    }
  } catch (err) {
    console.warn(
      `[WS] Failed to recover cross-instance gap match=${matchId} (${fromExclusive + 1}..${toExclusive - 1}):`,
      err instanceof Error ? err.message : err,
    );
  }
}

export function attachMatchWebSocket(
  httpServer: HttpServer,
  allowedOrigins?: string[],
): WebSocketServer {
  // Enable cross-instance Redis pub/sub fan-out if REDIS_URL is configured
  initRedis((envelope) => {
    const incomingSeq = envelope.sequence;
    if (incomingSeq !== null) {
      const prevSeq = lastSeenSeqByMatch.get(envelope.matchId) ?? 0;
      if (prevSeq > 0 && incomingSeq > prevSeq + 1) {
        console.warn(
          `[Redis:sub] Sequence gap detected match=${envelope.matchId} prev=${prevSeq} got=${incomingSeq}; recovering from MongoDB.`,
        );
        void recoverCrossInstanceGap(envelope.matchId, prevSeq, incomingSeq).finally(() => {
          deliverToLocalRoom(envelope.matchId, envelope.payload, incomingSeq);
        });
        lastSeenSeqByMatch.set(envelope.matchId, incomingSeq);
        return;
      }
      if (incomingSeq > prevSeq) {
        lastSeenSeqByMatch.set(envelope.matchId, incomingSeq);
      }
    }
    deliverToLocalRoom(envelope.matchId, envelope.payload, incomingSeq);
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
      highWaterSequence: 0,
      overflowFromSeq: null,
      overflowToSeq: null,
    };
    const subscriptionReady = addClientToRoom(client);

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
      // Step 2: Guarantee Redis pub/sub subscription is active BEFORE reading the replay boundary
      await subscriptionReady;
      if (ws.readyState !== WebSocket.OPEN) return;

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

      const replayBallsRange = async (fromExclusive: number, toInclusive: number): Promise<number> => {
        let cursorSeq = fromExclusive;
        while (cursorSeq < toInclusive) {
          const chunk = await Ball.find({
            matchId: matchObjectId,
            sequence: { $gt: cursorSeq, $lte: toInclusive },
          })
            .sort({ sequence: 1 })
            .limit(REPLAY_CHUNK_SIZE)
            .populate("striker", "displayName fullName role")
            .populate("nonStriker", "displayName fullName role")
            .populate("bowler", "displayName fullName role")
            .populate("wicket.playerOut", "displayName fullName")
            .populate("wicket.fielder", "displayName fullName");

          if (ws.readyState !== WebSocket.OPEN) return cursorSeq;
          if (chunk.length === 0) break;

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
          }

          if (chunk.length < REPLAY_CHUNK_SIZE || cursorSeq >= toInclusive) break;

          // Yield to the event loop between batches so large replays never starve live broadcasts
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
        return cursorSeq;
      };

      // Step 4: Send ALL missed events in ascending sequence order using unbounded paginated cursor replay
      if (since !== null && since < latestSequence) {
        const replayedTo = await replayBallsRange(since, latestSequence);
        if (ws.readyState !== WebSocket.OPEN) return;
        if (replayedTo > lastSentSequence) {
          lastSentSequence = replayedTo;
        }
      }

      // Step 4b: If the sync buffer overflowed while replaying, catch up from MongoDB using the tracked high-water sequence
      let catchupPass = 0;
      while (client.bufferOverflow && catchupPass < MAX_CATCHUP_PASSES) {
        const targetHighWater = Math.max(client.highWaterSequence, client.overflowToSeq ?? 0);
        client.bufferOverflow = false;
        client.overflowFromSeq = null;
        client.overflowToSeq = null;
        catchupPass += 1;

        if (targetHighWater > lastSentSequence) {
          const caughtUpTo = await replayBallsRange(lastSentSequence, targetHighWater);
          if (ws.readyState !== WebSocket.OPEN) return;
          if (caughtUpTo > lastSentSequence) {
            lastSentSequence = caughtUpTo;
          }
        }
      }

      // Step 5: Send a consistent snapshot / synchronization marker
      const inningsList = await Innings.find({ matchId: matchObjectId }).sort({
        inningsNumber: 1,
      });

      if (ws.readyState !== WebSocket.OPEN) return;

      const reconciledHighWater = Math.max(
        latestSequence,
        lastSentSequence,
        client.highWaterSequence,
      );

      // If still overflowing after max catch-up passes, report exact missing range for explicit client recovery
      if (client.bufferOverflow) {
        const missedFrom = client.overflowFromSeq ?? lastSentSequence + 1;
        const missedTo = client.overflowToSeq ?? reconciledHighWater;
        client.buffer = [];
        client.bufferOverflow = false;
        client.overflowFromSeq = null;
        client.overflowToSeq = null;
        client.state = "live";
        safeSend(ws, {
          type: "resync_required",
          matchId,
          ...(cycleId ? { cycleId } : {}),
          missedFrom,
          missedTo,
          latestSequence: reconciledHighWater,
          reason: "sync_buffer_overflow",
        });
        return;
      }

      safeSend(ws, {
        type: "snapshot",
        matchId,
        ...(cycleId ? { cycleId } : {}),
        lastSequence: Math.max(latestSequence, lastSentSequence),
        innings: inningsList.map(formatInnings),
      });

      // Step 6: Flush buffered live events in ascending sequence order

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
