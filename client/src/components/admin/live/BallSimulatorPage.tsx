import { useCallback, useEffect, useState } from "react";
import { Play, RefreshCw, RotateCcw, Square, Wifi, WifiOff } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import ScorecardPanel from "./ScorecardPanel.tsx";
import type { LiveBall, LiveInnings, MatchScorecard } from "./types.ts";
import { useMatchWebSocket } from "./useMatchWebSocket.ts";

interface SimulatorStatus {
  running: boolean;
  alias: string;
  matchId: string | null;
  title: string;
  intervalMs: number;
  startedAt: string | null;
  lastResetAt: string | null;
  deliveriesGenerated: number;
  lastError: string | null;
}

const INTERVAL_PRESETS = [
  { label: "0.5s (Fast)", value: 500 },
  { label: "1.0s", value: 1000 },
  { label: "2.0s (Default)", value: 2000 },
  { label: "3.0s", value: 3000 },
];

export default function BallSimulatorPage() {
  const [simStatus, setSimStatus] = useState<SimulatorStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [intervalMs, setIntervalMs] = useState(2000);

  const [inningsList, setInningsList] = useState<LiveInnings[]>([]);
  const [recentBalls, setRecentBalls] = useState<LiveBall[]>([]);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const { showError, showSuccess } = useMessage();

  const fetchStatus = useCallback(async () => {
    try {
      const { data } = await api.get<SimulatorStatus>("/simulator/status");
      setSimStatus(data);
      setIntervalMs(data.intervalMs);
      return data;
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load simulator status."));
      return null;
    } finally {
      setLoading(false);
    }
  }, [showError]);

  const refreshMatchData = useCallback(async (matchId: string) => {
    try {
      const [innRes, ballsRes, scRes] = await Promise.all([
        api.get<{ innings: LiveInnings[] }>(`/matches/${matchId}/innings`),
        api.get<{ balls: LiveBall[] }>(`/matches/${matchId}/balls?limit=24&order=desc`),
        api.get<MatchScorecard>(`/matches/${matchId}/scorecard`),
      ]);
      setInningsList(innRes.data.innings);
      setRecentBalls(ballsRes.data.balls);
      setScorecard(scRes.data);
    } catch {
      // Non-blocking refresh
    }
  }, []);

  useEffect(() => {
    void fetchStatus().then((s) => {
      if (s?.matchId) void refreshMatchData(s.matchId);
    });
  }, [fetchStatus, refreshMatchData]);

  const handleWsBall = useCallback(
    (ball: LiveBall, updatedInnings?: LiveInnings) => {
      setRecentBalls((prev) => {
        if (prev.some((b) => b.sequence === ball.sequence)) return prev;
        // Detect fresh restart when sequence drops back to 1
        if (ball.sequence === 1) return [ball];
        return [ball, ...prev].sort((a, b) => b.sequence - a.sequence).slice(0, 24);
      });
      if (updatedInnings) {
        setInningsList((prev) => {
          const idx = prev.findIndex((i) => i.id === updatedInnings.id);
          if (idx === -1) return [...prev, updatedInnings];
          const next = [...prev];
          next[idx] = updatedInnings;
          return next;
        });
      }
      if (simStatus?.matchId) {
        void api
          .get<MatchScorecard>(`/matches/${simStatus.matchId}/scorecard`)
          .then(({ data }) => setScorecard(data))
          .catch(() => {});
      }
    },
    [simStatus?.matchId],
  );

  const handleWsInningsUpdate = useCallback((innings: LiveInnings) => {
    setInningsList((prev) => {
      const idx = prev.findIndex((i) => i.id === innings.id);
      if (idx === -1) return [...prev, innings];
      const next = [...prev];
      next[idx] = innings;
      return next;
    });
  }, []);

  const { status: wsStatus } = useMatchWebSocket({
    matchId: simStatus?.matchId ?? null,
    onBall: handleWsBall,
    onInningsUpdate: handleWsInningsUpdate,
    onSnapshot: (innings) => {
      if (innings.length > 0) setInningsList(innings);
    },
  });

  const handleStart = async () => {
    setBusy(true);
    try {
      const { data } = await api.post<SimulatorStatus>("/simulator/start", { intervalMs });
      setSimStatus(data);
      if (data.matchId) void refreshMatchData(data.matchId);
      showSuccess("Demo match simulator started.");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to start simulator."));
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    setBusy(true);
    try {
      const { data } = await api.post<SimulatorStatus>("/simulator/stop");
      setSimStatus(data);
      showSuccess("Demo match simulator stopped.");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to stop simulator."));
    } finally {
      setBusy(false);
    }
  };

  const handleRestart = async () => {
    setBusy(true);
    try {
      const { data } = await api.post<SimulatorStatus>("/simulator/restart", { intervalMs });
      setSimStatus(data);
      setRecentBalls([]);
      setInningsList([]);
      setScorecard(null);
      if (data.matchId) void refreshMatchData(data.matchId);
      showSuccess("Demo match reset and simulator restarted.");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to restart simulator."));
    } finally {
      setBusy(false);
    }
  };

  const activeInnings =
    inningsList.find((i) => i.status === "in_progress") ??
    inningsList[inningsList.length - 1] ??
    null;

  const activeScorecardInnings =
    scorecard && activeInnings
      ? scorecard.innings.find((i) => i.inningsNumber === activeInnings.inningsNumber) ?? null
      : null;

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl rounded-xl border border-[#E2E8F0] bg-white py-20 flex justify-center">
        <Loader size="md" text="Loading simulator status..." />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Automated Feed
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Demo Match Simulator
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Continuously generates realistic deliveries via the scoring engine and broadcasts on{" "}
            <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-xs font-bold text-[#111827]">
              /ws?matchId=demo
            </code>
            .
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold ${
              simStatus?.running
                ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                : "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                simStatus?.running ? "bg-[#10B981] animate-pulse" : "bg-[#64748B]"
              }`}
            />
            {simStatus?.running ? "Running" : "Stopped"}
          </span>

          <span
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold ${
              wsStatus === "connected"
                ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                : "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]"
            }`}
          >
            {wsStatus === "connected" ? (
              <Wifi className="h-3.5 w-3.5" strokeWidth={2.25} />
            ) : (
              <WifiOff className="h-3.5 w-3.5" strokeWidth={2.25} />
            )}
            {wsStatus === "connected" ? "WS Live" : "Idle"}
          </span>
        </div>
      </header>

      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <label
              htmlFor="sim-interval"
              className="block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Delivery Interval
            </label>
            <select
              id="sim-interval"
              value={intervalMs}
              onChange={(e) => setIntervalMs(Number(e.target.value))}
              className="h-10 w-48 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {INTERVAL_PRESETS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy || Boolean(simStatus?.running)}
              onClick={() => void handleStart()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#10B981] px-4 text-sm font-bold text-white hover:bg-[#059669] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              <Play className="h-4 w-4" strokeWidth={2.5} />
              Start
            </button>

            <button
              type="button"
              disabled={busy || !simStatus?.running}
              onClick={() => void handleStop()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-bold text-white hover:bg-[#B91C1C] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              <Square className="h-4 w-4" strokeWidth={2.5} />
              Stop
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRestart()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 text-sm font-bold text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-45 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={2.25} />
              Reset &amp; Restart
            </button>

            <button
              type="button"
              onClick={() =>
                void fetchStatus().then((s) => {
                  if (s?.matchId) void refreshMatchData(s.matchId);
                })
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm font-semibold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>

        {simStatus?.lastError && (
          <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-semibold text-[#991B1B]">
            Last error: {simStatus.lastError}
          </div>
        )}

        {activeInnings && (
          <div className="mt-5 flex flex-wrap items-baseline gap-4 rounded-xl bg-[#111827] px-5 py-4 text-white">
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
              Innings {activeInnings.inningsNumber}
            </span>
            <span className="text-3xl font-extrabold tabular-nums">
              {activeInnings.totalRuns}/{activeInnings.wickets}
            </span>
            <span className="text-sm font-bold text-[#94A3B8] tabular-nums">
              ({activeInnings.overs}
              {activeInnings.maxOvers ? `/${activeInnings.maxOvers}` : ""} ov)
            </span>
            <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-xs font-bold tabular-nums">
              CRR {activeInnings.runRate.toFixed(2)}
            </span>
            {activeInnings.target !== null && (
              <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2 py-0.5 text-xs font-bold text-[#FCD34D] tabular-nums">
                Target {activeInnings.target}
              </span>
            )}
          </div>
        )}
      </section>

      <ScorecardPanel
        recentBalls={recentBalls}
        scorecardInnings={activeScorecardInnings}
      />
    </div>
  );
}
