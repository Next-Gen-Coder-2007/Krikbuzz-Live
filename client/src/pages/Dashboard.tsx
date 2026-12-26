import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Radio, WifiOff } from "lucide-react";
import { api, getApiErrorMessage } from "../api/client.ts";
import { clearClientTokenCookie } from "../utils/authCookie.ts";
import {
  loadOfflineScorecard,
  saveOfflineScorecard,
} from "../services/offlineScorecard.service.ts";
import Loader from "../components/Loader.tsx";
import AskMatchPanel from "../components/admin/live/AskMatchPanel.tsx";
import LiveChatPanel from "../components/admin/live/LiveChatPanel.tsx";
import PredictionPanel from "../components/admin/live/PredictionPanel.tsx";
import {
  FanProfileView,
  computeWinProbability,
  type FanLeaderboardEntry,
} from "../components/fan/FanDashboardWidgets.tsx";
import FanHeader from "../components/fan/FanHeader.tsx";
import FanLiveMatchPage from "../components/fan/FanLiveMatchPage.tsx";
import FanMatchHero from "../components/fan/FanMatchHero.tsx";
import FanMatchesGrid from "../components/fan/FanMatchesGrid.tsx";
import { type MatchStatusFilter } from "../components/fan/FanMatchSwitcher.tsx";
import FanRightRail from "../components/fan/FanRightRail.tsx";
import FanSidebar, { type FanNavTab } from "../components/fan/FanSidebar.tsx";
import VoiceCommentaryPlayer from "../components/fan/VoiceCommentaryPlayer.tsx";
import { useVoiceCommentary } from "../hooks/useVoiceCommentary.ts";
import {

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
import type { Match } from "../components/admin/matches/types.ts";
import { useMessage } from "../context/MessageContext.tsx";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
}

export default function Dashboard() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  const [matches, setMatches] = useState<Match[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [statusTab, setStatusTab] = useState<MatchStatusFilter>("all");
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

  const [searchQuery, setSearchQuery] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [leaderboard, setLeaderboard] = useState<FanLeaderboardEntry[]>([]);
  const [scorecardModalOpen, setScorecardModalOpen] = useState(false);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [elevenLabsVoiceEnabled, setElevenLabsVoiceEnabled] = useState(true);
  const [geminiAskEnabled, setGeminiAskEnabled] = useState(true);
  const [geminiSummaryEnabled, setGeminiSummaryEnabled] = useState(true);
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== "undefined" && !navigator.onLine,
  );
  const [offlineCachedAt, setOfflineCachedAt] = useState<string | null>(null);

  const warnedRef = useRef(false);
  const activeMatchIdRef = useRef<string | null>(null);
  const prevSelectedMatchIdRef = useRef<string | null>(null);
  const playerLookupRef = useRef<(id: string) => string>(() => "Unknown");
  const location = useLocation();
  const navigate = useNavigate();
  const { showError, showSuccess, showWarning } = useMessage();

  // Derive active match ID and section tab directly from the real URL
  const { routeMatchId, centreTab } = useMemo((): {
    routeMatchId: string | null;
    centreTab: FanNavTab;
  } => {
    const clean = location.pathname.replace(/\/+$/, "");
    const matchRoute = clean.match(
      /^\/dashboard\/match\/([^/]+)(?:\/(predictions|leaderboard|chat|ask))?$/,
    );
    if (matchRoute) {
      const id = decodeURIComponent(matchRoute[1]!);
      const rawSub = matchRoute[2];
      const sub: FanNavTab =
        rawSub === "leaderboard" || rawSub === "predictions"
          ? "predictions"
          : (rawSub as FanNavTab | undefined) ?? "commentary";
      return { routeMatchId: id, centreTab: sub };
    }
    if (clean === "/dashboard/profile") return { routeMatchId: null, centreTab: "profile" };
    if (clean === "/dashboard/predictions" || clean === "/dashboard/leaderboard") {
      return { routeMatchId: null, centreTab: "predictions" };
    }
    if (clean === "/dashboard/chat") return { routeMatchId: null, centreTab: "chat" };
    if (clean === "/dashboard/ask") return { routeMatchId: null, centreTab: "ask" };
    return { routeMatchId: null, centreTab: "commentary" };
  }, [location.pathname]);

  const setCentreTab = useCallback(
    (tab: FanNavTab) => {
      if (tab === "profile") {
        navigate("/dashboard/profile");
        return;
      }
      if (routeMatchId) {
        navigate(
          tab === "commentary"
            ? `/dashboard/match/${routeMatchId}`
            : `/dashboard/match/${routeMatchId}/${tab}`,
        );
        return;
      }
      navigate(tab === "commentary" ? "/dashboard" : `/dashboard/${tab}`);
    },
    [navigate, routeMatchId],
  );

  const voice = useVoiceCommentary(routeMatchId);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  // Keep selectedMatchId strictly synced with the dedicated /dashboard/match/:matchId route
  useEffect(() => {
    setSelectedMatchId(routeMatchId ?? null);
    if (!routeMatchId) {
      setScorecardModalOpen(false);
      setSummaryModalOpen(false);
    }
  }, [routeMatchId]);

  activeMatchIdRef.current = selectedMatchId;

  // Load admin runtime toggles once on mount; live changes arrive via WebSocket SETTINGS_UPDATED
  useEffect(() => {
    let active = true;
    api
      .get<{
        elevenLabsVoiceEnabled?: boolean;
        geminiAskEnabled?: boolean;
        geminiSummaryEnabled?: boolean;
      }>("/settings/public")
      .then(({ data }) => {
        if (!active) return;
        const voiceOn = data.elevenLabsVoiceEnabled !== false;
        setElevenLabsVoiceEnabled(voiceOn);
        setGeminiAskEnabled(data.geminiAskEnabled !== false);
        setGeminiSummaryEnabled(data.geminiSummaryEnabled !== false);
        if (!voiceOn) {
          voiceRef.current.disable();
        }
      })
      .catch(() => {
        // Keep current state if public settings temporarily unreachable
      });
    return () => {
      active = false;
    };
  }, []);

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

      // Advance predictions automatically once when a new live over starts or completes (no per-ball spam)
      if (!isReplay && (ball.ballInOver === 1 || ball.overCompleted)) {
        setPredictionsRefreshTick((n) => n + 1);
      }
      // Instant voice commentary (never blocks or alters scoring; ignores replayed history)
      voiceRef.current.enqueueBall(ball, Boolean(isReplay), (id) =>
        playerLookupRef.current(id ?? ""),
      );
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
    // Refresh predictions & leaderboard immediately on innings start/completion
    setPredictionsRefreshTick((n) => n + 1);
  }, []);

  const fetchCommentary = useCallback(
    async (matchId: string, page = 1, append = false, attempt = 0) => {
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
          // Always merge with any live WS commentary that arrived while the GET was in flight
          const seen = new Set(data.commentary.map((c) => c.id));
          if (!append && prev.length > 0) {
            const merged = [...prev.filter((c) => !seen.has(c.id)), ...data.commentary];
            return merged.sort((a, b) => b.eventSequence - a.eventSequence);
          }
          if (!append) return data.commentary;
          const prevSeen = new Set(prev.map((c) => c.id));
          const merged = [...prev, ...data.commentary.filter((c) => !prevSeen.has(c.id))];
          return merged.sort((a, b) => b.eventSequence - a.eventSequence);
        });
      } catch {
        // Retry once on transient failure (e.g. cold connection/rate-limit) without wiping existing commentary
        if (!append && attempt < 1 && activeMatchIdRef.current === matchId) {
          window.setTimeout(() => {
            if (activeMatchIdRef.current === matchId) {
              void fetchCommentary(matchId, page, append, attempt + 1);
            }
          }, 1200);
        }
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
    voiceRef.current.enqueueAiCommentary(item);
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
    // Immediately close predictions & pull final leaderboard when match finishes
    setPredictionsRefreshTick((n) => n + 1);
    voiceRef.current.enqueueMatchResult(matchId, result);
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
    onCommentaryAudio: (audio) => voiceRef.current.enqueueElevenLabsAudio(audio),
    onMatchCompleted: handleWsMatchCompleted,
    onPredictionsUpdated: () => setPredictionsRefreshTick((n) => n + 1),
    onChatMessage: handleChatAccepted,
    onSettingsUpdated: (settings) => {
      const voiceOn = settings.elevenLabsVoiceEnabled !== false;
      setElevenLabsVoiceEnabled(voiceOn);
      setGeminiAskEnabled(settings.geminiAskEnabled !== false);
      setGeminiSummaryEnabled(settings.geminiSummaryEnabled !== false);
      if (!voiceOn) {
        voiceRef.current.disable();
      }
    },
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
      const matchId = activeMatchIdRef.current;
      if (!matchId) return Promise.resolve();
      return recoverMatchStateViaRest(matchId).then((res) => {
        if (!res) {
          throw new Error("Match recovery returned empty state.");
        }
        if (res.seqs.length > 0) markSequencesSeen(res.seqs);
        if (res.maxSeq > 0) setLastSequence(res.maxSeq);
        void fetchCommentary(matchId, 1, false);
      });
    },
  });

  useEffect(() => {
    const matchChanged = prevSelectedMatchIdRef.current !== selectedMatchId;
    prevSelectedMatchIdRef.current = selectedMatchId;

    if (matchChanged) {
      lastKnownSeqRef.current = 0;
      setInitialStateReady(false);
      setInningsList([]);
      setRecentBalls([]);
      setScorecard(null);
      setSelectedInningsNumber(null);
      setCommentaryItems([]);
      setCommentaryPage(1);
      setCommentaryTotalPages(1);
    }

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

  // Track online/offline state and automatically re-sync missed balls when reconnected
  useEffect(() => {
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => {
      setIsOffline(false);
      setOfflineCachedAt(null);
      const matchId = activeMatchIdRef.current;
      if (matchId) {
        void fetchMatchState(matchId).then((res) => {
          if (activeMatchIdRef.current !== matchId || !res) return;
          if (res.seqs.length > 0) markSequencesSeen(res.seqs);
          if (res.maxSeq > 0) setLastSequence(res.maxSeq);
        });
        void fetchCommentary(matchId, 1, false);
      }
    };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [fetchMatchState, fetchCommentary, markSequencesSeen, setLastSequence]);

  // Persist live scorecard snapshot to IndexedDB for offline PWA viewing
  useEffect(() => {
    if (!selectedMatchId || (!scorecard && inningsList.length === 0)) return;
    const savedAt = new Date().toISOString();
    void saveOfflineScorecard({
      matchId: selectedMatchId,
      scorecard,
      inningsList,
      recentBalls: recentBalls.slice(-30),
      lastSequence: lastKnownSeqRef.current,
      savedAt,
    });
  }, [selectedMatchId, scorecard, inningsList, recentBalls]);

  // Hydrate cached scorecard from IndexedDB when offline
  useEffect(() => {
    if (!selectedMatchId || !isOffline) return;
    let active = true;
    void loadOfflineScorecard(selectedMatchId).then((cached) => {
      if (!active || !cached) return;
      if (cached.inningsList.length > 0) setInningsList(cached.inningsList);
      if (cached.scorecard) setScorecard(cached.scorecard);
      if (cached.recentBalls.length > 0) setRecentBalls(cached.recentBalls);
      if (cached.lastSequence > 0) lastKnownSeqRef.current = cached.lastSequence;
      setOfflineCachedAt(cached.savedAt);
    });
    return () => {
      active = false;
    };
  }, [selectedMatchId, isOffline]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await api.post("/auth/logout");
      clearClientTokenCookie();
      showSuccess("Logged out successfully.");
      navigate("/login", { replace: true });
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to logout."));
    } finally {
      setLoggingOut(false);
    }
  };

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (statusTab !== "all" && m.status !== statusTab) return false;
      if (!q) return true;
      const inTitle = m.title.toLowerCase().includes(q);
      const inVenue = m.venue.toLowerCase().includes(q);
      const inTeams = m.teams.some(
        (t) =>
          t.name.toLowerCase().includes(q) || t.shortName.toLowerCase().includes(q),
      );
      return inTitle || inVenue || inTeams;
    });
  }, [matches, statusTab, searchQuery]);

  // Load prediction leaderboard for the selected match (used in right rail & Leaderboard tab)
  useEffect(() => {
    if (!selectedMatchId || !user) {
      setLeaderboard([]);
      return;
    }
    let active = true;
    api
      .get<{ leaderboard: FanLeaderboardEntry[] }>(
        `/predictions/leaderboard?matchId=${encodeURIComponent(selectedMatchId)}&limit=15`,
      )
      .then(({ data }) => {
        if (active) setLeaderboard(data.leaderboard);
      })
      .catch(() => {
        if (active) setLeaderboard([]);
      });
    return () => {
      active = false;
    };
  }, [selectedMatchId, user, predictionsRefreshTick]);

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

  const teamA = selectedMatch?.teams[0] ?? null;
  const teamB = selectedMatch?.teams[1] ?? null;
  const matchResult = selectedMatch?.result ?? scorecard?.match.result ?? null;
  const winProb = computeWinProbability(
    currentInnings,
    inningsList,
    teamA?.id,
    teamB?.id,
    selectedMatch?.status ?? "upcoming",
    matchResult,
  );

  return (
    <div className="min-h-screen w-full bg-[#F1F5FB] flex">
      <FanSidebar
        activeTab={centreTab}
        onSelectTab={setCentreTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        isAdmin={user.role === "admin"}
        loggingOut={loggingOut}
        onLogout={() => void handleLogout()}
        userName={user.name}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <FanHeader
          liveCount={liveCount}
          matchStatus={selectedMatch?.status}
          wsConnected={wsStatus === "connected"}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          matchesLoading={matchesLoading}
          onRefreshMatches={() => void fetchMatches()}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          userName={user.name}
          onOpenProfile={() => setCentreTab("profile")}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-5">
          {centreTab === "profile" ? (
            <FanProfileView
              user={user}
              loggingOut={loggingOut}
              onLogout={() => void handleLogout()}
            />
          ) : matchesLoading && matches.length === 0 ? (
            <div className="flex justify-center rounded-2xl border border-[#E2E8F0] bg-white py-20">
              <Loader size="md" text="Loading matches..." />
            </div>
          ) : !routeMatchId ? (
            <FanMatchesGrid
              matches={filteredMatches}
              statusTab={statusTab}
              onStatusChange={setStatusTab}
              onOpenMatch={(id) => {
                navigate(
                  centreTab === "commentary"
                    ? `/dashboard/match/${id}`
                    : `/dashboard/match/${id}/${centreTab}`,
                );
              }}
              heading={
                centreTab === "commentary"
                  ? "Matches"
                  : centreTab === "predictions"
                    ? "Select a Match for Predictions & Leaderboard"
                    : centreTab === "chat"
                      ? "Select a Match for Fan Chat"
                      : "Select a Match to Ask AI"
              }
              subheading={
                centreTab === "commentary"
                  ? "Click any match card to open its dedicated live centre."
                  : "Pick any match below to open that section."
              }
            />
          ) : !selectedMatch ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white px-6 py-16 text-center">
              <Radio className="mx-auto h-8 w-8 text-[#94A3B8]" strokeWidth={1.75} />
              <h2 className="mt-3 text-base font-extrabold text-[#111827]">Match not found</h2>
              <p className="mt-1 text-sm text-[#64748B]">
                This match may have been removed or is unavailable.
              </p>
              <button
                type="button"
                onClick={() => navigate("/dashboard")}
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#111827] px-4 text-xs font-bold text-white hover:bg-[#1F2937] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.25} />
                Back to Matches
              </button>
            </div>
          ) : (
            <div
              className={
                centreTab === "commentary"
                  ? "grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_310px]"
                  : "flex h-[calc(100vh-104px)] w-full flex-col overflow-hidden"
              }
            >
              <div
                className={
                  centreTab === "commentary"
                    ? "min-w-0 space-y-4"
                    : "flex min-w-0 flex-1 flex-col space-y-4"
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigate("/dashboard")}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#334155] hover:border-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.25} />
                    All Matches
                  </button>

                  {centreTab !== "commentary" && (
                    <div className="min-w-0 flex-1">
                      <FanMatchHero
                        match={selectedMatch}
                        inningsList={inningsList}
                        currentInnings={currentInnings}
                        matchResult={matchResult}
                        latestBall={
                          filteredRecentBalls.length > 0
                            ? filteredRecentBalls.reduce((max, b) =>
                                b.sequence > max.sequence ? b : max,
                              )
                            : null
                        }
                        onSelectInnings={setSelectedInningsNumber}
                        compact
                        onExpand={() => setCentreTab("commentary")}
                      />
                    </div>
                  )}

                  {centreTab !== "commentary" && (
                    <span className="hidden shrink-0 text-[11px] font-bold uppercase tracking-wider text-[#64748B] sm:inline">
                      {centreTab === "predictions"
                        ? "Predictions & Leaderboard"
                        : centreTab === "chat"
                          ? "Fan Chat"
                          : "Ask the Match"}
                    </span>
                  )}
                </div>

                {isOffline && (
                  <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F59E0B] bg-[#FFFBEB] px-3.5 py-2 text-xs font-bold text-[#92400E]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <WifiOff className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} />
                      Offline mode — showing cached scorecard
                    </span>
                    {offlineCachedAt && (
                      <span className="text-[11px] font-semibold tabular-nums">
                        Saved {new Date(offlineCachedAt).toLocaleTimeString()} · will auto-sync on reconnect
                      </span>
                    )}
                  </div>
                )}

                {centreTab === "commentary" && (
                  <FanMatchHero
                    match={selectedMatch}
                    inningsList={inningsList}
                    currentInnings={currentInnings}
                    matchResult={matchResult}
                    latestBall={
                      filteredRecentBalls.length > 0
                        ? filteredRecentBalls.reduce((max, b) =>
                            b.sequence > max.sequence ? b : max,
                          )
                        : null
                    }
                    onSelectInnings={setSelectedInningsNumber}
                    onExpand={() => setCentreTab("commentary")}
                  />
                )}

                {loadingMatchState ? (
                  <div className="flex justify-center rounded-2xl border border-[#E2E8F0] bg-white py-16">
                    <Loader size="md" text="Loading live scorecard..." />
                  </div>
                ) : centreTab === "predictions" ? (
                  <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
                    <PredictionPanel
                      matchId={selectedMatch.id}
                      matchTitle={selectedMatch.title}
                      matchStatus={selectedMatch.status}
                      inningsNumber={currentInnings?.inningsNumber ?? null}
                      refreshSignal={predictionsRefreshTick}
                      currentUserId={user.id}
                      leaderboard={leaderboard}
                      onPredictionSubmitted={() => setPredictionsRefreshTick((n) => n + 1)}
                    />
                  </div>
                ) : centreTab === "chat" ? (
                  <div className="flex min-h-0 flex-1 flex-col">
                    <LiveChatPanel
                      matchId={selectedMatch.id}
                      messages={chatMessages}
                      loading={loadingChat}
                      currentUserId={user.id}
                      onMessageAccepted={handleChatAccepted}
                    />
                  </div>
                ) : centreTab === "ask" ? (
                  <div className="flex min-h-0 flex-1 flex-col">
                    {geminiAskEnabled ? (
                      <AskMatchPanel matchId={selectedMatch.id} />
                    ) : (
                      <div className="flex flex-1 items-center justify-center rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center">
                        <div>
                          <p className="text-sm font-extrabold text-[#111827]">
                            Ask the Match AI Disabled
                          </p>
                          <p className="mt-1 text-xs font-medium text-[#64748B]">
                            Ask the Match AI is currently turned off by an administrator.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <FanLiveMatchPage
                    aiEnabled={geminiSummaryEnabled}
                    match={selectedMatch}
                    currentInnings={currentInnings}
                    scorecardInnings={currentScorecardInnings}
                    recentBalls={filteredRecentBalls}
                    totalBallsInMatch={totalBallsInMatch}
                    loadingAllBalls={loadingAllBalls}
                    onLoadAllBalls={() => void handleLoadAllBalls()}
                    playerName={playerName}
                    commentaryItems={commentaryItems}
                    loadingCommentary={loadingCommentary}
                    hasMoreCommentary={commentaryPage < commentaryTotalPages}
                    loadingMoreCommentary={loadingMoreCommentary}
                    onLoadMoreCommentary={() => {
                      if (selectedMatchId) {
                        void fetchCommentary(selectedMatchId, commentaryPage + 1, true);
                      }
                    }}
                    scorecardModalOpen={scorecardModalOpen}
                    onOpenScorecardModal={() => setScorecardModalOpen(true)}
                    onCloseScorecardModal={() => setScorecardModalOpen(false)}
                    summaryModalOpen={summaryModalOpen}
                    onOpenSummaryModal={() => setSummaryModalOpen(true)}
                    onCloseSummaryModal={() => setSummaryModalOpen(false)}
                    voicePlayer={
                      !elevenLabsVoiceEnabled ? (
                        <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-xs font-semibold text-[#64748B]">
                          Voice commentary is currently disabled by admin.
                        </div>
                      ) : selectedMatch.status === "live" ||
                        (selectedMatch.status === "completed" && voice.enabled) ? (
                        <VoiceCommentaryPlayer
                          supported={voice.supported}
                          enabled={voice.enabled}
                          status={voice.status}
                          paused={voice.paused}
                          muted={voice.muted}
                          mode={voice.mode}
                          rate={voice.rate}
                          volume={voice.volume}
                          currentEngine={voice.currentEngine}
                          voiceURI={voice.voiceURI}
                          voices={voice.voices}
                          currentItem={voice.currentItem}
                          onEnable={voice.enable}
                          onDisable={voice.disable}
                          onTogglePause={voice.togglePause}
                          onToggleMute={voice.toggleMute}
                          onSkip={voice.skip}
                          onModeChange={voice.setMode}
                          onRateChange={voice.setRate}
                          onVolumeChange={voice.setVolume}
                          onVoiceChange={voice.setVoiceURI}
                        />
                      ) : null
                    }
                  />
                )}
              </div>

              {centreTab === "commentary" && (
                <FanRightRail
                  matchId={selectedMatch.id}
                  matchStatus={selectedMatch.status}
                  teamAName={teamA?.name ?? "Team A"}
                  teamBName={teamB?.name ?? "Team B"}
                  teamAPct={winProb.teamAPct}
                  teamBPct={winProb.teamBPct}
                  inningsNumber={currentInnings?.inningsNumber ?? null}
                  currentOvers={currentInnings?.overs ?? null}
                  predictionsRefreshTick={predictionsRefreshTick}
                  leaderboard={leaderboard}
                  chatMessages={chatMessages}
                  onNavigateTab={setCentreTab}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
