import { Activity, Award, FileSpreadsheet, Radio, Sparkles, Target } from "lucide-react";
import type { LiveBall, LiveInnings, ScorecardInnings } from "../admin/live/types.ts";

interface FanActivePlayersProps {
  matchStatus: "upcoming" | "live" | "completed";
  currentInnings: LiveInnings | null;
  scorecardInnings: ScorecardInnings | null;
  recentBalls: LiveBall[];
  playerName: (id: string | null) => string;
  onOpenScorecardModal: () => void;
  onOpenSummaryModal: () => void;
}

function getBallBadgeStyle(ball: LiveBall): string {
  if (ball.wicket.isWicket) return "bg-[#DC2626] text-white";
  if (ball.boundaryType === "six") return "bg-[#F59E0B] text-white";
  if (ball.boundaryType === "four") return "bg-[#16A34A] text-white";
  if (ball.extras.type === "wide" || ball.extras.type === "no_ball") {
    return "bg-[#7C3AED] text-white";
  }
  if (ball.totalRuns === 0) return "bg-[#64748B] text-white";
  return "bg-[#2563EB] text-white";
}

function getBallLabel(ball: LiveBall): string {
  if (ball.wicket.isWicket) return "W";
  if (ball.extras.type === "wide") return ball.extras.total > 1 ? `${ball.extras.total}wd` : "WD";
  if (ball.extras.type === "no_ball") return ball.totalRuns > 1 ? `${ball.totalRuns}nb` : "NB";
  if (ball.extras.type === "bye") return `${ball.extras.bye}b`;
  if (ball.extras.type === "leg_bye") return `${ball.extras.legBye}lb`;
  return String(ball.runsOffBat);
}

export default function FanActivePlayers({
  matchStatus,
  currentInnings,
  scorecardInnings,
  recentBalls,
  playerName,
  onOpenScorecardModal,
  onOpenSummaryModal,
}: FanActivePlayersProps) {
  const isInningsFinished =
    matchStatus === "completed" || currentInnings?.status === "completed";

  // Live mode: current batters & current bowler at the crease
  const activeBatters = [
    currentInnings?.currentStriker
      ? {
          id: currentInnings.currentStriker,
          isStriker: true,
          row:
            scorecardInnings?.batting.find(
              (b) => b.playerId === currentInnings.currentStriker,
            ) ?? null,
        }
      : null,
    currentInnings?.currentNonStriker
      ? {
          id: currentInnings.currentNonStriker,
          isStriker: false,
          row:
            scorecardInnings?.batting.find(
              (b) => b.playerId === currentInnings.currentNonStriker,
            ) ?? null,
        }
      : null,
  ].filter(Boolean) as {
    id: string;
    isStriker: boolean;
    row: ScorecardInnings["batting"][number] | null;
  }[];

  const activeBowlerId = currentInnings?.currentBowler ?? null;
  const activeBowlerRow = activeBowlerId
    ? scorecardInnings?.bowling.find((b) => b.playerId === activeBowlerId) ?? null
    : null;

  // Completed mode: show Top Batters & Top Bowlers instead of stale "Current" players
  const topBatters = [...(scorecardInnings?.batting ?? [])]
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 2);

  const topBowlers = [...(scorecardInnings?.bowling ?? [])]
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 2);

  const ballStrip = [...recentBalls].sort((a, b) => a.sequence - b.sequence).slice(-12);

  return (
    <div className="space-y-4">
      {currentInnings && isInningsFinished && (topBatters.length > 0 || topBowlers.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#D97706]" strokeWidth={2.25} />
                <h2 className="text-sm font-extrabold text-[#111827]">Top Batters</h2>
              </div>
              <span className="text-[11px] font-bold text-[#64748B]">Strike Rate</span>
            </div>
            <div className="mt-2 divide-y divide-[#F1F5F9]">
              {topBatters.map((b) => (
                <div key={b.playerId} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#111827]">{b.name}</p>
                    <p className="truncate text-[11px] text-[#64748B]">
                      {b.isOut ? b.dismissal : "Not out"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-5 tabular-nums">
                    <span className="text-sm font-extrabold text-[#111827]">
                      {b.runs}
                      {!b.isOut ? "*" : ""}{" "}
                      <span className="text-xs font-semibold text-[#64748B]">({b.balls})</span>
                    </span>
                    <span className="w-12 text-right text-xs font-bold text-[#334155]">
                      {b.strikeRate.toFixed(1)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#2563EB]" strokeWidth={2.25} />
                <h2 className="text-sm font-extrabold text-[#111827]">Top Bowlers</h2>
              </div>
              <div className="grid grid-cols-4 gap-3 text-right text-[10px] font-bold uppercase text-[#64748B]">
                <span>O</span>
                <span>R</span>
                <span>W</span>
                <span>Econ</span>
              </div>
            </div>
            <div className="mt-2 divide-y divide-[#F1F5F9]">
              {topBowlers.map((b) => (
                <div key={b.playerId} className="flex items-center justify-between gap-3 py-2.5">
                  <p className="truncate text-sm font-bold text-[#111827]">{b.name}</p>
                  <div className="grid shrink-0 grid-cols-4 gap-3 text-right text-xs font-bold text-[#111827] tabular-nums">
                    <span>{b.overs}</span>
                    <span>{b.runs}</span>
                    <span className="font-extrabold text-[#2563EB]">{b.wickets}</span>
                    <span>{b.economy.toFixed(2)}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {currentInnings && !isInningsFinished && matchStatus === "live" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#2563EB]" strokeWidth={2.25} />
                <h2 className="text-sm font-extrabold text-[#111827]">Current Batters</h2>
              </div>
              <span className="text-[11px] font-bold text-[#64748B]">Strike Rate</span>
            </div>
            <div className="mt-2.5 divide-y divide-[#F1F5F9]">
              {activeBatters.length === 0 ? (
                <p className="py-3 text-xs text-[#64748B]">Waiting for batters at the crease.</p>
              ) : (
                activeBatters.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                    <p className="truncate text-sm font-bold text-[#111827]">
                      {playerName(b.id)}
                      {b.isStriker && <span className="ml-1 text-[#2563EB]">*</span>}
                    </p>
                    <div className="flex shrink-0 items-center gap-5 tabular-nums">
                      <span className="text-sm font-extrabold text-[#111827]">
                        {b.row ? `${b.row.runs}*` : "0*"}{" "}
                        <span className="text-xs font-semibold text-[#64748B]">
                          ({b.row?.balls ?? 0})
                        </span>
                      </span>
                      <span className="w-12 text-right text-xs font-bold text-[#334155]">
                        {b.row ? b.row.strikeRate.toFixed(1) : "0.0"}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#7C3AED]" strokeWidth={2.25} />
                <h2 className="text-sm font-extrabold text-[#111827]">Current Bowler</h2>
              </div>
              <div className="grid grid-cols-5 gap-2 text-right text-[10px] font-bold uppercase text-[#64748B]">
                <span>O</span>
                <span>M</span>
                <span>R</span>
                <span>W</span>
                <span>Econ</span>
              </div>
            </div>
            {!activeBowlerId ? (
              <p className="py-5 text-xs text-[#64748B]">Waiting for next bowler.</p>
            ) : (
              <div className="mt-2.5 flex items-center justify-between gap-3 py-2.5">
                <p className="truncate text-sm font-bold text-[#111827]">
                  {playerName(activeBowlerId)}
                </p>
                <div className="grid shrink-0 grid-cols-5 gap-2 text-right text-xs font-bold text-[#111827] tabular-nums">
                  <span>{activeBowlerRow?.overs ?? "0.0"}</span>
                  <span>{activeBowlerRow?.maidens ?? 0}</span>
                  <span>{activeBowlerRow?.runs ?? 0}</span>
                  <span className="font-extrabold text-[#2563EB]">
                    {activeBowlerRow?.wickets ?? 0}
                  </span>
                  <span>{activeBowlerRow ? activeBowlerRow.economy.toFixed(2) : "0.00"}</span>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[#1E293B]" strokeWidth={2.25} />
            <h2 className="text-sm font-extrabold text-[#111827]">
              {isInningsFinished ? "Final Deliveries" : "Ball-by-Ball"}
            </h2>
            {currentInnings && (
              <span className="text-xs font-bold text-[#64748B] tabular-nums">
                · {currentInnings.overs} overs
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {currentInnings && (
              <button
                type="button"
                onClick={onOpenSummaryModal}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DDD6FE] bg-[#F5F3FF] px-3 text-[11px] font-bold text-[#6D28D9] hover:bg-[#EDE9FE] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={2.25} />
                AI Summary
              </button>
            )}
            <button
              type="button"
              onClick={onOpenScorecardModal}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#111827] px-3 text-[11px] font-bold text-white hover:bg-[#1F2937] cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={2.25} />
              Full Scorecard
            </button>
          </div>
        </div>

        {ballStrip.length === 0 ? (
          <p className="mt-3 text-xs font-medium text-[#64748B]">
            No deliveries recorded in this innings yet.
          </p>
        ) : (
          <div className="mt-3 flex items-center gap-2.5 overflow-x-auto pb-1">
            {ballStrip.map((ball) => (
              <div
                key={ball.id || ball.sequence}
                title={`Over ${ball.over}.${ball.ballInOver}`}
                className="flex shrink-0 flex-col items-center gap-1"
              >
                <span
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-xs font-extrabold tabular-nums ${getBallBadgeStyle(
                    ball,
                  )}`}
                >
                  {getBallLabel(ball)}
                </span>
                <span className="text-[10px] font-semibold text-[#94A3B8] tabular-nums">
                  {ball.over}.{ball.ballInOver}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
