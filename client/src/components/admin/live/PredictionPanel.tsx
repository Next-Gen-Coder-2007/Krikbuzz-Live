import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Lock, Target, Trophy } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";

type PredictionBucket = "0-5" | "6-10" | "11+";

interface PredictionRecord {
  id: string;
  matchId: string;
  inningsNumber: number;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number;
  status: "open" | "locked" | "scored";
  createdAt: string;
}

interface PredictionStateResponse {
  matchId: string;
  matchStatus?: "upcoming" | "live" | "completed";
  inningsNumber: number | null;
  inningsStatus: "in_progress" | "completed" | null;
  nextPredictableOver: number | null;
  currentOverStarted: boolean;
  totalUserPoints: number;
  predictions: PredictionRecord[];
}

interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  scoredCount: number;
  exactHits: number;
  adjacentHits: number;
}

interface PredictionPanelProps {
  matchId: string;
  matchTitle: string;
  matchStatus?: "upcoming" | "live" | "completed";
  inningsNumber: number | null;
  refreshSignal: number;
  currentUserId: string;
  leaderboard?: LeaderboardEntry[];
  onPredictionSubmitted?: () => void;
}

const BUCKET_OPTIONS: { value: PredictionBucket; label: string; hint: string }[] = [
  { value: "0-5", label: "0–5 runs", hint: "Tight over" },
  { value: "6-10", label: "6–10 runs", hint: "Balanced over" },
  { value: "11+", label: "11+ runs", hint: "Big over" },
];

export default function PredictionPanel({
  matchId,
  matchTitle,
  matchStatus,
  inningsNumber,
  refreshSignal,
  currentUserId,
  leaderboard: externalLeaderboard,
  onPredictionSubmitted,
}: PredictionPanelProps) {
  const [state, setState] = useState<PredictionStateResponse | null>(null);
  const [internalLeaderboard, setInternalLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>("6-10");
  const [submitting, setSubmitting] = useState(false);
  const reqIdRef = useRef(0);
  const { showError, showSuccess } = useMessage();

  const leaderboard = externalLeaderboard ?? internalLeaderboard;
  const usesExternalLeaderboard = externalLeaderboard !== undefined;

  const fetchData = useCallback(
    async (showSpinner = false) => {
      const reqId = ++reqIdRef.current;
      if (showSpinner) setLoading(true);
      try {
        const innParam = inningsNumber ? `?inningsNumber=${inningsNumber}` : "";
        if (usesExternalLeaderboard) {
          const predRes = await api.get<PredictionStateResponse>(
            `/matches/${matchId}/predictions${innParam}`,
          );
          if (reqId !== reqIdRef.current) return;
          setState(predRes.data);
        } else {
          const [predRes, lbRes] = await Promise.all([
            api.get<PredictionStateResponse>(`/matches/${matchId}/predictions${innParam}`),
            api.get<{ leaderboard: LeaderboardEntry[] }>(
              `/predictions/leaderboard?matchId=${encodeURIComponent(matchId)}&limit=10`,
            ),
          ]);
          if (reqId !== reqIdRef.current) return;
          setState(predRes.data);
          setInternalLeaderboard(lbRes.data.leaderboard);
        }
      } catch {
        // Non-blocking: never disrupt live scoreboard
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
    },
    [matchId, inningsNumber, usesExternalLeaderboard],
  );

  // Reset immediately on match switch so stale data from a previous match never flashes
  useEffect(() => {
    setState(null);
    void fetchData(true);
  }, [matchId, fetchData]);

  // Silent background refresh on over/prediction WebSocket events
  useEffect(() => {
    if (refreshSignal === 0) return;
    void fetchData(false);
  }, [refreshSignal, fetchData]);

  const targetOver = state?.nextPredictableOver ?? null;
  const targetInnings = state?.inningsNumber ?? inningsNumber;

  const existingForTarget =
    targetOver !== null && targetInnings !== null
      ? state?.predictions.find(
          (p) => p.inningsNumber === targetInnings && p.over === targetOver,
        ) ?? null
      : null;

  // Live prop `matchStatus === "completed"` immediately locks the UI even before the next GET resolves
  const effectiveMatchStatus =
    matchStatus === "completed" ? "completed" : (state?.matchStatus ?? matchStatus);
  const isOpen =
    effectiveMatchStatus === "live" &&
    state?.inningsStatus === "in_progress" &&
    targetOver !== null &&
    !existingForTarget;

  const handleSubmit = async () => {
    if (!isOpen || targetOver === null || targetInnings === null || submitting) return;
    setSubmitting(true);
    try {
      const { data } = await api.post<{ prediction: PredictionRecord }>(
        `/matches/${matchId}/predictions`,
        {
          inningsNumber: targetInnings,
          over: targetOver,
          bucket: selectedBucket,
        },
      );
      // Reflect the server-confirmed prediction immediately without waiting for a second GET
      setState((prev) =>
        prev
          ? {
              ...prev,
              predictions: [
                data.prediction,
                ...prev.predictions.filter((p) => p.id !== data.prediction.id),
              ],
            }
          : prev,
      );
      showSuccess(`Prediction saved for Over ${targetOver + 1}: ${selectedBucket} runs.`);
      onPredictionSubmitted?.();
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to submit prediction."));
      await fetchData(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Over predictions and leaderboard"
      className="grid grid-cols-1 gap-6 lg:grid-cols-12"
    >
      <div className="lg:col-span-7 overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#111827] text-white">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#93C5FD]">
              <Target className="h-4 w-4" strokeWidth={2.25} />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold tracking-tight text-white">
                Predict the next over
              </h3>
              <p className="truncate text-[11px] font-medium text-[#94A3B8]">
                {matchTitle}
                {targetOver !== null
                  ? ` · Next unstarted: Over ${targetOver + 1}`
                  : effectiveMatchStatus === "completed"
                    ? " · Match completed"
                    : ""}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
              isOpen
                ? "border-[#10B981]/40 bg-[#10B981]/15 text-[#6EE7B7]"
                : "border-white/15 bg-white/10 text-[#CBD5E1]"
            }`}
          >
            {!isOpen && <Lock className="h-3 w-3" strokeWidth={2.25} />}
            {isOpen
              ? "Open"
              : existingForTarget
                ? "Submitted"
                : effectiveMatchStatus === "completed"
                  ? "Match Ended"
                  : effectiveMatchStatus === "upcoming"
                    ? "Not Started"
                    : "Closed"}
          </span>
        </div>

        <div className="p-5 space-y-4">
          {loading && !state ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-white/10" />
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
            {BUCKET_OPTIONS.map((opt) => {
              const active = existingForTarget
                ? existingForTarget.bucket === opt.value
                : selectedBucket === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={!isOpen || submitting}
                  onClick={() => setSelectedBucket(opt.value)}
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                    active
                      ? "border-[#3B82F6] bg-[#1E3A5F]/50 text-white"
                      : "border-white/10 bg-[#181F2E] text-[#E2E8F0] hover:border-white/25"
                  } ${!isOpen ? "cursor-default opacity-85" : "cursor-pointer"}`}
                >
                  <div>
                    <p className="text-sm font-extrabold">{opt.label}</p>
                    <p className="text-[11px] font-medium text-[#94A3B8]">{opt.hint}</p>
                  </div>
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full border ${
                      active
                        ? "border-[#3B82F6] bg-[#3B82F6] text-white"
                        : "border-white/20"
                    }`}
                  >
                    {active && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
          )}

          <button
            type="button"
            disabled={!isOpen || submitting}
            onClick={() => void handleSubmit()}
            className="flex h-10 w-full items-center justify-center rounded-lg bg-[#2563EB] px-4 text-sm font-extrabold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#94A3B8] cursor-pointer"
          >
            {submitting
              ? "Submitting..."
              : existingForTarget
                ? `Prediction locked: ${existingForTarget.bucket} runs`
                : isOpen
                  ? `Submit Over ${(targetOver ?? 0) + 1} Prediction`
                  : effectiveMatchStatus === "completed"
                    ? "Predictions closed — match completed"
                    : effectiveMatchStatus === "upcoming"
                      ? "Predictions open once the match starts"
                      : "No upcoming over open"}
          </button>

          <p className="text-[11px] font-medium text-[#94A3B8]">
            Exact bucket: <strong className="text-white">10 pts</strong> · Adjacent bucket:{" "}
            <strong className="text-white">3 pts</strong> · Miss:{" "}
            <strong className="text-white">0 pts</strong> · Your match points:{" "}
            <strong className="text-[#FCD34D] tabular-nums">
              {state?.totalUserPoints ?? 0}
            </strong>
          </p>

          {state && state.predictions.length > 0 && (
            <div className="border-t border-white/10 pt-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                Your Recent Predictions
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {state.predictions.slice(0, 6).map((p) => (
                  <span
                    key={p.id}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold tabular-nums ${
                      p.status === "scored"
                        ? p.points === 10
                          ? "border-[#10B981]/40 bg-[#10B981]/15 text-[#6EE7B7]"
                          : p.points === 3
                            ? "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FCD34D]"
                            : "border-white/10 bg-white/5 text-[#94A3B8]"
                        : "border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#93C5FD]"
                    }`}
                  >
                    Ov {p.over + 1}: {p.bucket}
                    {p.status === "scored"
                      ? ` → ${p.actualRuns}r (+${p.points})`
                      : ` (${p.status})`}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="lg:col-span-5 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#D97706]" strokeWidth={2.25} />
            <h3 className="text-sm font-extrabold tracking-tight text-[#111827]">
              Prediction Leaderboard
            </h3>
          </div>
          <span className="text-[11px] font-bold text-[#64748B]">Top 10</span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <Trophy className="mx-auto h-7 w-7 text-[#94A3B8]" strokeWidth={1.75} />
            <p className="mt-2 text-sm font-bold text-[#334155]">No scored predictions yet</p>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Scores appear automatically once a predicted over finishes.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {leaderboard.map((row) => {
              const isMe = row.userId === currentUserId;
              return (
                <div
                  key={row.userId}
                  className={`flex items-center justify-between gap-3 px-5 py-3 text-xs ${
                    isMe ? "bg-[#EFF6FF]" : "bg-white"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums ${
                        row.rank === 1
                          ? "bg-[#FEF3C7] text-[#B45309]"
                          : "bg-[#F1F5F9] text-[#475569]"
                      }`}
                    >
                      {row.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#111827]">
                        {row.name}
                        {isMe ? " (You)" : ""}
                      </p>
                      <p className="text-[11px] text-[#64748B] tabular-nums">
                        {row.exactHits} exact · {row.adjacentHits} close · {row.scoredCount} overs
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold text-[#111827] tabular-nums">
                    {row.totalPoints} pts
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
