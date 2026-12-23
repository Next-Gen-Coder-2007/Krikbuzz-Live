import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Flag, Play, Radio, RefreshCw, Repeat2, Wifi, WifiOff } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import Modal from "../../Modal.tsx";
import MatchStatusBadge, { MatchFormatBadge } from "../matches/MatchStatusBadge.tsx";
import type { Match, MatchPlayerRef } from "../matches/types.ts";
import TeamLogo from "../teams/TeamLogo.tsx";
import BallEntryPanel, { type BallSubmitPayload } from "./BallEntryPanel.tsx";
import ChangePlayerModal from "./ChangePlayerModal.tsx";
import ScorecardPanel from "./ScorecardPanel.tsx";
import StartInningsModal from "./StartInningsModal.tsx";
import {
  resolveId,
  type LiveBall,
  type LiveInnings,
  type MatchResult,
  type MatchScorecard,
} from "./types.ts";
import {
  applyBallToScorecard,
  applyInningsUpdateToScorecard,
} from "./scorecardUpdater.ts";
import {
  mergeBallsBySequence,
  recoverMatchViaRest,
} from "./matchRecovery.ts";
import { useMatchWebSocket } from "./useMatchWebSocket.ts";

export default function LiveControlPage() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  const [inningsList, setInningsList] = useState<LiveInnings[]>([]);
  const [recentBalls, setRecentBalls] = useState<LiveBall[]>([]);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [loadingState, setLoadingState] = useState(false);

  const [battingSquad, setBattingSquad] = useState<MatchPlayerRef[]>([]);
  const [bowlingSquad, setBowlingSquad] = useState<MatchPlayerRef[]>([]);

  const [submittingBall, setSubmittingBall] = useState(false);
  const [startModalOpen, setStartModalOpen] = useState(false);
  const [changePlayerKind, setChangePlayerKind] = useState<"batter" | "bowler" | null>(null);
  const [changingPlayer, setChangingPlayer] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [endingInnings, setEndingInnings] = useState(false);
  const activeMatchIdRef = useRef<string | null>(null);
  const lastKnownSeqRef = useRef<number>(0);
  const playerLookupRef = useRef<(id: string) => string>(() => "Unknown");
  const { showError, showSuccess } = useMessage();

  activeMatchIdRef.current = selectedMatchId;

  const fetchMatches = useCallback(async () => {
    setLoadingMatches(true);
    try {
      const [liveRes, upcomingRes] = await Promise.all([
        api.get<{ matches: Match[] }>("/matches?status=live&limit=50"),
        api.get<{ matches: Match[] }>("/matches?status=upcoming&limit=50"),
      ]);
      const combined = [...liveRes.data.matches, ...upcomingRes.data.matches];
      setMatches(combined);
      setSelectedMatchId((prev) =>
        prev && combined.some((m) => m.id === prev) ? prev : combined[0]?.id ?? null,
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load matches."));
    } finally {
      setLoadingMatches(false);
    }
  }, [showError]);

  useEffect(() => {
    void fetchMatches();
  }, [fetchMatches]);

  const activeInnings = useMemo(() => {
    const inProg = inningsList.find((i) => i.status === "in_progress");
    return inProg ?? inningsList[inningsList.length - 1] ?? null;
  }, [inningsList]);

  const refreshMatchData = useCallback(async (matchId: string) => {
    setLoadingState(true);
    try {
      const [ballsRes, scRes] = await Promise.all([
        api.get<{ balls: LiveBall[] }>(`/matches/${matchId}/balls?limit=30&order=desc`),
        api.get<MatchScorecard>(`/matches/${matchId}/scorecard`),
      ]);
      // Guard against stale responses after switching matches
      if (activeMatchIdRef.current !== matchId) return null;

      setInningsList(scRes.data.innings);
      setRecentBalls(ballsRes.data.balls);
      setScorecard(scRes.data);
      return ballsRes.data.balls.map((b) => b.sequence);
    } catch (err) {
      if (activeMatchIdRef.current === matchId) {
        showError(getApiErrorMessage(err, "Failed to load match state."));
      }
      return null;
    } finally {
      if (activeMatchIdRef.current === matchId) {
        setLoadingState(false);
      }
    }
  }, [showError]);

  const handleWsBall = useCallback(
    (ball: LiveBall, updatedInnings?: LiveInnings, isReplay = false) => {
      if (ball.sequence > lastKnownSeqRef.current) {
        lastKnownSeqRef.current = ball.sequence;
      }
      let wasNew = false;
      setRecentBalls((prev) => {
        if (prev.some((b) => b.sequence === ball.sequence)) return prev;
        wasNew = true;
        return [ball, ...prev].sort((a, b) => b.sequence - a.sequence).slice(0, 30);
      });
      if (!wasNew && isReplay) return;
      if (updatedInnings) {
        setInningsList((prev) => {
          const idx = prev.findIndex((i) => i.id === updatedInnings.id);
          if (idx === -1) return [...prev, updatedInnings];
          const next = [...prev];
          next[idx] = updatedInnings;
          return next;
        });
      }
      setScorecard((prev) => {
        if (!prev) return prev;
        const maxScorecardSeq = prev.innings.reduce(
          (max, inn) => Math.max(max, inn.lastBallSequence ?? 0),
          0,
        );
        if (isReplay && ball.sequence <= maxScorecardSeq) return prev;
        return applyBallToScorecard(prev, ball, updatedInnings, (id) =>
          playerLookupRef.current(id),
        );
      });
    },
    [],
  );

  const handleWsInningsUpdate = useCallback((innings: LiveInnings) => {
    setInningsList((prev) => {
      const idx = prev.findIndex((i) => i.id === innings.id);
      if (idx === -1) return [...prev, innings];
      const next = [...prev];
      next[idx] = innings;
      return next;
    });
    setScorecard((prev) => applyInningsUpdateToScorecard(prev, innings));
  }, []);

  const handleWsMatchCompleted = useCallback((result: MatchResult) => {
    const matchId = activeMatchIdRef.current;
    if (!matchId) return;
    setMatches((prev) =>
      prev.map((m) => (m.id === matchId ? { ...m, status: "completed", result } : m)),
    );
    setScorecard((prev) =>
      prev ? { ...prev, match: { ...prev.match, status: "completed", result } } : prev,
    );
    showSuccess(result.summary || "Match completed!");
  }, [showSuccess]);

  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) ?? null,
    [matches, selectedMatchId],
  );

  const { status: wsStatus, markSequencesSeen, setLastSequence } = useMatchWebSocket({
    matchId: selectedMatch?.status === "live" ? selectedMatchId : null,
    onBall: handleWsBall,
    onInningsUpdate: handleWsInningsUpdate,
    onMatchCompleted: handleWsMatchCompleted,
    onSnapshot: (innings) => {
      if (innings.length > 0) setInningsList(innings);
    },
    onReset: () => {
      lastKnownSeqRef.current = 0;
      setInningsList([]);
      setRecentBalls([]);
      setScorecard((prev) => (prev ? { ...prev, innings: [] } : null));
    },
    onResyncRequired: () => {
      const matchId = activeMatchIdRef.current;
      if (!matchId) return;
      void recoverMatchViaRest(matchId, lastKnownSeqRef.current)
        .then((res) => {
          if (activeMatchIdRef.current !== matchId) return;
          setInningsList(res.scorecard.innings);
          setScorecard(res.scorecard);
          if (res.missedBalls.length > 0) {
            setRecentBalls((prev) => mergeBallsBySequence(prev, res.missedBalls).slice(0, 30));
          }
          lastKnownSeqRef.current = res.maxSequence;
          if (res.recoveredSeqs.length > 0) markSequencesSeen(res.recoveredSeqs);
          if (res.maxSequence > 0) setLastSequence(res.maxSequence);
        })
        .catch(() => {});
    },
  });

  useEffect(() => {
    lastKnownSeqRef.current = 0;
    setInningsList([]);
    setRecentBalls([]);
    setScorecard(null);
    if (!selectedMatchId) return;
    void refreshMatchData(selectedMatchId).then((seqs) => {
      if (seqs && seqs.length > 0) {
        lastKnownSeqRef.current = Math.max(...seqs, lastKnownSeqRef.current);
        markSequencesSeen(seqs);
      }
    });
  }, [selectedMatchId, refreshMatchData, markSequencesSeen]);

  // Load batting & bowling squads for active innings
  useEffect(() => {
    if (!selectedMatch || !activeInnings) {
      setBattingSquad([]);
      setBowlingSquad([]);
      return;
    }

    const batTeamId = resolveId(activeInnings.battingTeam);
    const bowlTeamId = resolveId(activeInnings.bowlingTeam);
    const xiBat = selectedMatch.playingXI.find((e) => e.team === batTeamId)?.players ?? [];
    const xiBowl = selectedMatch.playingXI.find((e) => e.team === bowlTeamId)?.players ?? [];

    let active = true;
    Promise.all([
      xiBat.length > 0
        ? Promise.resolve(xiBat)
        : api.get<{ players: MatchPlayerRef[] }>(`/players?team=${batTeamId}`).then((r) => r.data.players),
      xiBowl.length > 0
        ? Promise.resolve(xiBowl)
        : api.get<{ players: MatchPlayerRef[] }>(`/players?team=${bowlTeamId}`).then((r) => r.data.players),
    ])
      .then(([bat, bowl]) => {
        if (active) {
          setBattingSquad(bat);
          setBowlingSquad(bowl);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [selectedMatch, activeInnings?.id]);

  const playerName = useCallback(
    (id: string | null) => {
      if (!id) return "—";
      const found =
        battingSquad.find((p) => p.id === id) ?? bowlingSquad.find((p) => p.id === id);
      return found?.displayName ?? "—";
    },
    [battingSquad, bowlingSquad],
  );

  playerLookupRef.current = (id: string) => playerName(id);

  // Single authoritative delivery path: POST confirms commit & errors only;
  // the WebSocket broadcast updates recent balls, innings, and scorecard once.
  const handleBallSubmit = async (payload: BallSubmitPayload) => {
    if (!selectedMatchId || !activeInnings) return;
    setSubmittingBall(true);
    try {
      await api.post<{ ball: LiveBall; innings: LiveInnings }>(
        `/matches/${selectedMatchId}/innings/${activeInnings.inningsNumber}/balls`,
        payload,
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to record delivery."));
    } finally {
      setSubmittingBall(false);
    }
  };

  const handleChangePlayer = async (playerId: string) => {
    if (!selectedMatchId || !activeInnings || !changePlayerKind) return;
    setChangingPlayer(true);
    try {
      const endpoint =
        changePlayerKind === "batter"
          ? `/matches/${selectedMatchId}/innings/${activeInnings.inningsNumber}/batter`
          : `/matches/${selectedMatchId}/innings/${activeInnings.inningsNumber}/bowler`;
      const { data } = await api.patch<{ innings: LiveInnings }>(endpoint, { playerId });
      handleWsInningsUpdate(data.innings);
      setChangePlayerKind(null);
      showSuccess(
        changePlayerKind === "batter" ? "Next batter selected." : "Bowler updated.",
      );
    } catch (err) {
      showError(getApiErrorMessage(err, `Failed to update ${changePlayerKind}.`));
    } finally {
      setChangingPlayer(false);
    }
  };

  const handleCompleteInnings = async () => {
    if (!selectedMatchId || !activeInnings) return;
    setEndingInnings(true);
    try {
      const { data } = await api.patch<{ innings: LiveInnings }>(
        `/matches/${selectedMatchId}/innings/${activeInnings.inningsNumber}/complete`,
        { reason: "manual" },
      );
      setConfirmEndOpen(false);
      handleWsInningsUpdate(data.innings);
      showSuccess(`Innings ${activeInnings.inningsNumber} completed.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to complete innings."));
    } finally {
      setEndingInnings(false);
    }
  };

  const nextInningsNumber = inningsList.length + 1;
  const canStartNextInnings =
    selectedMatch &&
    (!activeInnings || activeInnings.status === "completed") &&
    nextInningsNumber <= (selectedMatch.format === "TEST" ? 4 : 2);

  const defaultNextBattingTeam =
    selectedMatch && activeInnings
      ? selectedMatch.teams.find((t) => t.id !== resolveId(activeInnings.battingTeam))?.id
      : undefined;

  const activeScorecardInnings = useMemo(() => {
    if (!scorecard || !activeInnings) return null;
    return (
      scorecard.innings.find((i) => i.inningsNumber === activeInnings.inningsNumber) ?? null
    );
  }, [scorecard, activeInnings]);

  const battingTeamObj = useMemo(() => {
    if (!selectedMatch || !activeInnings) return null;
    const id = resolveId(activeInnings.battingTeam);
    return selectedMatch.teams.find((t) => t.id === id) ?? null;
  }, [selectedMatch, activeInnings]);

  if (loadingMatches) {
    return (
      <div className="mx-auto max-w-7xl rounded-xl border border-[#E2E8F0] bg-white py-20 flex justify-center">
        <Loader size="md" text="Loading upcoming & live matches..." />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Live Broadcast Console
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Live Match Control
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Score deliveries in real time with atomic transactions and live WebSocket broadcasts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold ${
              wsStatus === "connected"
                ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                : "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]"
            }`}
          >
            {wsStatus === "connected" ? (
              <Wifi className="h-3.5 w-3.5" strokeWidth={2.25} />
            ) : (
              <WifiOff className="h-3.5 w-3.5" strokeWidth={2.25} />
            )}
            {wsStatus === "connected" ? "WS Live" : "Connecting..."}
          </span>

          <button
            type="button"
            onClick={() => void fetchMatches()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
            Refresh
          </button>
        </div>
      </header>

      {matches.length === 0 ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-16 text-center">
          <Radio className="mx-auto h-8 w-8 text-[#94A3B8]" strokeWidth={1.75} />
          <h3 className="mt-3 text-base font-extrabold text-[#111827]">
            No upcoming or live matches
          </h3>
          <p className="mt-1 text-sm text-[#64748B]">
            Schedule a match in the Matches page to start live scoring.
          </p>
        </div>
      ) : (
        <>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {matches.map((match) => {
              const selected = match.id === selectedMatchId;
              return (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => setSelectedMatchId(match.id)}
                  className={`flex min-w-[240px] shrink-0 flex-col gap-1.5 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    selected
                      ? "border-[#2563EB] bg-[#EFF6FF]"
                      : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <MatchFormatBadge format={match.format} />
                    <MatchStatusBadge status={match.status} />
                  </div>
                  <p className="truncate text-sm font-extrabold text-[#111827]">{match.title}</p>
                  <p className="truncate text-xs text-[#64748B]">{match.venue}</p>
                </button>
              );
            })}
          </div>

          {selectedMatch && (
            <>
              <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#111827] text-white">
                <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-6">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {battingTeamObj && (
                      <TeamLogo
                        name={battingTeamObj.name}
                        shortName={battingTeamObj.shortName}
                        accentColor={battingTeamObj.primaryColor || "#2563EB"}
                        logoUrl={battingTeamObj.logo}
                        size="lg"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
                        {selectedMatch.title}
                        {activeInnings ? ` · Innings ${activeInnings.inningsNumber}` : ""}
                      </p>
                      {activeInnings ? (
                        <div className="mt-1 flex flex-wrap items-baseline gap-3">
                          <p className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
                            {activeInnings.totalRuns}/{activeInnings.wickets}
                          </p>
                          <p className="text-base font-bold text-[#94A3B8] tabular-nums">
                            ({activeInnings.overs}
                            {activeInnings.maxOvers ? `/${activeInnings.maxOvers}` : ""} ov)
                          </p>
                          <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-xs font-bold tabular-nums">
                            CRR {activeInnings.runRate.toFixed(2)}
                          </span>
                          {activeInnings.target !== null && (
                            <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2 py-0.5 text-xs font-bold text-[#FCD34D] tabular-nums">
                              Target {activeInnings.target} · RRR{" "}
                              {activeInnings.requiredRunRate?.toFixed(2) ?? "—"}
                            </span>
                          )}
                        </div>
                      ) : (
                        <p className="mt-1 text-lg font-extrabold text-white">
                          Ready to start — no innings recorded yet
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canStartNextInnings && (
                      <button
                        type="button"
                        onClick={() => setStartModalOpen(true)}
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#10B981] px-4 text-sm font-bold text-white hover:bg-[#059669] cursor-pointer"
                      >
                        <Play className="h-4 w-4" strokeWidth={2.5} />
                        {inningsList.length === 0
                          ? "Start Match"
                          : `Start Innings ${nextInningsNumber}`}
                      </button>
                    )}

                    {activeInnings?.status === "in_progress" && (
                      <button
                        type="button"
                        onClick={() => setConfirmEndOpen(true)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                      >
                        <Flag className="h-3.5 w-3.5" strokeWidth={2} />
                        End Innings
                      </button>
                    )}
                  </div>
                </div>

                {activeInnings && (
                  <div className="grid grid-cols-1 divide-y divide-white/10 border-t border-white/10 bg-[#181F2E] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                    <div className="flex items-center justify-between gap-2 px-5 py-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                          Striker
                        </p>
                        <p className="truncate text-sm font-extrabold text-white">
                          {playerName(activeInnings.currentStriker)} *
                        </p>
                      </div>
                      {activeInnings.status === "in_progress" && (
                        <button
                          type="button"
                          onClick={() => setChangePlayerKind("batter")}
                          className="inline-flex h-7 items-center gap-1 rounded border border-white/15 px-2 text-[11px] font-bold text-[#CBD5E1] hover:bg-white/10 cursor-pointer"
                        >
                          <Repeat2 className="h-3 w-3" strokeWidth={2} />
                          Set
                        </button>
                      )}
                    </div>

                    <div className="px-5 py-3">
                      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                        Non-Striker
                      </p>
                      <p className="truncate text-sm font-bold text-[#E2E8F0]">
                        {playerName(activeInnings.currentNonStriker)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-5 py-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                          Bowler
                        </p>
                        <p className="truncate text-sm font-extrabold text-white">
                          {playerName(activeInnings.currentBowler)}
                        </p>
                      </div>
                      {activeInnings.status === "in_progress" && (
                        <button
                          type="button"
                          onClick={() => setChangePlayerKind("bowler")}
                          className="inline-flex h-7 items-center gap-1 rounded border border-white/15 px-2 text-[11px] font-bold text-[#CBD5E1] hover:bg-white/10 cursor-pointer"
                        >
                          <Repeat2 className="h-3 w-3" strokeWidth={2} />
                          Change
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {loadingState ? (
                <div className="flex justify-center rounded-xl border border-[#E2E8F0] bg-white py-14">
                  <Loader size="md" text="Syncing match state..." />
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                  <div className="xl:col-span-6">
                    {activeInnings ? (
                      <BallEntryPanel
                        innings={activeInnings}
                        strikerName={playerName(activeInnings.currentStriker)}
                        nonStrikerName={playerName(activeInnings.currentNonStriker)}
                        bowlingPlayers={bowlingSquad}
                        submitting={submittingBall}
                        onSubmitBall={handleBallSubmit}
                        onSelectBatter={() => setChangePlayerKind("batter")}
                        onSelectBowler={() => setChangePlayerKind("bowler")}
                      />
                    ) : (
                      <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-14 text-center">
                        <h3 className="text-base font-extrabold text-[#111827]">
                          Match hasn't started yet
                        </h3>
                        <p className="mt-1 text-sm text-[#64748B]">
                          Click <strong>Start Match</strong> above to pick openers and begin live
                          scoring.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="xl:col-span-6">
                    <ScorecardPanel
                      recentBalls={recentBalls}
                      scorecardInnings={activeScorecardInnings}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      <StartInningsModal
        open={startModalOpen}
        match={selectedMatch}
        inningsNumber={nextInningsNumber}
        defaultBattingTeamId={defaultNextBattingTeam}
        onClose={() => setStartModalOpen(false)}
        onStarted={(inn) => {
          setStartModalOpen(false);
          handleWsInningsUpdate(inn);
          setMatches((prev) =>
            prev.map((m) => (m.id === inn.matchId ? { ...m, status: "live" } : m)),
          );
        }}
      />

      <ChangePlayerModal
        open={Boolean(changePlayerKind)}
        kind={changePlayerKind ?? "batter"}
        players={changePlayerKind === "bowler" ? bowlingSquad : battingSquad}
        excludedPlayerIds={
          changePlayerKind === "bowler"
            ? activeInnings?.needsNewBowler && activeInnings.lastOverBowler
              ? [activeInnings.lastOverBowler]
              : []
            : [
                ...(activeInnings?.currentStriker ? [activeInnings.currentStriker] : []),
                ...(activeInnings?.currentNonStriker ? [activeInnings.currentNonStriker] : []),
              ]
        }
        submitting={changingPlayer}
        onClose={() => setChangePlayerKind(null)}
        onConfirm={(id) => void handleChangePlayer(id)}
      />

      <Modal
        open={confirmEndOpen}
        onClose={() => {
          if (!endingInnings) setConfirmEndOpen(false);
        }}
        role="alertdialog"
        size="sm"
        eyebrow="Confirm Action"
        title={`End Innings ${activeInnings?.inningsNumber ?? ""}?`}
        description="This will mark the current innings as completed. You will no longer be able to record deliveries for it."
        closeOnBackdrop={!endingInnings}
        closeOnEscape={!endingInnings}
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={endingInnings}
              onClick={() => setConfirmEndOpen(false)}
              className="inline-flex h-9 items-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={endingInnings}
              onClick={() => void handleCompleteInnings()}
              className="inline-flex h-9 items-center rounded-lg bg-[#DC2626] px-4 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
            >
              {endingInnings ? "Ending..." : "End Innings"}
            </button>
          </div>
        }
      >
        {activeInnings && (
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-xs text-[#334155] tabular-nums">
            Current score:{" "}
            <strong className="text-[#111827]">
              {activeInnings.totalRuns}/{activeInnings.wickets} ({activeInnings.overs} ov)
            </strong>
          </div>
        )}
      </Modal>
    </div>
  );
}
