import type { Server as HttpServer } from "node:http";
import mongoose from "mongoose";
import { WebSocket, WebSocketServer } from "ws";
import { Ball } from "../models/ball.model.js";
import { Innings } from "../models/innings.model.js";
import { formatBall, formatInnings } from "../services/scoring.service.js";
import {
  getRedisMatchCycleId,
  initRedis,
  isRedisConfigured,
  isRedisReady,
  publishMatchEvent,
  setRedisMatchCycleId,
  subscribeMatchChannel,
  unsubscribeMatchChannel,
  type RedisMatchEnvelope,
  type RedisSubscribeStatus,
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

// Single-flight coalesced snapshot caches (absorbs 10k+ simultaneous connect thundering herds)
const SNAPSHOT_CACHE_TTL_MS = 1500;
const latestSeqCache = new Map<string, { seq: number; expiresAt: number }>();
const latestSeqInflight = new Map<string, Promise<number>>();
const inningsListCache = new Map<string, { docs: unknown[]; expiresAt: number }>();
const inningsListInflight = new Map<string, Promise<unknown[]>>();

function invalidateSnapshotCache(matchId: string): void {
  latestSeqCache.delete(matchId);
  inningsListCache.delete(matchId);
}

async function getCachedLatestSequence(
  matchId: string,
  matchObjectId: mongoose.Types.ObjectId,
): Promise<number> {
  const cached = latestSeqCache.get(matchId);
  if (cached && cached.expiresAt > Date.now()) return cached.seq;
  const inflight = latestSeqInflight.get(matchId);
  if (inflight) return inflight;

  const p = Ball.findOne({ matchId: matchObjectId })
    .sort({ sequence: -1 })
    .select("sequence")
    .lean()
    .then((doc) => {
      const seq = doc?.sequence ?? 0;
      latestSeqCache.set(matchId, { seq, expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS });
      return seq;
    })
    .finally(() => latestSeqInflight.delete(matchId));

  latestSeqInflight.set(matchId, p);
  return p;
}

async function getCachedInningsList(
  matchId: string,
  matchObjectId: mongoose.Types.ObjectId,
): Promise<unknown[]> {
  const cached = inningsListCache.get(matchId);
  if (cached && cached.expiresAt > Date.now()) return cached.docs;
  const inflight = inningsListInflight.get(matchId);
  if (inflight) return inflight;

  const p = Innings.find({ matchId: matchObjectId })
    .sort({ inningsNumber: 1 })
    .then((docs) => {
      inningsListCache.set(matchId, { docs, expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS });
      return docs;
    })
    .finally(() => inningsListInflight.delete(matchId));

  inningsListInflight.set(matchId, p);
  return p;
}
const remoteEventQueues = new Map<
  string,
  { processing: boolean; queue: RedisMatchEnvelope[] }
>();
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
  void setRedisMatchCycleId(matchId, cycleId);
}

export function getMatchCycleId(matchId: string): string | null {
  return matchCycles.get(matchId) ?? null;
}

export async function getSharedMatchCycleId(matchId: string): Promise<string | null> {
  const fromRedis = await getRedisMatchCycleId(matchId);
  if (fromRedis) {
    matchCycles.set(matchId, fromRedis);
    return fromRedis;
  }
  return matchCycles.get(matchId) ?? null;
}

function reserveConnectionSlot(ip: string): boolean {
  if (totalConnections >= MAX_TOTAL_CONNECTIONS) return false;
  const currentIp = ipConnections.get(ip) ?? 0;
  if (currentIp >= MAX_CONNECTIONS_PER_IP) return false;
  totalConnections += 1;
  ipConnections.set(ip, currentIp + 1);
  return true;
}

function releaseConnectionSlot(ip: string): void {
  totalConnections = Math.max(0, totalConnections - 1);
  const ipCount = (ipConnections.get(ip) ?? 1) - 1;
  if (ipCount <= 0) {
    ipConnections.delete(ip);
  } else {
    ipConnections.set(ip, ipCount);
  }
}

function addClientToRoom(client: MatchClient): Promise<RedisSubscribeStatus> {
  let room = rooms.get(client.matchId);
  if (!room) {
    room = new Set<MatchClient>();
    rooms.set(client.matchId, room);
  }
  room.add(client);
  // Always await (deduplicated in-flight inside redis.ts) and return explicit subscribe status
  return subscribeMatchChannel(client.matchId);
}

function removeClientFromRoom(client: MatchClient): void {
  const room = rooms.get(client.matchId);
  if (!room || !room.has(client)) return;
  room.delete(client);
  releaseConnectionSlot(client.ip);
  if (room.size === 0) {
    rooms.delete(client.matchId);
    lastSeenSeqByMatch.delete(client.matchId);
    remoteEventQueues.delete(client.matchId);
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
  invalidateSnapshotCache(matchId);
  broadcastToMatch(
    matchId,
    {
      type: "ball",
      matchId,
      ...(cycleId ? { cycleId } : {}),
      seq: ball.sequence,
      sequence: ball.sequence,
      emittedAtMs: Date.now(),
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

export function broadcastCommentaryAudioReady(
  matchId: string,
  audio: { commentaryId: string; eventSequence: number; audioUrl: string } & Record<string, unknown>,
): void {
  const cycleId = getMatchCycleId(matchId);
  broadcastToMatch(matchId, {
    type: "COMMENTARY_AUDIO_READY",
    matchId,
    ...(cycleId ? { cycleId } : {}),
    eventSequence: audio.eventSequence,
    audio,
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

async function recoverCrossInstanceGapAll(
  matchId: string,
  fromExclusive: number,
  toExclusive: number,
): Promise<number> {
  if (!mongoose.Types.ObjectId.isValid(matchId)) return fromExclusive;
  const matchObjectId = new mongoose.Types.ObjectId(matchId);
  const cycleId = getMatchCycleId(matchId);
  let cursorSeq = fromExclusive;

  while (cursorSeq < toExclusive - 1) {
    const missingBalls = await Ball.find({
      matchId: matchObjectId,
      sequence: { $gt: cursorSeq, $lt: toExclusive },
    })
      .sort({ sequence: 1 })
      .limit(REPLAY_CHUNK_SIZE)
      .populate("striker", "displayName fullName role")
      .populate("nonStriker", "displayName fullName role")
      .populate("bowler", "displayName fullName role")
      .populate("wicket.playerOut", "displayName fullName")
      .populate("wicket.fielder", "displayName fullName");

    if (missingBalls.length === 0) break;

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
      cursorSeq = ball.sequence;
      lastSeenSeqByMatch.set(matchId, cursorSeq);
    }

    if (missingBalls.length < REPLAY_CHUNK_SIZE) break;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }

  return cursorSeq;
}

/**
 * Per-match serialized Redis event processor:
 * - Processes envelopes for each match strictly one at a time in FIFO order.
 * - Deduplicates repeated sequence numbers.
 * - Paginates ALL missing deliveries from MongoDB before delivering the incoming event.
 * - Advances lastSeenSeqByMatch ONLY after reconciliation completes.
 */
function enqueueRemoteMatchEvent(envelope: RedisMatchEnvelope): void {
  let state = remoteEventQueues.get(envelope.matchId);
  if (!state) {
    state = { processing: false, queue: [] };
    remoteEventQueues.set(envelope.matchId, state);
  }
  state.queue.push(envelope);

  if (state.processing) return;
  state.processing = true;

  void (async () => {
    try {
      while (state.queue.length > 0) {
        const current = state.queue.shift()!;
        const incomingSeq = current.sequence;

        if (incomingSeq !== null) {
          const prevSeq = lastSeenSeqByMatch.get(current.matchId) ?? 0;

          // Deduplicate repeated or already-reconciled Redis events
          if (incomingSeq <= prevSeq) {
            continue;
          }

          // Treat ANY incoming sequence > prevSeq + 1 as a gap — including when prevSeq === 0
          // on a newly started instance so historical deliveries (e.g. 1..100) are never skipped.
          if (incomingSeq > prevSeq + 1) {
            console.warn(
              `[Redis:sub] Sequence gap detected match=${current.matchId} prev=${prevSeq} got=${incomingSeq}; recovering full range from MongoDB.`,
            );
            let recoveredTo = prevSeq;
            try {
              recoveredTo = await recoverCrossInstanceGapAll(
                current.matchId,
                prevSeq,
                incomingSeq,
              );
            } catch (err) {
              console.warn(
                `[WS] Cross-instance gap recovery failed match=${current.matchId}:`,
                err instanceof Error ? err.message : err,
              );
              // Do NOT deliver incoming event or advance lastSeenSeqByMatch past an unrecovered gap
              deliverToLocalRoom(
                current.matchId,
                {
                  type: "resync_required",
                  matchId: current.matchId,
                  missedFrom: prevSeq + 1,
                  missedTo: incomingSeq - 1,
                  latestSequence: incomingSeq,
                  reason: "cross_instance_gap_unrecovered",
                },
                null,
              );
              continue;
            }

            if (recoveredTo < incomingSeq - 1) {
              console.warn(
                `[WS] Incomplete cross-instance gap recovery match=${current.matchId} recoveredTo=${recoveredTo} expected=${incomingSeq - 1}; refusing to advance cursor.`,
              );
              deliverToLocalRoom(
                current.matchId,
                {
                  type: "resync_required",
                  matchId: current.matchId,
                  missedFrom: recoveredTo + 1,
                  missedTo: incomingSeq - 1,
                  latestSequence: incomingSeq,
                  reason: "cross_instance_gap_incomplete",
                },
                null,
              );
              continue;
            }
          }

          // Deliver incoming event ONLY after all missing deliveries have been delivered contiguously
          deliverToLocalRoom(current.matchId, current.payload, incomingSeq);
          const updatedPrev = lastSeenSeqByMatch.get(current.matchId) ?? 0;
          if (incomingSeq > updatedPrev) {
            lastSeenSeqByMatch.set(current.matchId, incomingSeq);
          }
        } else {
          deliverToLocalRoom(current.matchId, current.payload, null);
        }
      }
    } finally {
      state.processing = false;
      if (state.queue.length === 0 && !rooms.has(envelope.matchId)) {
        remoteEventQueues.delete(envelope.matchId);
      }
    }
  })();
}

export function attachMatchWebSocket(
  httpServer: HttpServer,
  allowedOrigins?: string[],
): WebSocketServer {
  // Enable cross-instance Redis pub/sub fan-out if REDIS_URL is configured
  initRedis((envelope) => {
    enqueueRemoteMatchEvent(envelope);
  });

  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  wss.on("connection", async (ws, req) => {
    // Only trust X-Forwarded-For when running behind a configured trusted reverse proxy
    const trustProxy =
      process.env.TRUST_PROXY?.trim().toLowerCase() === "true" ||
      (process.env.NODE_ENV === "production" &&
        process.env.TRUST_PROXY?.trim().toLowerCase() !== "false");
    const forwardedIp =
      trustProxy && typeof req.headers["x-forwarded-for"] === "string"
        ? req.headers["x-forwarded-for"].split(",")[0]?.trim()
        : undefined;
    const clientIp = forwardedIp || req.socket.remoteAddress || "unknown";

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

    // Reserve connection slot synchronously BEFORE any await (eliminates TOCTOU race under concurrent bursts)
    if (totalConnections >= MAX_TOTAL_CONNECTIONS) {
      ws.close(1013, "Server connection limit reached.");
      return;
    }

    if (!reserveConnectionSlot(clientIp)) {
      ws.close(1008, "Too many connections from this IP.");
      return;
    }

    let slotOwnedByRoom = false;
    let slotReleased = false;
    const releasePreRoomSlot = () => {
      if (!slotOwnedByRoom && !slotReleased) {
        slotReleased = true;
        releaseConnectionSlot(clientIp);
      }
    };
    ws.once("close", releasePreRoomSlot);
    ws.once("error", releasePreRoomSlot);

    const requestUrl = new URL(req.url ?? "/ws", `http://${req.headers.host ?? "localhost"}`);
    const rawMatchId = requestUrl.searchParams.get("matchId")?.trim() ?? "";
    const sinceRaw = requestUrl.searchParams.get("since");

    let matchId = rawMatchId;
    if (rawMatchId === "demo") {
      if (!demoResolver) {
        releasePreRoomSlot();
        ws.close(1011, "Demo match resolver is not configured.");
        return;
      }
      try {
        matchId = await demoResolver();
      } catch {
        releasePreRoomSlot();
        ws.close(1011, "Demo match is not ready yet.");
        return;
      }
    }

    if (!matchId || !mongoose.Types.ObjectId.isValid(matchId)) {
      releasePreRoomSlot();
      ws.close(1008, "Valid matchId query parameter is required.");
      return;
    }

    if (ws.readyState !== WebSocket.OPEN) {
      releasePreRoomSlot();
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
    slotOwnedByRoom = true;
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
      // Step 2: Guarantee Redis pub/sub subscription status is known BEFORE reading the replay boundary
      const subStatus = await subscriptionReady;
      if (ws.readyState !== WebSocket.OPEN) return;

      if (isRedisConfigured() && subStatus !== "subscribed") {
        console.warn(
          `[WS] Entering degraded mode for match=${matchId}: Redis subscribe status=${subStatus}.`,
        );
        safeSend(ws, {
          type: "resync_required",
          matchId,
          reason: subStatus === "failed" ? "redis_subscribe_failed" : "redis_unavailable",
          degraded: true,
        });
        ws.close(1013, "Distributed realtime channel unavailable; please reconnect.");
        return;
      }

      const matchObjectId = new mongoose.Types.ObjectId(matchId);
      const cycleId = getMatchCycleId(matchId);

      // Step 3: Read latest sequence (single-flight cached to prevent thundering herd on 10k+ connects)
      const latestSequence = await getCachedLatestSequence(matchId, matchObjectId);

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
            if (ball.sequence !== cursorSeq + 1) {
              // Continuity break in persisted history; stop advancing rather than skipping a sequence
              return cursorSeq;
            }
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
        // Verify continuity: do NOT advertise a higher synchronized cursor if replay was incomplete
        if (lastSentSequence < latestSequence) {
          client.buffer = [];
          safeSend(ws, {
            type: "resync_required",
            matchId,
            ...(cycleId ? { cycleId } : {}),
            missedFrom: lastSentSequence + 1,
            missedTo: latestSequence,
            latestSequence,
            reason: "initial_replay_incomplete",
          });
          ws.close(1013, "Initial replay incomplete; please reconnect.");
          return;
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

      // Step 5: Send a consistent snapshot / synchronization marker (single-flight cached)
      const inningsList = (await getCachedInningsList(
        matchId,
        matchObjectId,
      )) as Parameters<typeof formatInnings>[0][];

      if (ws.readyState !== WebSocket.OPEN) return;

      const reconciledHighWater = Math.max(
        latestSequence,
        lastSentSequence,
        client.highWaterSequence,
      );

      // If still overflowing after max catch-up passes, report exact missing range and close cleanly
      if (client.bufferOverflow) {
        const missedFrom = client.overflowFromSeq ?? lastSentSequence + 1;
        const missedTo = client.overflowToSeq ?? reconciledHighWater;
        client.buffer = [];
        client.bufferOverflow = false;
        client.overflowFromSeq = null;
        client.overflowToSeq = null;
        safeSend(ws, {
          type: "resync_required",
          matchId,
          ...(cycleId ? { cycleId } : {}),
          missedFrom,
          missedTo,
          latestSequence: reconciledHighWater,
          reason: "sync_buffer_overflow",
        });
        ws.close(1013, "Sync buffer overflow; please reconnect.");
        return;
      }

      safeSend(ws, {
        type: "snapshot",
        matchId,
        ...(cycleId ? { cycleId } : {}),
        lastSequence: lastSentSequence,
        innings: inningsList.map(formatInnings),
      });

      // Step 6: Flush buffered live events in STRICT CONTIGUOUS ascending sequence order
      // If a gap appears inside the buffer, recover the missing range from MongoDB BEFORE switching to live.
      const flushedSequences = new Set<number>();
      let drainPass = 0;

      while (client.buffer.length > 0 && drainPass < MAX_CATCHUP_PASSES) {
        drainPass += 1;
        const bufferedBalls = client.buffer
          .filter(
            (evt): evt is BufferedEvent & { sequence: number } =>
              evt.sequence !== null && evt.sequence > lastSentSequence,
          )
          .sort((a, b) => a.sequence - b.sequence);
        const bufferedOthers = client.buffer.filter((evt) => evt.sequence === null);
        client.buffer = [];

        for (const evt of bufferedBalls) {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (flushedSequences.has(evt.sequence) || evt.sequence <= lastSentSequence) {
            continue;
          }

          // Verify strict sequence continuity before delivering this buffered event
          if (evt.sequence !== lastSentSequence + 1) {
            const recoveredTo = await replayBallsRange(lastSentSequence, evt.sequence - 1);
            if (ws.readyState !== WebSocket.OPEN) return;
            if (recoveredTo > lastSentSequence) {
              lastSentSequence = recoveredTo;
            }
            if (evt.sequence !== lastSentSequence + 1) {
              // Gap could not be closed yet; DO NOT switch to live — request explicit resync and close
              client.buffer = [];
              safeSend(ws, {
                type: "resync_required",
                matchId,
                ...(cycleId ? { cycleId } : {}),
                missedFrom: lastSentSequence + 1,
                missedTo: evt.sequence - 1,
                latestSequence: Math.max(latestSequence, evt.sequence, client.highWaterSequence),
                reason: "buffer_continuity_gap",
              });
              ws.close(1013, "Buffer continuity gap; please reconnect.");
              return;
            }
          }

          flushedSequences.add(evt.sequence);
          safeSend(ws, evt.payload);
          lastSentSequence = evt.sequence;
        }

        for (const evt of bufferedOthers) {
          safeSend(ws, evt.payload);
        }
      }

      // Explicit final check: NEVER enter live mode if any buffered events remain or buffer overflowed
      if (client.buffer.length > 0 || client.bufferOverflow) {
        const missedFrom = client.overflowFromSeq ?? lastSentSequence + 1;
        const missedTo =
          client.overflowToSeq ??
          Math.max(latestSequence, lastSentSequence, client.highWaterSequence);
        client.buffer = [];
        client.bufferOverflow = false;
        safeSend(ws, {
          type: "resync_required",
          matchId,
          ...(cycleId ? { cycleId } : {}),
          missedFrom,
          missedTo,
          latestSequence: missedTo,
          reason: "sync_drain_incomplete",
        });
        ws.close(1013, "Sync drain incomplete; please reconnect.");
        return;
      }

      // Step 7: Switch connection into normal live mode ONLY after buffer is empty & continuity is verified
      client.state = "live";
    } catch (err) {
      client.buffer = [];
      console.error("WebSocket initial sync error:", err);
      safeSend(ws, {
        type: "resync_required",
        matchId,
        reason: "initial_sync_failed",
      });
      ws.close(1011, "Initial synchronization failed; please reconnect.");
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

export function broadcastSettingsUpdated(settings: {
  elevenLabsVoiceEnabled: boolean;
  geminiCommentaryEnabled: boolean;
  geminiAskEnabled: boolean;
  geminiSummaryEnabled: boolean;
  geminiModerationEnabled: boolean;
  chatEnabled: boolean;
  maintenanceMode: boolean;
}): void {
  const payload = {
    type: "SETTINGS_UPDATED",
    settings,
  };
  for (const room of rooms.values()) {
    for (const client of room) {
      safeSend(client.ws, payload);
    }
  }
}
