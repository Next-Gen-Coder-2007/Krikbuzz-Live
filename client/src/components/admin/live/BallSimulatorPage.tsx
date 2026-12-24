import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Play, RefreshCw, RotateCcw, Square } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import TeamLogo from "../teams/TeamLogo.tsx";
import type { Match } from "../matches/types.ts";
import CommentaryPanel from "./CommentaryPanel.tsx";
import ScorecardPanel from "./ScorecardPanel.tsx";
import WinnerBanner from "./WinnerBanner.tsx";
import {
  applyBallToScorecard,
  applyInningsUpdateToScorecard,
} from "./scorecardUpdater.ts";
import {
  resolveId,
  type CommentaryItem,
  type LiveBall,
  type LiveInnings,
  type MatchResult,
  type MatchScorecard,
} from "./types.ts";
import {
  getScorecardMaxSequence,
  mergeBallsBySequence,
  recoverMatchViaRest,
} from "./matchRecovery.ts";
import { useMatchWebSocket } from "./useMatchWebSocket.ts";

interface SimulatorStatus {
  running: boolean;
  alias: string;
  isCustomMatch?: boolean;
  matchId: string | null;
  title: string;
  intervalMs: number;
  startedAt: string | null;
  lastResetAt: string | null;
  deliveriesGenerated: number;
  lastError: string | null;
}

const INTERVAL_PRESETS = [
  { label: "2.0s (Min / Default)", value: 2000 },
  { label: "3.0s", value: 3000 },
  { label: "4.0s", value: 4000 },
  { label: "5.0s", value: 5000 },
];

export default function BallSimulatorPage() {
  const [simStatus, setSimStatus] = useState<SimulatorStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [intervalMs, setIntervalMs] = useState(2000);
  const [availableMatches, setAvailableMatches] = useState<Match[]>([]);
  const [selectedTargetMatchId, setSelectedTargetMatchId] = useState<string>("demo");

  const [inningsList, setInningsList] = useState<LiveInnings[]>([]);
  const [selectedInningsNumber, setSelectedInningsNumber] = useState<number | null>(null);
  const [recentBalls, setRecentBalls] = useState<LiveBall[]>([]);
  const [totalBallsInInnings, setTotalBallsInInnings] = useState(0);
  const [loadingAllBalls, setLoadingAllBalls] = useState(false);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [commentaryItems, setCommentaryItems] = useState<CommentaryItem[]>([]);
  const [commentaryPage, setCommentaryPage] = useState(1);
  const [commentaryTotalPages, setCommentaryTotalPages] = useState(1);
  const [loadingCommentary, setLoadingCommentary] = useState(false);
  const [loadingMoreCommentary, setLoadingMoreCommentary] = useState(false);

  const activeMatchIdRef = useRef<string | null>(null);
  const lastKnownSeqRef = useRef<number>(0);
  const playerNamesRef = useRef<Map<string, string>>(new Map());
  const { showError, showSuccess } = useMessage();

  activeMatchIdRef.current = simStatus?.matchId ?? null;

  if (scorecard) {
    for (const inn of scorecard.innings) {
      for (const b of inn.batting) playerNamesRef.current.set(b.playerId, b.name);
      for (const bw of inn.bowling) playerNamesRef.current.set(bw.playerId, bw.name);
    }
  }

  const fetchAvailableMatches = useCallback(async () => {
    try {
      const { data } = await api.get<{ matches: Match[] }>("/matches?limit=50");
      setAvailableMatches(data.matches.filter((m) => m.status !== "completed"));
    } catch {
      // Ignore silently; demo match remains selectable
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const { data } = await api.get<SimulatorStatus>("/simulator/status");
      setSimStatus(data);
      setIntervalMs(Math.max(2000, data.intervalMs));
      if (data.isCustomMatch && data.matchId) {
        setSelectedTargetMatchId(data.matchId);
      }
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
      const [ballsRes, scRes] = await Promise.all([
        api.get<{ balls: LiveBall[]; pagination?: { total: number } }>(
          `/matches/${matchId}/balls?limit=100&order=desc`,
        ),
        api.get<MatchScorecard>(`/matches/${matchId}/scorecard`),
      ]);
      if (activeMatchIdRef.current !== matchId) return null;
      setInningsList(scRes.data.innings);
      setRecentBalls(ballsRes.data.balls);
      setTotalBallsInInnings(ballsRes.data.pagination?.total ?? ballsRes.data.balls.length);
      setScorecard(scRes.data);
      const maxSeq = Math.max(
        getScorecardMaxSequence(scRes.data),
        ballsRes.data.balls.reduce((m, b) => Math.max(m, b.sequence), 0),
      );
      lastKnownSeqRef.current = Math.max(lastKnownSeqRef.current, maxSeq);
      const current =
        scRes.data.innings.find((i) => i.status === "in_progress") ??
        scRes.data.innings[scRes.data.innings.length - 1] ??
        null;
      setSelectedInningsNumber(current?.inningsNumber ?? null);
      return ballsRes.data.balls.map((b) => b.sequence);
    } catch {
      return null;
    }
  }, []);

  const fetchCommentary = useCallback(async (matchId: string, page = 1, append = false) => {
    if (append) setLoadingMoreCommentary(true);
    else setLoadingCommentary(true);
    try {
      const { data } = await api.get<{
        commentary: CommentaryItem[];
        pagination: { page: number; totalPages: number };
      }>(`/matches/${matchId}/commentary?page=${page}&limit=20`);
      if (activeMatchIdRef.current !== matchId) return;
      setCommentaryPage(data.pagination.page);
      setCommentaryTotalPages(data.pagination.totalPages);
      setCommentaryItems((prev) => {
        if (!append) return data.commentary;
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...data.commentary.filter((c) => !seen.has(c.id))].sort(
          (a, b) => b.eventSequence - a.eventSequence,
        );
      });
    } catch {
      // Ignore commentary load error
    } finally {
      if (activeMatchIdRef.current === matchId) {
        setLoadingCommentary(false);
        setLoadingMoreCommentary(false);
      }
    }
  }, []);

  const handleLoadAllBalls = useCallback(async () => {
    const matchId = activeMatchIdRef.current;
    if (!matchId) return;
    setLoadingAllBalls(true);
    try {
      const collected: LiveBall[] = [];
      let page = 1;
      let totalPages = 1;
      const inningsParam = selectedInningsNumber ? `&inningsNumber=${selectedInningsNumber}` : "";
      do {
        const { data } = await api.get<{
          balls: LiveBall[];
          pagination: { total: number; totalPages: number };
        }>(`/matches/${matchId}/balls?limit=100&page=${page}&order=desc${inningsParam}`);
        if (activeMatchIdRef.current !== matchId) return;
        collected.push(...data.balls);
        totalPages = data.pagination.totalPages;
        setTotalBallsInInnings(data.pagination.total);
        page += 1;
      } while (page <= totalPages && page <= 20);

      setRecentBalls((prev) => {
        const dedup = new Map(prev.map((b) => [b.sequence, b]));
        for (const b of collected) dedup.set(b.sequence, b);
        return Array.from(dedup.values()).sort((a, b) => b.sequence - a.sequence);
      });
    } finally {
      if (activeMatchIdRef.current === matchId) setLoadingAllBalls(false);
    }
  }, [selectedInningsNumber]);

  useEffect(() => {
    const matchId = simStatus?.matchId;
    if (!matchId || !selectedInningsNumber) return;
    let active = true;
    api
      .get<{ balls: LiveBall[]; pagination?: { total: number } }>(
        `/matches/${matchId}/balls?inningsNumber=${selectedInningsNumber}&limit=100&order=desc`,
      )
      .then(({ data }) => {
        if (!active || activeMatchIdRef.current !== matchId) return;
        setTotalBallsInInnings(data.pagination?.total ?? data.balls.length);
        setRecentBalls((prev) => {
          const dedup = new Map(prev.map((b) => [b.sequence, b]));
          for (const b of data.balls) dedup.set(b.sequence, b);
          return Array.from(dedup.values()).sort((a, b) => b.sequence - a.sequence);
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [simStatus?.matchId, selectedInningsNumber]);

  const handleWsBall = useCallback((ball: LiveBall, updatedInnings?: LiveInnings, isReplay = false) => {
    if (ball.sequence > lastKnownSeqRef.current) {
      lastKnownSeqRef.current = ball.sequence;
    }
    const rememberPlayer = (p: unknown) => {
      if (p && typeof p === "object") {
        const obj = p as { _id?: string; id?: string; displayName?: string; fullName?: string };
        const id = obj._id ?? obj.id;
        const name = obj.displayName || obj.fullName;
        if (id && name) playerNamesRef.current.set(id, name);
      }
    };
    rememberPlayer(ball.striker);
    rememberPlayer(ball.nonStriker);
    rememberPlayer(ball.bowler);
    rememberPlayer(ball.wicket?.playerOut);
    rememberPlayer(ball.wicket?.fielder);

    let wasNew = false;
    setRecentBalls((prev) => {
      if (ball.sequence === 1 && !isReplay) {
        wasNew = true;
        return [ball];
      }
      if (prev.some((b) => b.sequence === ball.sequence)) return prev;
      wasNew = true;
      return [ball, ...prev].sort((a, b) => b.sequence - a.sequence);
    });
    if (wasNew) {
      setTotalBallsInInnings((prev) => prev + 1);
    }
    if (updatedInnings) {
      setInningsList((prev) => {
        const idx = prev.findIndex((i) => i.id === updatedInnings.id);
        if (idx === -1) return [...prev, updatedInnings];
        const next = [...prev];
        next[idx] = updatedInnings;
        return next;
      });
      if (updatedInnings.status === "in_progress") {
        setSelectedInningsNumber(updatedInnings.inningsNumber);
      }
    }
    setScorecard((prev) => {
      if (!prev) return prev;
      const maxScorecardSeq = prev.innings.reduce(
        (max, inn) => Math.max(max, inn.lastBallSequence ?? 0),
        0,
      );
      if (isReplay && ball.sequence <= maxScorecardSeq) return prev;
      const lookup = (id: string) => playerNamesRef.current.get(id) ?? "Unknown";
      if (ball.sequence === 1 && !isReplay && updatedInnings) {
        return applyBallToScorecard({ ...prev, innings: [] }, ball, updatedInnings, lookup);
      }
      return applyBallToScorecard(prev, ball, updatedInnings, lookup);
    });
  }, []);

  const handleWsInningsUpdate = useCallback((innings: LiveInnings) => {
    setInningsList((prev) => {
      const idx = prev.findIndex((i) => i.id === innings.id);
      if (idx === -1) return [...prev, innings];
      const next = [...prev];
      next[idx] = innings;
      return next;
    });
    setScorecard((prev) => applyInningsUpdateToScorecard(prev, innings));
    if (innings.status === "in_progress") {
      setSelectedInningsNumber(innings.inningsNumber);
    }
  }, []);

  const handleWsCommentary = useCallback((item: CommentaryItem) => {
    setCommentaryItems((prev) => {
      if (
        prev.some(
          (c) => c.id === item.id || (c.eventSequence === item.eventSequence && c.type === item.type),
        )
      ) {
        return prev;
      }
      return [item, ...prev].sort((a, b) => b.eventSequence - a.eventSequence).slice(0, 100);
    });
  }, []);

  const handleWsReset = useCallback(() => {
    setInningsList([]);
    setSelectedInningsNumber(null);
    setRecentBalls([]);
    setCommentaryItems([]);
    setCommentaryPage(1);
    setCommentaryTotalPages(1);
    setScorecard((prev) => (prev ? { ...prev, innings: [] } : null));
    playerNamesRef.current.clear();
    if (activeMatchIdRef.current) {
      void refreshMatchData(activeMatchIdRef.current);
    }
  }, [refreshMatchData]);

  const handleWsMatchCompleted = useCallback((result: MatchResult) => {
    setSimStatus((prev) => (prev ? { ...prev, running: false } : prev));
    setScorecard((prev) =>
      prev ? { ...prev, match: { ...prev.match, status: "completed", result } } : prev,
    );
    void fetchAvailableMatches();
    showSuccess(result.summary || "Match completed!");
  }, [fetchAvailableMatches, showSuccess]);

  const shouldConnectWs =
    scorecard?.match.status === "completed" && !simStatus?.running
      ? null
      : simStatus?.matchId ?? null;

  const { markSequencesSeen, resetSeenSequences, setLastSequence } = useMatchWebSocket({
    matchId: shouldConnectWs,
    onBall: handleWsBall,
    onInningsUpdate: handleWsInningsUpdate,
    onCommentary: handleWsCommentary,
    onMatchCompleted: handleWsMatchCompleted,
    onSnapshot: (innings) => {
      if (innings.length > 0) setInningsList(innings);
    },
    onReset: handleWsReset,
    onResyncRequired: () => {
      const matchId = activeMatchIdRef.current;
      if (!matchId) return Promise.resolve();
      const recoveryPromise = recoverMatchViaRest(matchId, lastKnownSeqRef.current).then(
        (res) => {
          if (activeMatchIdRef.current !== matchId) return;
          setInningsList(res.scorecard.innings);
          setScorecard(res.scorecard);
          if (res.missedBalls.length > 0) {
            setRecentBalls((prev) => {
              const merged = mergeBallsBySequence(prev, res.missedBalls);
              setTotalBallsInInnings((t) => Math.max(t, merged.length));
              return merged;
            });
          }
          lastKnownSeqRef.current = res.maxSequence;
          if (res.recoveredSeqs.length > 0) markSequencesSeen(res.recoveredSeqs);
          if (res.maxSequence > 0) setLastSequence(res.maxSequence);
          void fetchCommentary(matchId, 1, false);
        },
      );
      return recoveryPromise;
    },
  });

  useEffect(() => {
    void fetchAvailableMatches();
    void fetchStatus().then((s) => {
      if (s?.matchId) {
        activeMatchIdRef.current = s.matchId;
        void refreshMatchData(s.matchId).then((seqs) => {
          if (seqs && seqs.length > 0) markSequencesSeen(seqs);
        });
        void fetchCommentary(s.matchId, 1, false);
      }
    });
  }, [fetchAvailableMatches, fetchStatus, refreshMatchData, fetchCommentary, markSequencesSeen]);

  const handleStart = async () => {
    setBusy(true);
    try {
      const payload =
        selectedTargetMatchId && selectedTargetMatchId !== "demo"
          ? { intervalMs, matchId: selectedTargetMatchId }
          : { intervalMs };
      const { data } = await api.post<SimulatorStatus>("/simulator/start", payload);
      setSimStatus(data);
      if (data.matchId) {
        activeMatchIdRef.current = data.matchId;
        void refreshMatchData(data.matchId);
        void fetchCommentary(data.matchId, 1, false);
      }
      showSuccess(
        selectedTargetMatchId !== "demo"
          ? "Simulation started on the selected match."
          : "Demo match simulator started.",
      );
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

  const handleNewDemoMatch = async () => {
    setBusy(true);
    try {
      resetSeenSequences();
      playerNamesRef.current.clear();
      setInningsList([]);
      setSelectedInningsNumber(null);
      setRecentBalls([]);
      setCommentaryItems([]);
      setCommentaryPage(1);
      setCommentaryTotalPages(1);

      const { data } = await api.post<SimulatorStatus>("/simulator/restart", { intervalMs });
      setSimStatus(data);
      if (data.matchId) {
        activeMatchIdRef.current = data.matchId;
        setSelectedTargetMatchId(data.matchId);
        await Promise.all([
          fetchAvailableMatches(),
          refreshMatchData(data.matchId),
          fetchCommentary(data.matchId, 1, false),
        ]);
      }
      showSuccess("Created a new demo match! Your previous match is saved and still selectable.");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to start a new demo match."));
    } finally {
      setBusy(false);
    }
  };

  const activeInnings = useMemo(() => {
    if (selectedInningsNumber !== null) {
      const exact = inningsList.find((i) => i.inningsNumber === selectedInningsNumber);
      if (exact) return exact;
    }
    return (
      inningsList.find((i) => i.status === "in_progress") ??
      inningsList[inningsList.length - 1] ??
      null
    );
  }, [inningsList, selectedInningsNumber]);

  const activeScorecardInnings =
    scorecard && activeInnings
      ? scorecard.innings.find((i) => i.inningsNumber === activeInnings.inningsNumber) ?? null
      : null;

  const filteredRecentBalls = useMemo(() => {
    if (!activeInnings) return recentBalls;
    return recentBalls.filter((b) => b.inningsNumber === activeInnings.inningsNumber);
  }, [recentBalls, activeInnings]);

  const getPlayerLabel = (id: string | null) => {
    if (!id) return "—";
    return playerNamesRef.current.get(id) ?? "—";
  };

  const battingTeamId = activeInnings ? resolveId(activeInnings.battingTeam) : null;
  const battingTeam = battingTeamId
    ? scorecard?.match.teams.find((t) => t._id === battingTeamId) ?? null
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
            Automated Live T20 Feed
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Demo Match Simulator
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Full 2-innings T20 simulation with phase-aware scoring, bowler quotas, and Gemini AI commentary on{" "}
            <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-xs font-bold text-[#111827]">
              /ws?matchId=demo
            </code>
            .
          </p>
        </div>

        <span
          className={`inline-flex h-9 w-fit items-center gap-1.5 rounded-full border px-3 text-xs font-bold ${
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
      </header>

      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="sim-target-match"
                className="block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Target Match
              </label>
              <select
                id="sim-target-match"
                value={selectedTargetMatchId}
                disabled={Boolean(simStatus?.running)}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedTargetMatchId(next);
                  if (next !== "demo") {
                    activeMatchIdRef.current = next;
                    void refreshMatchData(next);
                    void fetchCommentary(next, 1, false);
                  }
                }}
                className="h-10 w-64 max-w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#3B82F6] focus:outline-none disabled:opacity-60 cursor-pointer"
              >
                <option value="demo">Demo Match (Auto-generated)</option>
                {availableMatches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.status.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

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
                className="h-10 w-52 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
              >
                {INTERVAL_PRESETS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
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
              onClick={() => void handleNewDemoMatch()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-4 text-sm font-bold text-white hover:bg-[#1F2937] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={2.25} />
              New Demo Match
            </button>

            <button
              type="button"
              aria-label="Refresh simulator"
              onClick={() =>
                void fetchStatus().then((s) => {
                  if (s?.matchId) {
                    void refreshMatchData(s.matchId);
                    void fetchCommentary(s.matchId, 1, false);
                  }
                })
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm font-semibold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>

        {simStatus?.lastError && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-semibold text-[#991B1B]">
            Last error: {simStatus.lastError}
          </div>
        )}

        {scorecard && (
          <div className="overflow-hidden rounded-xl bg-[#111827] text-white">
            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                  <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 font-bold text-white">
                    {scorecard.match.format}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {scorecard.match.venue}
                  </span>
                </div>
                <h3 className="mt-2 text-lg sm:text-xl font-extrabold">{scorecard.match.title}</h3>
              </div>

              {activeInnings && (
                <div className="flex items-center gap-3.5 rounded-xl border border-white/10 bg-[#181F2E] px-4 py-3">
                  {battingTeam && (
                    <TeamLogo
                      name={battingTeam.name}
                      shortName={battingTeam.shortName}
                      accentColor={battingTeam.primaryColor || "#2563EB"}
                      logoUrl={battingTeam.logo}
                      size="md"
                    />
                  )}
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
                      {battingTeam?.shortName ?? "INN"} · Innings {activeInnings.inningsNumber}
                    </p>
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-extrabold tabular-nums">
                        {activeInnings.totalRuns}/{activeInnings.wickets}
                      </span>
                      <span className="text-xs font-bold text-[#94A3B8] tabular-nums">
                        ({activeInnings.overs}
                        {activeInnings.maxOvers ? `/${activeInnings.maxOvers}` : ""} ov)
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-bold tabular-nums text-[#93C5FD]">
                      CRR {activeInnings.runRate.toFixed(2)}
                      {activeInnings.target !== null && (
                        <span className="ml-2 text-[#FCD34D]">
                          Target {activeInnings.target} · RRR{" "}
                          {activeInnings.requiredRunRate?.toFixed(2) ?? "—"}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {activeInnings && (
              <div className="grid grid-cols-1 divide-y divide-white/10 border-t border-white/10 bg-[#181F2E] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="px-5 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                    Striker
                  </p>
                  <p className="truncate text-xs font-extrabold text-white">
                    {getPlayerLabel(activeInnings.currentStriker)} *
                  </p>
                </div>
                <div className="px-5 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                    Non-Striker
                  </p>
                  <p className="truncate text-xs font-bold text-[#E2E8F0]">
                    {getPlayerLabel(activeInnings.currentNonStriker)}
                  </p>
                </div>
                <div className="px-5 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                    Bowler
                  </p>
                  <p className="truncate text-xs font-extrabold text-white">
                    {getPlayerLabel(activeInnings.currentBowler)}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {scorecard?.match.status === "completed" && scorecard.match.result && (
        <WinnerBanner
          result={scorecard.match.result}
          inningsList={inningsList}
          teams={scorecard.match.teams.map((t) => ({
            id: t._id,
            name: t.name,
            shortName: t.shortName,
          }))}
        />
      )}

      {inningsList.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          {inningsList.map((inn) => {
            const active = activeInnings?.inningsNumber === inn.inningsNumber;
            const team = scorecard?.match.teams.find((t) => t._id === resolveId(inn.battingTeam));
            return (
              <button
                key={inn.id}
                type="button"
                onClick={() => setSelectedInningsNumber(inn.inningsNumber)}
                className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                  active
                    ? "border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]"
                    : "border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]"
                }`}
              >
                <span>
                  Innings {inn.inningsNumber} ({team?.shortName ?? "—"})
                </span>
                <span className="font-extrabold">
                  {inn.totalRuns}/{inn.wickets} ({inn.overs})
                </span>
              </button>
            );
          })}
        </div>
      )}

      <ScorecardPanel
        recentBalls={filteredRecentBalls}
        scorecardInnings={activeScorecardInnings}
        totalBallsAvailable={totalBallsInInnings}
        loadingAllBalls={loadingAllBalls}
        onLoadAllBalls={() => void handleLoadAllBalls()}
      />

      <CommentaryPanel
        items={commentaryItems}
        loading={loadingCommentary}
        hasMore={commentaryPage < commentaryTotalPages}
        loadingMore={loadingMoreCommentary}
        onLoadMore={() => {
          if (simStatus?.matchId) {
            void fetchCommentary(simStatus.matchId, commentaryPage + 1, true);
          }
        }}
      />
    </div>
  );
}
