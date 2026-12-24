import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  BarChart3,
  MessageCircle,
  Send,
  Sparkles,
  Target,
  Trophy,
  User as UserIcon,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api, getApiErrorMessage } from "../../api/client.ts";
import { useMessage } from "../../context/MessageContext.tsx";
import type { ChatMessageItem } from "../admin/live/useMatchWebSocket.ts";
import type { LiveInnings, MatchResult } from "../admin/live/types.ts";

export interface FanLeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  scoredCount: number;
  exactHits: number;
  adjacentHits: number;
}

type PredictionBucket = "0-5" | "6-10" | "11+";

interface QuickPredictionState {
  matchStatus?: "upcoming" | "live" | "completed";
  inningsNumber: number | null;
  inningsStatus: "in_progress" | "completed" | null;
  nextPredictableOver: number | null;
  currentOverStarted: boolean;
  predictions: {
    id: string;
    inningsNumber: number;
    over: number;
    bucket: PredictionBucket;
    status: "open" | "locked" | "scored";
  }[];
}

export function computeWinProbability(
  currentInnings: LiveInnings | null,
  inningsList: LiveInnings[],
  teamAId: string | undefined,
  teamBId: string | undefined,
  matchStatus: string,
  result: MatchResult | null,
): { teamAPct: number; teamBPct: number } {
  if (matchStatus === "completed" && result?.winnerTeamId && teamAId && teamBId) {
    if (result.winnerTeamId === teamAId) return { teamAPct: 100, teamBPct: 0 };
    if (result.winnerTeamId === teamBId) return { teamAPct: 0, teamBPct: 100 };
    return { teamAPct: 50, teamBPct: 50 };
  }

  if (!currentInnings || !teamAId || !teamBId || inningsList.length === 0) {
    return { teamAPct: 50, teamBPct: 50 };
  }

  const batTeamId =
    typeof currentInnings.battingTeam === "string"
      ? currentInnings.battingTeam
      : currentInnings.battingTeam._id;

  let battingWinPct = 50;

  if (currentInnings.target !== null && currentInnings.maxOvers) {
    const runsNeeded = Math.max(0, currentInnings.target - currentInnings.totalRuns);
    const ballsLeft = Math.max(0, currentInnings.maxOvers * 6 - currentInnings.legalBalls);
    const wicketsLeft = Math.max(0, 10 - currentInnings.wickets);

    if (runsNeeded === 0) {
      battingWinPct = 100;
    } else if (ballsLeft === 0 || wicketsLeft === 0) {
      battingWinPct = 0;
    } else {
      const rrr = (runsNeeded / ballsLeft) * 6;
      const crr = Math.max(4, currentInnings.runRate);
      const rateFactor = (crr - rrr) * 6.5;
      const wicketFactor = (wicketsLeft - 5) * 4.5;
      battingWinPct = Math.round(Math.min(96, Math.max(4, 50 + rateFactor + wicketFactor)));
    }
  } else {
    const wicketsLeft = Math.max(0, 10 - currentInnings.wickets);
    const crr = currentInnings.runRate;
    const parRate = currentInnings.maxOvers && currentInnings.maxOvers <= 20 ? 8 : 5.5;
    const rateFactor = (crr - parRate) * 4;
    const wicketFactor = (wicketsLeft - 7) * 3;
    battingWinPct = Math.round(Math.min(82, Math.max(18, 50 + rateFactor + wicketFactor)));
  }

  if (batTeamId === teamAId) {
    return { teamAPct: battingWinPct, teamBPct: 100 - battingWinPct };
  }
  return { teamAPct: 100 - battingWinPct, teamBPct: battingWinPct };
}

export function WinProbabilityCard({
  teamAName,
  teamBName,
  teamAPct,
  teamBPct,
}: {
  teamAName: string;
  teamBName: string;
  teamAPct: number;
  teamBPct: number;
}) {
  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
      <div className="flex items-center gap-2">
        <BarChart3 className="h-4 w-4 text-[#16A34A]" strokeWidth={2.5} />
        <h3 className="text-sm font-extrabold text-[#111827]">Win Probability</h3>
      </div>

      <div className="mt-3 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-[#475569]">{teamAName}</p>
          <p className="text-2xl font-extrabold tracking-tight text-[#111827] tabular-nums">
            {teamAPct}%
          </p>
        </div>
        <div className="min-w-0 text-right">
          <p className="truncate text-xs font-bold text-[#475569]">{teamBName}</p>
          <p className="text-2xl font-extrabold tracking-tight text-[#111827] tabular-nums">
            {teamBPct}%
          </p>
        </div>
      </div>

      <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
        <div
          className="h-full bg-[#2563EB] transition-all duration-500"
          style={{ width: `${teamAPct}%` }}
        />
        <div
          className="h-full bg-[#F59E0B] transition-all duration-500"
          style={{ width: `${teamBPct}%` }}
        />
      </div>
    </section>
  );
}

const BUCKET_OPTIONS: { value: PredictionBucket; label: string }[] = [
  { value: "0-5", label: "0–5" },
  { value: "6-10", label: "6–10" },
  { value: "11+", label: "11+" },
];

export function QuickPredictionCard({
  matchId,
  inningsNumber,
  currentOvers,
  refreshSignal,
}: {
  matchId: string;
  inningsNumber: number | null;
  currentOvers?: string | null | undefined;
  refreshSignal: number;
}) {
  const [predState, setPredState] = useState<QuickPredictionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState<PredictionBucket | null>(null);
  const [loadError, setLoadError] = useState(false);
  const reqIdRef = useRef(0);
  const { showError, showSuccess } = useMessage();

  const load = useCallback(
    async (showSpinner = false) => {
      const reqId = ++reqIdRef.current;
      if (showSpinner) setLoading(true);
      try {
        const innParam = inningsNumber ? `?inningsNumber=${inningsNumber}` : "";
        const { data } = await api.get<QuickPredictionState>(
          `/matches/${matchId}/predictions${innParam}`,
        );
        if (reqId !== reqIdRef.current) return;
        setPredState(data);
        setLoadError(false);
      } catch {
        if (reqId !== reqIdRef.current) return;
        setLoadError(true);
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
    },
    [matchId, inningsNumber],
  );

  // Reset state immediately when switching matches so old picks never flash
  useEffect(() => {
    setPredState(null);
    setLoadError(false);
    void load(true);
  }, [matchId, load]);

  // Silent background refresh on over/prediction WebSocket events
  useEffect(() => {
    if (refreshSignal === 0) return;
    void load(false);
  }, [refreshSignal, load]);

  const targetOver = predState?.nextPredictableOver ?? null;
  const targetInnings = predState?.inningsNumber ?? inningsNumber;
  const existing =
    targetOver !== null && targetInnings !== null
      ? predState?.predictions.find(
          (p) => p.over === targetOver && p.inningsNumber === targetInnings,
        ) ?? null
      : null;

  // Backend already advances `nextPredictableOver` to the next unstarted over when the current over is underway.
  const canPredict =
    !loading &&
    predState?.matchStatus === "live" &&
    predState?.inningsStatus === "in_progress" &&
    targetOver !== null &&
    targetInnings !== null &&
    !existing;

  const submitBucket = async (bucket: PredictionBucket) => {
    if (!canPredict || targetOver === null || targetInnings === null || submitting) return;
    setSubmitting(bucket);
    try {
      const { data } = await api.post<{
        prediction: QuickPredictionState["predictions"][number];
      }>(`/matches/${matchId}/predictions`, {
        inningsNumber: targetInnings,
        over: targetOver,
        bucket,
      });
      // Immediately reflect the server-confirmed prediction (zero optimistic risk, zero extra wait)
      setPredState((prev) =>
        prev
          ? {
              ...prev,
              predictions: [data.prediction, ...prev.predictions.filter((p) => p.id !== data.prediction.id)],
            }
          : prev,
      );
      showSuccess(`Predicted ${bucket} runs for Over ${targetOver + 1}!`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not submit prediction."));
      // Re-sync immediately (e.g., if Over N just started 100ms before click)
      await load(false);
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Target className="h-4 w-4 shrink-0 text-[#2563EB]" strokeWidth={2.25} />
          <h3 className="truncate text-sm font-extrabold text-[#111827]">
            Prediction for Next Over
          </h3>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
            loading
              ? "bg-[#F1F5F9] text-[#64748B]"
              : canPredict
                ? "bg-[#DCFCE7] text-[#15803D]"
                : existing
                  ? "bg-[#DBEAFE] text-[#1D4ED8]"
                  : "bg-[#F1F5F9] text-[#64748B]"
          }`}
        >
          {loading ? "..." : canPredict ? "Open" : existing ? "Saved" : "Closed"}
        </span>
      </div>

      {loading ? (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[54px] animate-pulse rounded-xl bg-[#F1F5F9]" />
          ))}
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {BUCKET_OPTIONS.map((opt) => {
            const isPicked = existing?.bucket === opt.value;
            const isSending = submitting === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={!canPredict || submitting !== null}
                onClick={() => void submitBucket(opt.value)}
                className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition-colors ${
                  isPicked
                    ? "border-[#2563EB] bg-[#2563EB] text-white"
                    : canPredict && submitting === null
                      ? "border-[#E2E8F0] bg-[#F8FAFC] text-[#111827] hover:border-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
                      : "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] cursor-not-allowed opacity-80"
                }`}
              >
                <span className="text-sm font-extrabold tabular-nums">
                  {isSending ? "..." : opt.label}
                </span>
                <span
                  className={`text-[10px] font-semibold ${
                    isPicked ? "text-[#DBEAFE]" : "text-[#64748B]"
                  }`}
                >
                  Runs
                </span>
              </button>
            );
          })}
        </div>
      )}

      <p className="mt-2.5 text-[11px] font-medium text-[#64748B] tabular-nums">
        {loadError
          ? "Could not sync predictions. Retrying on next ball."
          : loading
            ? "Checking next open over..."
            : existing && targetOver !== null
              ? `Your pick for Over ${targetOver + 1}: ${existing.bucket} runs.`
              : canPredict && targetOver !== null
                ? `${currentOvers ? `Now ${currentOvers} ov · ` : ""}Pick Over ${targetOver + 1} before it starts.`
                : "Waiting for next open over."}
      </p>
    </section>
  );
}

const RANK_BADGE = [
  "bg-[#FEF3C7] text-[#B45309]",
  "bg-[#E2E8F0] text-[#475569]",
  "bg-[#FFEDD5] text-[#C2410C]",
];

export function LeaderboardPreviewCard({
  entries,
  onSeeAll,
}: {
  entries: FanLeaderboardEntry[];
  onSeeAll: () => void;
}) {
  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-[#F59E0B]" strokeWidth={2.25} />
          <h3 className="text-sm font-extrabold text-[#111827]">Leaderboard</h3>
        </div>
        <button
          type="button"
          onClick={onSeeAll}
          className="text-xs font-bold text-[#2563EB] hover:underline cursor-pointer"
        >
          See All →
        </button>
      </div>

      {entries.length === 0 ? (
        <p className="mt-3 text-xs font-medium text-[#64748B]">
          No scored predictions yet for this match.
        </p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {entries.slice(0, 3).map((entry, idx) => (
            <li key={entry.userId} className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums ${
                    RANK_BADGE[idx] ?? "bg-[#F1F5F9] text-[#475569]"
                  }`}
                >
                  {entry.rank}
                </span>
                <span className="truncate text-xs font-bold text-[#111827]">{entry.name}</span>
              </div>
              <span className="shrink-0 text-xs font-extrabold text-[#111827] tabular-nums">
                {entry.totalPoints} pts
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const AVATAR_COLORS = ["bg-[#2563EB]", "bg-[#7C3AED]", "bg-[#16A34A]", "bg-[#D97706]"];

export function FanChatPreviewCard({
  messages,
  onSeeAll,
}: {
  messages: ChatMessageItem[];
  onSeeAll: () => void;
}) {
  const recent = messages.slice(-3);
  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-[#2563EB]" strokeWidth={2.25} />
          <h3 className="text-sm font-extrabold text-[#111827]">Fan Chat</h3>
        </div>
        <button
          type="button"
          onClick={onSeeAll}
          className="text-xs font-bold text-[#2563EB] hover:underline cursor-pointer"
        >
          See All →
        </button>
      </div>

      {recent.length === 0 ? (
        <p className="mt-3 text-xs font-medium text-[#64748B]">
          No messages yet. Start the conversation!
        </p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {recent.map((msg, idx) => (
            <li key={msg.id} className="flex items-start gap-2.5">
              <span
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-white ${
                  AVATAR_COLORS[idx % AVATAR_COLORS.length]
                }`}
              >
                {(msg.userName || "F").charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[11px] font-extrabold text-[#111827]">
                    {msg.userName}
                  </p>
                  <span className="shrink-0 text-[10px] font-medium text-[#94A3B8] tabular-nums">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="truncate text-xs text-[#475569]">{msg.message}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function QuickAskMatchCard({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { showError } = useMessage();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || loading) return;
    setLoading(true);
    try {
      const { data } = await api.post<{ answer: string }>(`/matches/${matchId}/ask`, {
        question: q,
      });
      setAnswer(data.answer);
      setQuestion("");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to get answer."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#DDD6FE] bg-[#F5F3FF] p-4">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-[#7C3AED]" strokeWidth={2.25} />
        <h3 className="text-sm font-extrabold text-[#4C1D95]">Ask the Match</h3>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-2.5 flex items-center gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about the current match..."
          className="h-9 min-w-0 flex-1 rounded-lg border border-[#DDD6FE] bg-white px-3 text-xs font-medium text-[#111827] placeholder:text-[#94A3B8] focus:border-[#7C3AED] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Ask"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" strokeWidth={2.25} />
        </button>
      </form>

      {loading && (
        <p className="mt-2 text-[11px] font-semibold text-[#6D28D9]">Checking live match stats...</p>
      )}
      {answer && !loading && (
        <p className="mt-2.5 rounded-lg border border-[#DDD6FE] bg-white p-2.5 text-xs leading-relaxed text-[#334155]">
          {answer}
        </p>
      )}
    </section>
  );
}

export function LeaderboardFullView({
  entries,
  currentUserId,
  matchTitle,
}: {
  entries: FanLeaderboardEntry[];
  currentUserId: string;
  matchTitle: string;
}) {
  return (
    <section className="flex-1 rounded-2xl border border-[#E2E8F0] bg-white p-5">
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
        <div>
          <h2 className="text-base font-extrabold text-[#111827]">Prediction Leaderboard</h2>
          <p className="text-xs font-medium text-[#64748B]">{matchTitle}</p>
        </div>
        <Trophy className="h-5 w-5 text-[#F59E0B]" strokeWidth={2.25} />
      </div>

      {entries.length === 0 ? (
        <p className="py-10 text-center text-sm font-medium text-[#64748B]">
          No scored predictions yet for this match.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                <th className="py-2.5 pr-4">Rank</th>
                <th className="py-2.5 pr-4">Fan</th>
                <th className="py-2.5 pr-4 text-right">Exact</th>
                <th className="py-2.5 pr-4 text-right">Scored</th>
                <th className="py-2.5 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {entries.map((e, idx) => (
                <tr
                  key={e.userId}
                  className={e.userId === currentUserId ? "bg-[#EFF6FF]" : ""}
                >
                  <td className="py-3 pr-4">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold tabular-nums ${
                        RANK_BADGE[idx] ?? "bg-[#F1F5F9] text-[#475569]"
                      }`}
                    >
                      {e.rank}
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-bold text-[#111827]">
                    {e.name}
                    {e.userId === currentUserId && (
                      <span className="ml-2 rounded bg-[#DBEAFE] px-1.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                        You
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-right text-[#475569] tabular-nums">
                    {e.exactHits}
                  </td>
                  <td className="py-3 pr-4 text-right text-[#475569] tabular-nums">
                    {e.scoredCount}
                  </td>
                  <td className="py-3 text-right font-extrabold text-[#111827] tabular-nums">
                    {e.totalPoints}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function FanProfileView({
  user,
  loggingOut,
  onLogout,
}: {
  user: { id: string; name: string; email: string; role: "fan" | "admin" };
  loggingOut: boolean;
  onLogout: () => void;
}) {
  return (
    <section className="max-w-xl rounded-2xl border border-[#E2E8F0] bg-white p-6">
      <div className="flex items-center gap-4">
        <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#2563EB] text-xl font-extrabold text-white">
          {user.name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-extrabold text-[#111827]">{user.name}</h2>
          <p className="truncate text-sm text-[#64748B]">{user.email}</p>
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            <UserIcon className="h-3 w-3" strokeWidth={2.25} />
            {user.role}
          </span>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3 border-t border-[#E2E8F0] pt-5">
        {user.role === "admin" && (
          <Link
            to="/admin"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-4 text-xs font-bold text-[#1D4ED8] hover:bg-[#DBEAFE]"
          >
            <ShieldCheck className="h-4 w-4" strokeWidth={2.25} />
            Open Admin Panel
          </Link>
        )}
        <button
          type="button"
          onClick={onLogout}
          disabled={loggingOut}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-4 text-xs font-bold text-white hover:bg-[#1F2937] disabled:opacity-60 cursor-pointer"
        >
          <LogOut className="h-4 w-4" strokeWidth={2} />
          {loggingOut ? "Logging out..." : "Logout"}
        </button>
      </div>
    </section>
  );
}
