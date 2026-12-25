import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Database,
  RefreshCw,
  Volume2,
} from "lucide-react";
import { api, getApiErrorMessage } from "../../api/client.ts";
import Loader from "../Loader.tsx";
import Modal from "../Modal.tsx";

interface QueueCounts {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

interface JobPreview {
  id: string;
  name: string;
  attemptsMade: number;
  failedReason: string | null;
  durationMs: number | null;
  timestamp: number;
  finishedOn: number | null;
}

interface DetailedQueue {
  counts: QueueCounts;
  recentFailed: JobPreview[];
  recentCompleted: JobPreview[];
}

interface QueueAnalyticsResponse {
  redis: {
    configured: boolean;
    ready: boolean;
    subscribedChannels: number;
    trackedMatches: number;
    publishAttempts: number;
    publishSuccesses: number;
    publishFailures: number;
    publishSkippedUnavailable: number;
    subscribeFailures: number;
    lastPublishError: string | null;
    lastPublishErrorAt: string | null;
    lastSubscribeError: string | null;
    lastSubscribeErrorAt: string | null;
  };
  redisInfo: {
    available: boolean;
    redisVersion: string | null;
    usedMemoryHuman: string | null;
    connectedClients: number | null;
    uptimeSeconds: number | null;
    totalKeys: number | null;
  };
  workers: {
    started: boolean;
    concurrency: {
      commentary: number;
      audio: number;
      matchSummary: number;
    };
  };
  bullmq: {
    enabled: boolean;
    error?: string;
    queues: {
      commentary: DetailedQueue;
      audio: DetailedQueue;
      matchSummary: DetailedQueue;
    } | null;
  };
  elevenlabs: {
    configured: boolean;
    modelId: string;
    cachedClips: number;
    requests: number;
    successes: number;
    failures: number;
    cacheHits: number;
    droppedStale: number;
    lastLatencyMs: number | null;
    lastError: string | null;
  };
  websocket: {
    totalConnections: number;
    activeRooms: number;
    maxTotalConnections: number;
    maxConnectionsPerIp: number;
    maxBufferedBytes: number;
    slowClientDisconnects: number;
    redisPubSubReady: boolean;
  };
  timestamp: string;
}

type ModalTab = "overview" | "jobs" | "pubsub" | "workers";
type QueueKey = "commentary" | "audio" | "matchSummary";

const QUEUE_META: Record<QueueKey, { name: string; desc: string }> = {
  commentary: { name: "krikbuzz-commentary", desc: "Gemini AI & Fallback" },
  audio: { name: "krikbuzz-audio", desc: "ElevenLabs HD MP3" },
  matchSummary: { name: "krikbuzz-match-summary", desc: "Post-Match Wrap-Up" },
};

function formatUptime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "—";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function formatTime(ts: number | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function StatBox({
  label,
  value,
  tone = "text-[#111827]",
}: {
  label: string;
  value: string | number;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">{label}</p>
      <p className={`mt-1 text-lg font-extrabold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

export default function RedisBullMQModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [data, setData] = useState<QueueAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ModalTab>("overview");
  const [selectedQueue, setSelectedQueue] = useState<QueueKey>("commentary");
  const [autoRefresh, setAutoRefresh] = useState(true);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get<QueueAnalyticsResponse>("/admin/queues");
      setData(res.data);
      setError(null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load Redis & BullMQ analytics."));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadData(false);
  }, [open, loadData]);

  useEffect(() => {
    if (!open || !autoRefresh) return;
    const id = window.setInterval(() => {
      void loadData(true);
    }, 3000);
    return () => window.clearInterval(id);
  }, [open, autoRefresh, loadData]);

  const activeQueue = data?.bullmq.queues?.[selectedQueue] ?? null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      eyebrow="Infrastructure"
      title="Redis & BullMQ Inspector"
      description="Live queue counts, worker concurrency, Pub/Sub health, and recent jobs."
      icon={
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#2563EB]">
          <Database className="h-5 w-5" strokeWidth={2.25} />
        </div>
      }
      bodyClassName="flex flex-1 flex-col overflow-hidden p-0"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
          <span>
            Last updated:{" "}
            <strong className="font-bold text-[#334155] tabular-nums">
              {data ? new Date(data.timestamp).toLocaleTimeString() : "—"}
            </strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`h-8 rounded-lg border px-3 text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                autoRefresh
                  ? "border-[#059669] bg-[#ECFDF5] text-[#047857]"
                  : "border-[#E2E8F0] bg-white text-[#64748B]"
              }`}
            >
              {autoRefresh ? "Live 3s" : "Paused"}
            </button>
            <button
              type="button"
              onClick={() => void loadData(false)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-[11px] font-bold uppercase tracking-wider text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>
      }
    >
      {/* Tabs */}
      <div className="flex shrink-0 overflow-x-auto border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 sm:px-6">
        {(
          [
            { id: "overview", label: "Overview", icon: Activity },
            { id: "jobs", label: "Queues & Jobs", icon: Database },
            { id: "pubsub", label: "Redis Pub/Sub", icon: Cpu },
            { id: "workers", label: "Workers & TTS", icon: Volume2 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold uppercase tracking-wider cursor-pointer ${
                active
                  ? "border-[#2563EB] bg-white text-[#2563EB]"
                  : "border-transparent text-[#64748B] hover:text-[#111827]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={2.25} />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-5">
        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {loading && !data ? (
          <div className="flex justify-center py-16">
            <Loader size="md" text="Inspecting Redis & BullMQ..." />
          </div>
        ) : data ? (
          <>
            {tab === "overview" && (
              <div className="space-y-5">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#475569]">
                      Redis Server
                    </h4>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        data.redis.ready
                          ? "bg-[#DCFCE7] text-[#15803D]"
                          : "bg-[#FEE2E2] text-[#B91C1C]"
                      }`}
                    >
                      {data.redis.ready
                        ? "Connected"
                        : data.redis.configured
                          ? "Unavailable"
                          : "Not Configured"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <StatBox label="Memory" value={data.redisInfo.usedMemoryHuman ?? "—"} />
                    <StatBox label="Clients" value={data.redisInfo.connectedClients ?? "—"} />
                    <StatBox label="Keys" value={data.redisInfo.totalKeys ?? "—"} />
                    <StatBox label="Uptime" value={formatUptime(data.redisInfo.uptimeSeconds)} />
                    <StatBox label="Version" value={data.redisInfo.redisVersion ?? "—"} />
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-[#475569]">
                    BullMQ Queues
                  </h4>
                  {data.bullmq.queues ? (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      {(["commentary", "audio", "matchSummary"] as QueueKey[]).map((key) => {
                        const q = data.bullmq.queues![key];
                        return (
                          <div
                            key={key}
                            className="rounded-lg border border-[#E2E8F0] bg-white p-4 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-xs font-extrabold text-[#111827]">
                                  {QUEUE_META[key].name}
                                </p>
                                <p className="text-[11px] text-[#64748B]">
                                  {QUEUE_META[key].desc}
                                </p>
                              </div>
                              <span className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-bold text-[#334155]">
                                ×{data.workers.concurrency[key]}
                              </span>
                            </div>
                            <div className="grid grid-cols-5 gap-1 border-t border-[#F1F5F9] pt-3 text-center tabular-nums">
                              <div>
                                <p className="text-[9px] font-bold uppercase text-[#64748B]">Wait</p>
                                <p className="text-sm font-extrabold text-[#D97706]">{q.counts.waiting}</p>
                              </div>
                              <div>
                                <p className="text-[9px] font-bold uppercase text-[#64748B]">Act</p>
                                <p className="text-sm font-extrabold text-[#2563EB]">{q.counts.active}</p>
                              </div>
                              <div>
                                <p className="text-[9px] font-bold uppercase text-[#64748B]">Done</p>
                                <p className="text-sm font-extrabold text-[#059669]">{q.counts.completed}</p>
                              </div>
                              <div>
                                <p className="text-[9px] font-bold uppercase text-[#64748B]">Fail</p>
                                <p className="text-sm font-extrabold text-[#DC2626]">{q.counts.failed}</p>
                              </div>
                              <div>
                                <p className="text-[9px] font-bold uppercase text-[#64748B]">Dly</p>
                                <p className="text-sm font-extrabold text-[#7C3AED]">{q.counts.delayed}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
                      {data.bullmq.error || "BullMQ is running in fallback mode (Redis not configured)."}
                    </p>
                  )}
                </div>
              </div>
            )}

            {tab === "jobs" && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {(["commentary", "audio", "matchSummary"] as QueueKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedQueue(key)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                        selectedQueue === key
                          ? "border-[#111827] bg-[#111827] text-white"
                          : "border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]"
                      }`}
                    >
                      {QUEUE_META[key].name}
                    </button>
                  ))}
                </div>

                {!activeQueue ? (
                  <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs text-[#64748B]">
                    No BullMQ queue data available.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
                      <div className="flex items-center gap-2 border-b border-[#E2E8F0] bg-[#FEF2F2] px-4 py-2.5">
                        <AlertCircle className="h-3.5 w-3.5 text-[#DC2626]" />
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#991B1B]">
                          Recent Failed ({activeQueue.recentFailed.length})
                        </h4>
                      </div>
                      <div className="divide-y divide-[#F1F5F9]">
                        {activeQueue.recentFailed.length === 0 ? (
                          <p className="px-4 py-6 text-center text-xs text-[#64748B]">
                            No failed jobs in retention window.
                          </p>
                        ) : (
                          activeQueue.recentFailed.map((job) => (
                            <div key={job.id} className="p-3 space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-[#111827] truncate">{job.name}</span>
                                <span className="shrink-0 text-[10px] font-bold text-[#DC2626]">
                                  {job.attemptsMade} attempt(s)
                                </span>
                              </div>
                              <p className="font-mono text-[10px] text-[#64748B] truncate">{job.id}</p>
                              {job.failedReason && (
                                <p className="text-[11px] text-[#991B1B] break-words">
                                  {job.failedReason}
                                </p>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
                      <div className="flex items-center gap-2 border-b border-[#E2E8F0] bg-[#ECFDF5] px-4 py-2.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#065F46]">
                          Recent Completed ({activeQueue.recentCompleted.length})
                        </h4>
                      </div>
                      <div className="divide-y divide-[#F1F5F9]">
                        {activeQueue.recentCompleted.length === 0 ? (
                          <p className="px-4 py-6 text-center text-xs text-[#64748B]">
                            No completed jobs yet.
                          </p>
                        ) : (
                          activeQueue.recentCompleted.map((job) => (
                            <div key={job.id} className="p-3 space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-[#111827] truncate">{job.name}</span>
                                <span className="shrink-0 text-[10px] font-bold text-[#059669] tabular-nums">
                                  {job.durationMs !== null ? `${job.durationMs}ms` : "—"}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[10px] text-[#64748B]">
                                <span className="font-mono truncate">{job.id}</span>
                                <span className="shrink-0 tabular-nums">{formatTime(job.finishedOn)}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "pubsub" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <StatBox label="Subscribed Channels" value={data.redis.subscribedChannels} />
                  <StatBox label="Tracked Matches" value={data.redis.trackedMatches} />
                  <StatBox
                    label="Publish Success"
                    value={data.redis.publishSuccesses}
                    tone="text-[#059669]"
                  />
                  <StatBox
                    label="Publish Failures"
                    value={data.redis.publishFailures}
                    tone={data.redis.publishFailures > 0 ? "text-[#DC2626]" : "text-[#111827]"}
                  />
                  <StatBox label="Publish Attempts" value={data.redis.publishAttempts} />
                  <StatBox
                    label="Skipped (Down)"
                    value={data.redis.publishSkippedUnavailable}
                    tone="text-[#D97706]"
                  />
                  <StatBox
                    label="Subscribe Failures"
                    value={data.redis.subscribeFailures}
                    tone={data.redis.subscribeFailures > 0 ? "text-[#DC2626]" : "text-[#111827]"}
                  />
                  <StatBox
                    label="WS Slow Drops"
                    value={data.websocket.slowClientDisconnects}
                    tone="text-[#2563EB]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <StatBox label="WS Connections" value={data.websocket.totalConnections} />
                  <StatBox label="Active Rooms" value={data.websocket.activeRooms} />
                  <StatBox
                    label="Max Buffered Bytes"
                    value={`${Math.round(data.websocket.maxBufferedBytes / 1024)} KB`}
                  />
                </div>

                {(data.redis.lastPublishError || data.redis.lastSubscribeError) && (
                  <div className="space-y-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                    {data.redis.lastPublishError && (
                      <p>
                        <strong>Last Publish Error:</strong> {data.redis.lastPublishError}
                      </p>
                    )}
                    {data.redis.lastSubscribeError && (
                      <p>
                        <strong>Last Subscribe Error:</strong> {data.redis.lastSubscribeError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {tab === "workers" && (
              <div className="space-y-5">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#475569]">
                      BullMQ Workers
                    </h4>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        data.workers.started
                          ? "bg-[#DCFCE7] text-[#15803D]"
                          : "bg-[#F1F5F9] text-[#475569]"
                      }`}
                    >
                      {data.workers.started ? "Running" : "Stopped / Fallback"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <StatBox label="Commentary Concurrency" value={data.workers.concurrency.commentary} />
                    <StatBox label="Audio Concurrency" value={data.workers.concurrency.audio} />
                    <StatBox label="Summary Concurrency" value={data.workers.concurrency.matchSummary} />
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#475569]">
                      ElevenLabs HD Voice ({data.elevenlabs.modelId})
                    </h4>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        data.elevenlabs.configured
                          ? "bg-[#DCFCE7] text-[#15803D]"
                          : "bg-[#F1F5F9] text-[#475569]"
                      }`}
                    >
                      {data.elevenlabs.configured ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <StatBox label="TTS Requests" value={data.elevenlabs.requests} />
                    <StatBox label="Successes" value={data.elevenlabs.successes} tone="text-[#059669]" />
                    <StatBox label="Cache Hits" value={data.elevenlabs.cacheHits} tone="text-[#2563EB]" />
                    <StatBox label="Cached Clips" value={data.elevenlabs.cachedClips} />
                    <StatBox label="Failures" value={data.elevenlabs.failures} tone="text-[#DC2626]" />
                    <StatBox label="Dropped Stale" value={data.elevenlabs.droppedStale} tone="text-[#D97706]" />
                    <StatBox
                      label="Last Latency"
                      value={
                        data.elevenlabs.lastLatencyMs !== null
                          ? `${data.elevenlabs.lastLatencyMs}ms`
                          : "—"
                      }
                    />
                  </div>
                  {data.elevenlabs.lastError && (
                    <p className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                      Latest ElevenLabs error: {data.elevenlabs.lastError}
                    </p>
                  )}
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
