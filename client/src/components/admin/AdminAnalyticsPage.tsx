import { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw, Sparkles, Trophy, Users } from "lucide-react";
import { api, getApiErrorMessage } from "../../api/client.ts";
import { useMessage } from "../../context/MessageContext.tsx";
import Loader from "../Loader.tsx";
import RedisBullMQModal from "./RedisBullMQModal.tsx";
import type { AdminStatsResponse } from "./adminStatsTypes.ts";

function BarRow({
  label,
  value,
  max,
  colorClass,
  suffix = "",
}: {
  label: string;
  value: number;
  max: number;
  colorClass: string;
  suffix?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs font-bold">
        <span className="text-[#334155] capitalize">{label.replace(/_/g, " ")}</span>
        <span className="text-[#111827] tabular-nums">
          {value.toLocaleString()}
          {suffix}
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
        <div
          className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function AdminAnalyticsPage() {
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [queueModalOpen, setQueueModalOpen] = useState(false);
  const { showError } = useMessage();

  const fetchStats = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      try {
        const { data } = await api.get<AdminStatsResponse>("/admin/stats");
        setStats(data);
      } catch (err) {
        showError(getApiErrorMessage(err, "Failed to load analytics data."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showError],
  );

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  if (loading && !stats) {
    return (
      <div className="flex justify-center rounded-xl border border-[#E2E8F0] bg-white py-20">
        <Loader size="md" text="Loading analytics..." />
      </div>
    );
  }

  if (!stats) return null;

  const { overview, analytics, system } = stats;
  const maxFormat = Math.max(
    1,
    analytics.matchesByFormat.T20,
    analytics.matchesByFormat.ODI,
    analytics.matchesByFormat.TEST,
  );
  const maxRole = Math.max(1, ...analytics.playersByRole.map((r) => r.count));
  const maxSquad = Math.max(1, ...analytics.topTeamsBySquad.map((t) => t.players));
  const maxScoring = Math.max(
    1,
    overview.balls.fours,
    overview.balls.sixes,
    overview.balls.wickets,
    overview.balls.extras,
  );

  const geminiShare =
    overview.commentary.total > 0
      ? Math.round((overview.commentary.gemini / overview.commentary.total) * 100)
      : 0;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Platform Insights
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Analytics
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Match distribution, squad composition, scoring events, and Gemini AI commentary performance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchStats(true)}
          disabled={refreshing}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} strokeWidth={2} />
          Refresh
        </button>
      </header>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#2563EB]" strokeWidth={2.25} />
            <h3 className="text-sm font-extrabold text-[#111827]">Matches by Format</h3>
          </div>
          <div className="space-y-3.5">
            <BarRow
              label="T20"
              value={analytics.matchesByFormat.T20}
              max={maxFormat}
              colorClass="bg-[#2563EB]"
            />
            <BarRow
              label="ODI"
              value={analytics.matchesByFormat.ODI}
              max={maxFormat}
              colorClass="bg-[#059669]"
            />
            <BarRow
              label="TEST"
              value={analytics.matchesByFormat.TEST}
              max={maxFormat}
              colorClass="bg-[#111827]"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#6D28D9]" strokeWidth={2.25} />
            <h3 className="text-sm font-extrabold text-[#111827]">
              AI Commentary Performance
            </h3>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Gemini Share
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#6D28D9] tabular-nums">
                {geminiShare}%
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Last Latency
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#111827] tabular-nums">
                {system.gemini.lastLatencyMs !== null ? `${system.gemini.lastLatencyMs}ms` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Quota Errors
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#DC2626] tabular-nums">
                {system.gemini.quotaErrors}
              </p>
            </div>
          </div>
          <div className="space-y-3">
            <BarRow
              label="Gemini AI"
              value={overview.commentary.gemini}
              max={Math.max(1, overview.commentary.total)}
              colorClass="bg-[#7C3AED]"
            />
            <BarRow
              label="Fallback Template"
              value={overview.commentary.fallback}
              max={Math.max(1, overview.commentary.total)}
              colorClass="bg-[#94A3B8]"
            />
          </div>
          {system.gemini.lastError && (
            <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]">
              Latest Gemini error: {system.gemini.lastError}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#059669]" strokeWidth={2.25} />
            <h3 className="text-sm font-extrabold text-[#111827]">Players by Role</h3>
          </div>
          <div className="space-y-3.5">
            {analytics.playersByRole.map((r) => (
              <BarRow
                key={r.role}
                label={r.role}
                value={r.count}
                max={maxRole}
                colorClass="bg-[#059669]"
              />
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
          <h3 className="text-sm font-extrabold text-[#111827]">Scoring Event Breakdown</h3>
          <div className="space-y-3.5">
            <BarRow
              label="Fours (4s)"
              value={overview.balls.fours}
              max={maxScoring}
              colorClass="bg-[#2563EB]"
            />
            <BarRow
              label="Sixes (6s)"
              value={overview.balls.sixes}
              max={maxScoring}
              colorClass="bg-[#059669]"
            />
            <BarRow
              label="Wickets"
              value={overview.balls.wickets}
              max={maxScoring}
              colorClass="bg-[#DC2626]"
            />
            <BarRow
              label="Extras Deliveries"
              value={overview.balls.extras}
              max={maxScoring}
              colorClass="bg-[#D97706]"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#111827]">BullMQ Background Queues</h3>
              <p className="text-xs text-[#64748B]">
                Redis-backed priority queues for Gemini commentary, ElevenLabs audio, and post-match summaries.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  system.bullmq?.enabled && system.bullmq.queues
                    ? "bg-[#DCFCE7] text-[#15803D]"
                    : "bg-[#F1F5F9] text-[#475569]"
                }`}
              >
                {system.bullmq?.enabled && system.bullmq.queues ? "Redis Active" : "In-Memory Fallback"}
              </span>
              <button
                type="button"
                onClick={() => setQueueModalOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-[11px] font-bold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
              >
                <Activity className="h-3.5 w-3.5 text-[#2563EB]" strokeWidth={2.25} />
                Inspect Details
              </button>
            </div>
          </div>

          {system.bullmq?.queues ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {(
                [
                  { label: "krikbuzz-commentary", desc: "Gemini AI", data: system.bullmq.queues.commentary },
                  { label: "krikbuzz-audio", desc: "ElevenLabs HD", data: system.bullmq.queues.audio },
                  { label: "krikbuzz-match-summary", desc: "Post-Match Wrap-Up", data: system.bullmq.queues.matchSummary },
                ] as const
              ).map((q) => (
                <div key={q.label} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                  <div>
                    <p className="text-xs font-extrabold text-[#111827]">{q.label}</p>
                    <p className="text-[11px] font-medium text-[#64748B]">{q.desc}</p>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 text-center tabular-nums">
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Wait</p>
                      <p className="text-sm font-extrabold text-[#D97706]">{q.data.waiting}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Act</p>
                      <p className="text-sm font-extrabold text-[#2563EB]">{q.data.active}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Done</p>
                      <p className="text-sm font-extrabold text-[#059669]">{q.data.completed}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Fail</p>
                      <p className="text-sm font-extrabold text-[#DC2626]">{q.data.failed}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Dly</p>
                      <p className="text-sm font-extrabold text-[#7C3AED]">{q.data.delayed}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
              {system.bullmq?.error
                ? `BullMQ metrics unavailable: ${system.bullmq.error}`
                : "Redis URL not configured — background jobs are using the in-memory fallback queue."}
            </p>
          )}

          {system.elevenlabs && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-[#E2E8F0] pt-3 text-xs font-semibold text-[#475569] tabular-nums">
              <span>
                ElevenLabs:{" "}
                <strong className={system.elevenlabs.configured ? "text-[#059669]" : "text-[#64748B]"}>
                  {system.elevenlabs.configured ? "Enabled" : "Disabled"}
                </strong>
              </span>
              <span>Model: <strong className="text-[#111827]">{system.elevenlabs.modelId}</strong></span>
              <span>Clips Cached: <strong className="text-[#111827]">{system.elevenlabs.cachedClips}</strong></span>
              <span>TTS Latency: <strong className="text-[#111827]">{system.elevenlabs.lastLatencyMs !== null ? `${system.elevenlabs.lastLatencyMs}ms` : "—"}</strong></span>
              <span>Cache Hits: <strong className="text-[#111827]">{system.elevenlabs.cacheHits}</strong></span>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4 lg:col-span-2">
          <h3 className="text-sm font-extrabold text-[#111827]">Top Teams by Squad Size</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {analytics.topTeamsBySquad.map((t) => (
              <div key={t.id} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <BarRow
                  label={`${t.name} (${t.shortName})`}
                  value={t.players}
                  max={maxSquad}
                  colorClass="bg-[#111827]"
                  suffix=" players"
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      <RedisBullMQModal open={queueModalOpen} onClose={() => setQueueModalOpen(false)} />
    </div>
  );
}
