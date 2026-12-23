import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Calendar,
  LogOut,
  MapPin,
  MessageCircle,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Wifi,
  WifiOff,
} from "lucide-react";
import { api, getApiErrorMessage } from "../api/client.ts";
import Loader from "../components/Loader.tsx";
import AskMatchPanel from "../components/admin/live/AskMatchPanel.tsx";
import CommentaryPanel from "../components/admin/live/CommentaryPanel.tsx";
import InningsSummaryCard from "../components/admin/live/InningsSummaryCard.tsx";
import LiveChatPanel from "../components/admin/live/LiveChatPanel.tsx";
import PredictionPanel from "../components/admin/live/PredictionPanel.tsx";
import ScorecardPanel from "../components/admin/live/ScorecardPanel.tsx";
import WinnerBanner from "../components/admin/live/WinnerBanner.tsx";
import {
  resolveId,
  type CommentaryItem,
  type LiveBall,
  type LiveInnings,
  type MatchResult,
  type MatchScorecard,
} from "../components/admin/live/types.ts";
import {
  applyBallToScorecard,
  applyInningsUpdateToScorecard,
} from "../components/admin/live/scorecardUpdater.ts";
import {
  useMatchWebSocket,
  type ChatMessageItem,
} from "../components/admin/live/useMatchWebSocket.ts";
import MatchStatusBadge, {
  MatchFormatBadge,
} from "../components/admin/matches/MatchStatusBadge.tsx";
import type { Match } from "../components/admin/matches/types.ts";
import TeamLogo from "../components/admin/teams/TeamLogo.tsx";
import { useMessage } from "../context/MessageContext.tsx";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
}

type StatusTab = "all" | "live" | "upcoming" | "completed";

const STATUS_TABS: { value: StatusTab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "live", label: "Live" },
  { value: "upcoming", label: "Upcoming" },
  { value: "completed", label: "Completed" },
];

function formatStartTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function Dashboard() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  const [matches, setMatches] = useState<Match[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [statusTab, setStatusTab] = useState<StatusTab>("all");
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  const [inningsList, setInningsList] = useState<LiveInnings[]>([]);
  const [selectedInningsNumber, setSelectedInningsNumber] = useState<number | null>(null);
  const [recentBalls, setRecentBalls] = useState<LiveBall[]>([]);
  const [totalBallsInMatch, setTotalBallsInMatch] = useState(0);
  const [loadingAllBalls, setLoadingAllBalls] = useState(false);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [loadingMatchState, setLoadingMatchState] = useState(false);
  const [initialStateReady, setInitialStateReady] = useState(false);
  const lastKnownSeqRef = useRef<number>(0);

  const [commentaryItems, setCommentaryItems] = useState<CommentaryItem[]>([]);
  const [commentaryPage, setCommentaryPage] = useState(1);
  const [commentaryTotalPages, setCommentaryTotalPages] = useState(1);
  const [loadingCommentary, setLoadingCommentary] = useState(false);
  const [loadingMoreCommentary, setLoadingMoreCommentary] = useState(false);
  const [predictionsRefreshTick, setPredictionsRefreshTick] = useState(0);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [centreTab, setCentreTab] = useState<"commentary" | "predictions" | "chat" | "ask">("commentary");

  const warnedRef = useRef(false);
  const activeMatchIdRef = useRef<string | null>(null);
  const playerLookupRef = useRef<(id: string) => string>(() => "Unknown");
  const navigate = useNavigate();
  const { showError, showSuccess, showWarning } = useMessage();

  activeMatchIdRef.current = selectedMatchId;

  // Verify auth session
  useEffect(() => {
    let active = true;
    api
      .get<{ user: AuthUser }>("/auth/me")
      .then(({ data }) => {
        if (active) setUser(data.user);
      })
      .catch(() => {
        if (!active) return;
        if (!warnedRef.current) {
          warnedRef.current = true;
          showWarning("Please login first.");
        }
        navigate("/login", { replace: true });
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [navigate, showWarning]);

  const fetchMatches = useCallback(async () => {
    setMatchesLoading(true);
    try {
      const { data } = await api.get<{ matches: Match[] }>("/matches?limit=50");
      // Sort live matches first, then upcoming, then completed
      const order: Record<Match["status"], number> = {
        live: 0,
        upcoming: 1,
        completed: 2,
      };
      const sorted = [...data.matches].sort((a, b) => order[a.status] - order[b.status]);
      setMatches(sorted);
      setSelectedMatchId((prev) =>
        prev && sorted.some((m) => m.id === prev) ? prev : sorted[0]?.id ?? null,
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load matches."));
    } finally {
      setMatchesLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    if (user) {
      void fetchMatches();
    }
  }, [user, fetchMatches]);

  const fetchMatchState = useCallback(
    async (matchId: string) => {
      setLoadingMatchState(true);
      try {
        const [ballsRes, scRes] = await Promise.all([
          api.get<{ balls: LiveBall[]; pagination?: { total: number } }>(
            `/matches/${matchId}/balls?limit=100&order=desc`,
          ),
          api.get<MatchScorecard>(`/matches/${matchId}/scorecard`),
        ]);
        // Drop stale responses if user switched to another match
        if (activeMatchIdRef.current !== matchId) return null;

        setInningsList(scRes.data.innings);
        setRecentBalls(ballsRes.data.balls);
        setTotalBallsInMatch(ballsRes.data.pagination?.total ?? ballsRes.data.balls.length);
        setScorecard(scRes.data);

        const scorecardMaxSeq = scRes.data.innings.reduce(
          (max, inn) => Math.max(max, inn.lastBallSequence ?? 0),
          0,
        );
        const ballsMaxSeq = ballsRes.data.balls.reduce(
          (max, b) => Math.max(max, b.sequence),
          0,
        );
        lastKnownSeqRef.current = Math.max(lastKnownSeqRef.current, scorecardMaxSeq, ballsMaxSeq);

        const active =
          scRes.data.innings.find((i) => i.status === "in_progress") ??
          scRes.data.innings[scRes.data.innings.length - 1] ??
          null;
        setSelectedInningsNumber(active?.inningsNumber ?? null);

        return {
          seqs: ballsRes.data.balls.map((b) => b.sequence),
          maxSeq: Math.max(scorecardMaxSeq, ballsMaxSeq),
        };
      } catch (err) {
        if (activeMatchIdRef.current === matchId) {
          showError(getApiErrorMessage(err, "Failed to load match score."));
        }
        return null;
      } finally {
        if (activeMatchIdRef.current === matchId) {
          setLoadingMatchState(false);
        }
      }
    },
    [showError],
  );

  // Full sequence-based REST recovery when the server emits `resync_required`
  const recoverMatchStateViaRest = useCallback(async (matchId: string) => {
    try {
      const since = lastKnownSeqRef.current;
      const [replayRes, scRes] = await Promise.all([
        api.get<{ balls: LiveBall[] }>(`/matches/${matchId}/balls?since=${since}`),
        api.get<MatchScorecard>(`/matches/${matchId}/scorecard`),
      ]);
      if (activeMatchIdRef.current !== matchId) return null;

      setInningsList(scRes.data.innings);
      setScorecard(scRes.data);

      const scorecardMaxSeq = scRes.data.innings.reduce(
        (max, inn) => Math.max(max, inn.lastBallSequence ?? 0),
        0,
      );
      const replayMaxSeq = replayRes.data.balls.reduce(
        (max, b) => Math.max(max, b.sequence),
        0,
      );
      const maxSeq = Math.max(since, scorecardMaxSeq, replayMaxSeq);
      lastKnownSeqRef.current = maxSeq;

      if (replayRes.data.balls.length > 0) {
        setRecentBalls((prev) => {
          const dedup = new Map(prev.map((b) => [b.sequence, b]));
          for (const b of replayRes.data.balls) dedup.set(b.sequence, b);
          const merged = Array.from(dedup.values()).sort((a, b) => b.sequence - a.sequence);
          setTotalBallsInMatch((t) => Math.max(t, merged.length));
          return merged;
        });
      }

      return {
        seqs: replayRes.data.balls.map((b) => b.sequence),
        maxSeq,
      };
    } catch {
      return null;
    }
  }, []);

  const handleWsBall = useCallback(
    (ball: LiveBall, updatedInnings?: LiveInnings, isReplay = false) => {
      if (ball.sequence > lastKnownSeqRef.current) {
        lastKnownSeqRef.current = ball.sequence;
      }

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
        setTotalBallsInMatch((prev) => prev + 1);
      }

      if (updatedInnings) {
        setInningsList((prev) => {
          const idx = prev.findIndex((i) => i.id === updatedInnings.id);
          if (idx === -1) return [...prev, updatedInnings];
          const next = [...prev];
          next[idx] = updatedInnings;
          return next;
        });
        setSelectedInningsNumber((prev) =>
          updatedInnings.status === "in_progress" ? updatedInnings.inningsNumber : prev,
        );
      }

      // Never reapply historical replay events onto a scorecard that already contains them
      setScorecard((prev) => {
        if (!prev) return prev;
        const maxScorecardSeq = prev.innings.reduce(
          (max, inn) => Math.max(max, inn.lastBallSequence ?? 0),
          0,
        );
        if (isReplay && ball.sequence <= maxScorecardSeq) {
          return prev;
        }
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
    if (innings.status === "in_progress") {
      setSelectedInningsNumber(innings.inningsNumber);
    }
    setMatches((prev) =>
      prev.map((m) =>
        m.id === innings.matchId && innings.status === "in_progress"
          ? { ...m, status: "live" }
          : m,
      ),
    );
  }, []);

  const fetchCommentary = useCallback(
    async (matchId: string, page = 1, append = false) => {
      if (append) {
        setLoadingMoreCommentary(true);
      } else {
        setLoadingCommentary(true);
      }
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
          const merged = [...prev, ...data.commentary.filter((c) => !seen.has(c.id))];
          return merged.sort((a, b) => b.eventSequence - a.eventSequence);
        });
      } catch {
        // Commentary errors must never disrupt the scoreboard
      } finally {
        if (activeMatchIdRef.current === matchId) {
          setLoadingCommentary(false);
          setLoadingMoreCommentary(false);
        }
      }
    },
    [],
  );

  const handleWsCommentary = useCallback((item: CommentaryItem) => {
    setCommentaryItems((prev) => {
      if (prev.some((c) => c.id === item.id || (c.eventSequence === item.eventSequence && c.type === item.type))) {
        return prev;
      }
      return [item, ...prev].sort((a, b) => b.eventSequence - a.eventSequence).slice(0, 100);
    });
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
        setTotalBallsInMatch(data.pagination.total);
        page += 1;
      } while (page <= totalPages && page <= 20);

      setRecentBalls((prev) => {
        const dedup = new Map(prev.map((b) => [b.sequence, b]));
        for (const b of collected) dedup.set(b.sequence, b);
        return Array.from(dedup.values()).sort((a, b) => b.sequence - a.sequence);
      });
    } catch {
      // Keep already loaded balls
    } finally {
      if (activeMatchIdRef.current === matchId) setLoadingAllBalls(false);
    }
  }, [selectedInningsNumber]);

  // Whenever the user switches innings tabs, fetch that innings' balls so history is never empty
  useEffect(() => {
    if (!selectedMatchId || !selectedInningsNumber) return;
    let active = true;
    api
      .get<{ balls: LiveBall[]; pagination?: { total: number } }>(
        `/matches/${selectedMatchId}/balls?inningsNumber=${selectedInningsNumber}&limit=100&order=desc`,
      )
      .then(({ data }) => {
        if (!active || activeMatchIdRef.current !== selectedMatchId) return;
        setTotalBallsInMatch(data.pagination?.total ?? data.balls.length);
        setRecentBalls((prev) => {
          const dedup = new Map(prev.map((b) => [b.sequence, b]));
          for (const b of data.balls) dedup.set(b.sequence, b);
          return Array.from(dedup.values()).sort((a, b) => b.sequence - a.sequence);
        });
      })
      .catch(() => {
        // Ignore transient errors
      });
    return () => {
      active = false;
    };
  }, [selectedMatchId, selectedInningsNumber]);

  const handleWsMatchCompleted = useCallback((result: MatchResult) => {
    const matchId = activeMatchIdRef.current;
    if (!matchId) return;
    setMatches((prev) =>
      prev.map((m) => (m.id === matchId ? { ...m, status: "completed", result } : m)),
    );
    setScorecard((prev) =>
      prev ? { ...prev, match: { ...prev.match, status: "completed", result } } : prev,
    );
  }, []);

  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) ?? null,
    [matches, selectedMatchId],
  );

  const shouldConnectWs = selectedMatch?.status === "live" ? selectedMatchId : null;

  const handleChatAccepted = useCallback((msg: ChatMessageItem) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg].slice(-100);
    });
  }, []);

  useEffect(() => {
    if (!selectedMatchId) {
      setChatMessages([]);
      return;
    }
    let active = true;
    setLoadingChat(true);
    api
      .get<{ messages: ChatMessageItem[] }>(`/matches/${selectedMatchId}/chat?limit=50`)
      .then(({ data }) => {
        if (active && activeMatchIdRef.current === selectedMatchId) {
          setChatMessages(data.messages);
        }
      })
      .catch(() => {
        if (active) setChatMessages([]);
      })
      .finally(() => {
        if (active) setLoadingChat(false);
      });
    return () => {
      active = false;
    };
  }, [selectedMatchId]);

  const { status: wsStatus, markSequencesSeen, setLastSequence } = useMatchWebSocket({
    matchId: shouldConnectWs,
    ready: initialStateReady,
    onBall: handleWsBall,
    onInningsUpdate: handleWsInningsUpdate,
    onCommentary: handleWsCommentary,
    onMatchCompleted: handleWsMatchCompleted,
    onPredictionsUpdated: () => setPredictionsRefreshTick((n) => n + 1),
    onChatMessage: handleChatAccepted,
    onSnapshot: (innings) => {
      if (innings.length > 0) setInningsList(innings);
    },
    onReset: () => {
      lastKnownSeqRef.current = 0;
      setInningsList([]);
      setRecentBalls([]);
      setCommentaryItems([]);
      setCommentaryPage(1);
      setCommentaryTotalPages(1);
      setScorecard((prev) => (prev ? { ...prev, innings: [] } : null));
    },
    onResyncRequired: () => {
      if (activeMatchIdRef.current) {
        void recoverMatchStateViaRest(activeMatchIdRef.current).then((res) => {
          if (res) {
            if (res.seqs.length > 0) markSequencesSeen(res.seqs);
            if (res.maxSeq > 0) setLastSequence(res.maxSeq);
          }
        });
        void fetchCommentary(activeMatchIdRef.current, 1, false);
      }
    },
  });

  useEffect(() => {
    lastKnownSeqRef.current = 0;
    setInitialStateReady(false);
    setInningsList([]);
    setRecentBalls([]);
    setScorecard(null);
    setSelectedInningsNumber(null);
    setCommentaryItems([]);
    setCommentaryPage(1);
    setCommentaryTotalPages(1);

    if (!selectedMatchId) return;
    void fetchMatchState(selectedMatchId).then((res) => {
      if (activeMatchIdRef.current !== selectedMatchId) return;
      if (res) {
        if (res.seqs.length > 0) markSequencesSeen(res.seqs);
        if (res.maxSeq > 0) setLastSequence(res.maxSeq);
      }
      setInitialStateReady(true);
    });
    void fetchCommentary(selectedMatchId, 1, false);
  }, [selectedMatchId, fetchMatchState, fetchCommentary, markSequencesSeen, setLastSequence]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await api.post("/auth/logout");
      showSuccess("Logged out successfully.");
      navigate("/login", { replace: true });
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to logout."));
    } finally {
      setLoggingOut(false);
    }
  };

  const filteredMatches = useMemo(() => {
    if (statusTab === "all") return matches;
    return matches.filter((m) => m.status === statusTab);
  }, [matches, statusTab]);

  const currentInnings = useMemo(() => {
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

  const currentScorecardInnings = useMemo(() => {
    if (!scorecard || !currentInnings) return null;
    return (
      scorecard.innings.find((i) => i.inningsNumber === currentInnings.inningsNumber) ?? null
    );
  }, [scorecard, currentInnings]);

  const filteredRecentBalls = useMemo(() => {
    if (!currentInnings) return recentBalls;
    return recentBalls.filter((b) => b.inningsNumber === currentInnings.inningsNumber);
  }, [recentBalls, currentInnings]);

  const playerName = useCallback(
    (playerId: string | null) => {
      if (!playerId) return "—";
      const fromXI = selectedMatch?.playingXI
        .flatMap((e) => e.players)
        .find((p) => p.id === playerId);
      if (fromXI) return fromXI.displayName;
      const fromBat = currentScorecardInnings?.batting.find((b) => b.playerId === playerId);
      if (fromBat) return fromBat.name;
      const fromBowl = currentScorecardInnings?.bowling.find((b) => b.playerId === playerId);
      if (fromBowl) return fromBowl.name;
      return "—";
    },
    [selectedMatch, currentScorecardInnings],
  );

  playerLookupRef.current = (id: string) => playerName(id);

  const liveCount = matches.filter((m) => m.status === "live").length;

  if (authLoading) {
    return <Loader fullScreen size="lg" text="Loading live dashboard..." />;
  }

  if (!user) return null;

  const battingTeamId = currentInnings ? resolveId(currentInnings.battingTeam) : null;
  const battingTeam = battingTeamId
    ? selectedMatch?.teams.find((t) => t.id === battingTeamId) ?? null
    : null;

  return (
    <div className="min-h-screen w-full bg-[#F8FAFC] flex flex-col">
      <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            <img
              src="/logo.png"
              alt="Krikbuzz Live logo"
              className="h-9 w-9 shrink-0 rounded-md object-contain"
            />
            <div className="leading-tight">
              <p className="text-base font-extrabold tracking-tight text-[#111827]">
                Krikbuzz<span className="text-[#3B82F6]">.</span>Live
              </p>
              <p className="hidden text-[10px] font-bold uppercase tracking-[0.14em] text-[#64748B] sm:block">
                Fan Live Centre
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            <span
              className={`hidden sm:inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold ${
                selectedMatch?.status !== "live"
                  ? "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]"
                  : wsStatus === "connected"
                    ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                    : "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]"
              }`}
            >
              {selectedMatch?.status === "live" ? (
                wsStatus === "connected" ? (
                  <Wifi className="h-3.5 w-3.5" strokeWidth={2.25} />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" strokeWidth={2.25} />
                )
              ) : null}
              {selectedMatch?.status === "completed"
                ? "Final Result"
                : selectedMatch?.status === "upcoming"
                  ? "Upcoming"
                  : wsStatus === "connected"
                    ? "Live Feed"
                    : "Syncing"}
            </span>

            {user.role === "admin" && (
              <Link
                to="/admin"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 text-xs font-bold text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.25} />
                Admin
              </Link>
            )}

            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#111827] px-3.5 text-xs font-semibold text-white hover:bg-[#1F2937] transition-colors cursor-pointer disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={2} />
              <span className="hidden sm:inline">{loggingOut ? "Logging out..." : "Logout"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
              Welcome back, {user.name}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
              Live Match Dashboard
            </h1>
            <p className="mt-1 text-sm text-[#64748B]">
              Real-time ball-by-ball scores, commentary, and full scorecards.
              {liveCount > 0 ? ` ${liveCount} match${liveCount === 1 ? "" : "es"} live now.` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-1">
              {STATUS_TABS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setStatusTab(t.value)}
                  className={`h-8 rounded-md px-3 text-xs font-bold transition-colors cursor-pointer ${
                    statusTab === t.value
                      ? "bg-[#111827] text-white"
                      : "text-[#475569] hover:bg-[#F1F5F9]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void fetchMatches()}
              aria-label="Refresh matches"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${matchesLoading ? "animate-spin" : ""}`} strokeWidth={2} />
            </button>
          </div>
        </div>

        {matchesLoading && matches.length === 0 ? (
          <div className="flex justify-center rounded-xl border border-[#E2E8F0] bg-white py-20">
            <Loader size="md" text="Loading matches..." />
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-16 text-center">
            <Radio className="mx-auto h-8 w-8 text-[#94A3B8]" strokeWidth={1.75} />
            <h2 className="mt-3 text-base font-extrabold text-[#111827]">
              No {statusTab === "all" ? "" : `${statusTab} `}matches right now
            </h2>
            <p className="mt-1 text-sm text-[#64748B]">
              Check back soon for live cricket coverage.
            </p>
          </div>
        ) : (
          <>
            <section aria-label="Matches strip" className="flex gap-3 overflow-x-auto pb-1">
              {filteredMatches.map((match) => {
                const selected = match.id === selectedMatchId;
                const [teamA, teamB] = match.teams;
                return (
                  <button
                    key={match.id}
                    type="button"
                    onClick={() => setSelectedMatchId(match.id)}
                    className={`flex min-w-[260px] shrink-0 flex-col gap-2 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      selected
                        ? "border-[#2563EB] bg-[#EFF6FF]"
                        : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <MatchFormatBadge format={match.format} />
                      <MatchStatusBadge status={match.status} />
                    </div>
                    {teamA && teamB && (
                      <div className="flex items-center gap-2 text-sm font-extrabold text-[#111827]">
                        <TeamLogo
                          name={teamA.name}
                          shortName={teamA.shortName}
                          accentColor={teamA.primaryColor || "#2563EB"}
                          logoUrl={teamA.logo}
                          size="sm"
                        />
                        <span>{teamA.shortName}</span>
                        <span className="text-[10px] font-bold text-[#94A3B8]">VS</span>
                        <TeamLogo
                          name={teamB.name}
                          shortName={teamB.shortName}
                          accentColor={teamB.primaryColor || "#111827"}
                          logoUrl={teamB.logo}
                          size="sm"
                        />
                        <span>{teamB.shortName}</span>
                      </div>
                    )}
                    <p className="truncate text-xs font-medium text-[#64748B]">
                      {match.venue} · {formatStartTime(match.startTime)}
                    </p>
                  </button>
                );
              })}
            </section>

            {selectedMatch && (
              <>
                <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#111827] text-white">
                  <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <MatchFormatBadge format={selectedMatch.format} />
                        <MatchStatusBadge status={selectedMatch.status} />
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#94A3B8]">
                          <MapPin className="h-3.5 w-3.5" strokeWidth={2} />
                          {selectedMatch.venue}
                        </span>
                      </div>

                      <h2 className="mt-2.5 text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                        {selectedMatch.title}
                      </h2>

                      <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#94A3B8] tabular-nums">
                        <Calendar className="h-3.5 w-3.5" strokeWidth={2} />
                        {formatStartTime(selectedMatch.startTime)}
                      </p>
                    </div>

                    {currentInnings ? (
                      <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-[#181F2E] px-5 py-4">
                        {battingTeam && (
                          <TeamLogo
                            name={battingTeam.name}
                            shortName={battingTeam.shortName}
                            accentColor={battingTeam.primaryColor || "#2563EB"}
                            logoUrl={battingTeam.logo}
                            size="lg"
                          />
                        )}
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
                            {battingTeam?.shortName ?? "INN"} · Innings{" "}
                            {currentInnings.inningsNumber}
                          </p>
                          <div className="flex items-baseline gap-2.5">
                            <span className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
                              {currentInnings.totalRuns}/{currentInnings.wickets}
                            </span>
                            <span className="text-sm font-bold text-[#94A3B8] tabular-nums">
                              ({currentInnings.overs}
                              {currentInnings.maxOvers ? `/${currentInnings.maxOvers}` : ""})
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
                            <span className="text-[#93C5FD]">
                              CRR {currentInnings.runRate.toFixed(2)}
                            </span>
                            {currentInnings.target !== null && (
                              <span className="text-[#FCD34D]">
                                Target {currentInnings.target} · RRR{" "}
                                {currentInnings.requiredRunRate?.toFixed(2) ?? "—"}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/10 bg-[#181F2E] px-5 py-4 text-sm font-semibold text-[#CBD5E1]">
                        Match has not started yet.
                      </div>
                    )}
                  </div>

                  {currentInnings && currentInnings.maxOvers && (
                    <div className="border-t border-white/10 bg-[#0F172A] px-5 py-2.5 sm:px-6">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8] tabular-nums">
                        <span>Innings Progress</span>
                        <span>
                          {currentInnings.overs} / {currentInnings.maxOvers} overs
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-[#10B981] transition-all duration-300"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (currentInnings.legalBalls / (currentInnings.maxOvers * 6)) * 100,
                              ),
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {currentInnings && (
                    <div className="grid grid-cols-1 divide-y divide-white/10 border-t border-white/10 bg-[#181F2E] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      <div className="px-5 py-3">
                        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                          Striker
                        </p>
                        <p className="truncate text-sm font-extrabold text-white">
                          {playerName(currentInnings.currentStriker)} *
                        </p>
                      </div>
                      <div className="px-5 py-3">
                        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                          Non-Striker
                        </p>
                        <p className="truncate text-sm font-bold text-[#E2E8F0]">
                          {playerName(currentInnings.currentNonStriker)}
                        </p>
                      </div>
                      <div className="px-5 py-3">
                        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                          Bowler
                        </p>
                        <p className="truncate text-sm font-extrabold text-white">
                          {playerName(currentInnings.currentBowler)}
                        </p>
                      </div>
                    </div>
                  )}
                </section>

                {(() => {
                  const matchResult = selectedMatch.result ?? scorecard?.match.result ?? null;
                  if (selectedMatch.status === "completed" && matchResult) {
                    return (
                      <WinnerBanner
                        result={matchResult}
                        inningsList={inningsList}
                        teams={selectedMatch.teams.map((t) => ({
                          id: t.id,
                          name: t.name,
                          shortName: t.shortName,
                        }))}
                      />
                    );
                  }
                  return null;
                })()}

                {inningsList.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {inningsList.map((inn) => {
                      const active = currentInnings?.inningsNumber === inn.inningsNumber;
                      const team = selectedMatch.teams.find(
                        (t) => t.id === resolveId(inn.battingTeam),
                      );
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

                <nav
                  aria-label="Match centre sections"
                  className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                >
                  {(
                    [
                      {
                        id: "commentary" as const,
                        label: "Live Commentary",
                        desc: "Scores, balls & AI updates",
                        icon: Radio,
                      },
                      {
                        id: "predictions" as const,
                        label: "Predictions",
                        desc: "Predict runs & leaderboard",
                        icon: Target,
                      },
                      {
                        id: "chat" as const,
                        label: "Fan Chat",
                        desc: "Moderated live discussion",
                        icon: MessageCircle,
                      },
                      {
                        id: "ask" as const,
                        label: "Ask the Match",
                        desc: "Grounded AI Q&A",
                        icon: Sparkles,
                      },
                    ]
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = centreTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCentreTab(item.id)}
                        className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                          active
                            ? "border-[#2563EB] bg-[#111827] text-white"
                            : "border-[#E2E8F0] bg-white text-[#111827] hover:border-[#94A3B8]"
                        }`}
                      >
                        <span
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                            active
                              ? "border-[#3B82F6]/40 bg-[#3B82F6]/20 text-[#93C5FD]"
                              : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                          }`}
                        >
                          <Icon className="h-4 w-4" strokeWidth={2.25} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-extrabold">{item.label}</p>
                          <p
                            className={`truncate text-[11px] font-medium ${
                              active ? "text-[#94A3B8]" : "text-[#64748B]"
                            }`}
                          >
                            {item.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </nav>

                {loadingMatchState ? (
                  <div className="flex justify-center rounded-xl border border-[#E2E8F0] bg-white py-16">
                    <Loader size="md" text="Loading live scorecard..." />
                  </div>
                ) : centreTab === "predictions" ? (
                  <PredictionPanel
                    matchId={selectedMatch.id}
                    matchTitle={selectedMatch.title}
                    inningsNumber={currentInnings?.inningsNumber ?? null}
                    refreshSignal={predictionsRefreshTick}
                    currentUserId={user.id}
                  />
                ) : centreTab === "chat" ? (
                  <LiveChatPanel
                    matchId={selectedMatch.id}
                    messages={chatMessages}
                    loading={loadingChat}
                    currentUserId={user.id}
                    onMessageAccepted={handleChatAccepted}
                  />
                ) : centreTab === "ask" ? (
                  <AskMatchPanel matchId={selectedMatch.id} />
                ) : (
                  <div className="space-y-6">
                    {currentInnings && (
                      <InningsSummaryCard
                        matchId={selectedMatch.id}
                        inningsNumber={currentInnings.inningsNumber}
                      />
                    )}
                    <ScorecardPanel
                      recentBalls={filteredRecentBalls}
                      scorecardInnings={currentScorecardInnings}
                      totalBallsAvailable={totalBallsInMatch}
                      loadingAllBalls={loadingAllBalls}
                      onLoadAllBalls={() => void handleLoadAllBalls()}
                    />
                    <CommentaryPanel
                      items={commentaryItems}
                      loading={loadingCommentary}
                      hasMore={commentaryPage < commentaryTotalPages}
                      loadingMore={loadingMoreCommentary}
                      onLoadMore={() => {
                        if (selectedMatchId) {
                          void fetchCommentary(selectedMatchId, commentaryPage + 1, true);
                        }
                      }}
                    />
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
