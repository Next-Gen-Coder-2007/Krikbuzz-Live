import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Award,
  BarChart3,
  FileSpreadsheet,
  Radio,
  Sparkles,
  Target,
} from "lucide-react";
import type { LiveBall, LiveInnings, ScorecardInnings } from "../admin/live/types.ts";
import FanModal from "./FanModal.tsx";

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
  if (ball.wicket.isWicket) return "bg-[#DC2626] text-white border-[#B91C1C]";
  if (ball.boundaryType === "six") return "bg-[#F59E0B] text-[#111827] border-[#D97706]";
  if (ball.boundaryType === "four") return "bg-[#059669] text-white border-[#047857]";
  if (ball.extras.type === "wide" || ball.extras.type === "no_ball") {
    return "bg-[#7C3AED] text-white border-[#6D28D9]";
  }
  if (ball.totalRuns === 0) return "bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]";
  return "bg-[#2563EB] text-white border-[#1D4ED8]";
}

function getBallLabel(ball: LiveBall): string {
  if (ball.wicket.isWicket) return "W";
  if (ball.extras.type === "wide") return ball.extras.total > 1 ? `${ball.extras.total}wd` : "WD";
  if (ball.extras.type === "no_ball") return ball.totalRuns > 1 ? `${ball.totalRuns}nb` : "NB";
  if (ball.extras.type === "bye") return `${ball.extras.bye}b`;
  if (ball.extras.type === "leg_bye") return `${ball.extras.legBye}lb`;
  return String(ball.runsOffBat);
}

function getBallDescription(ball: LiveBall): string {
  if (ball.wicket.isWicket) {
    return `Wicket (${(ball.wicket.kind ?? "out").replace(/_/g, " ")}) · ${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"}`;
  }
  if (ball.boundaryType === "six") return "Maximum! 6 runs off the bat";
  if (ball.boundaryType === "four") return "Boundary! 4 runs off the bat";
  if (ball.extras.type === "wide") return `Wide delivery (+${ball.extras.total} extra)`;
  if (ball.extras.type === "no_ball") return `No ball (+${ball.totalRuns} total)`;
  if (ball.extras.type === "bye") return `Bye (+${ball.extras.bye})`;
  if (ball.extras.type === "leg_bye") return `Leg bye (+${ball.extras.legBye})`;
  if (ball.totalRuns === 0) return "Dot ball — no run";
  return `${ball.runsOffBat} run${ball.runsOffBat === 1 ? "" : "s"} off the bat`;
}

interface OverMomentumPoint {
  over: number;
  runs: number;
  wickets: number;
  boundaries: number;
}

function MomentumBars({
  overMomentum,
  maxOverRuns,
  hoveredOver,
  onHoverOver,
}: {
  overMomentum: OverMomentumPoint[];
  maxOverRuns: number;
  hoveredOver: number | null;
  onHoverOver: (over: number | null) => void;
}) {
  return (
    <div className="flex h-28 items-end gap-1.5 sm:gap-2">
      {overMomentum.map((o) => {
        const heightPct = Math.max(8, Math.round((o.runs / maxOverRuns) * 100));
        const isBigOver = o.runs >= 12;
        const isHovered = hoveredOver === o.over;
        return (
          <div
            key={o.over}
            onMouseEnter={() => onHoverOver(o.over)}
            onMouseLeave={() => onHoverOver(null)}
            onClick={() => onHoverOver(o.over)}
            className="flex h-full flex-1 flex-col items-center justify-end gap-1 cursor-pointer"
          >
            {o.wickets > 0 && (
              <span
                title={`${o.wickets} wicket(s)`}
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[9px] font-extrabold text-white tabular-nums"
              >
                {o.wickets}W
              </span>
            )}
            <div className="flex w-full flex-1 items-end justify-center">
              <div
                style={{ height: `${heightPct}%` }}
                className={`w-full max-w-[34px] rounded-t-sm transition-[height,background-color] duration-200 ease-out ${
                  isBigOver
                    ? "bg-[#F59E0B]"
                    : o.wickets > 0
                      ? "bg-[#DC2626]"
                      : isHovered
                        ? "bg-[#111827]"
                        : "bg-[#2563EB]"
                }`}
              />
            </div>
            <span className="text-[10px] font-bold text-[#64748B] tabular-nums">
              O{o.over + 1}
            </span>
          </div>
        );
      })}
    </div>
  );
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
  const [selectedBallSeq, setSelectedBallSeq] = useState<number | null>(null);
  const [hoveredOver, setHoveredOver] = useState<number | null>(null);
  const [momentumModalOpen, setMomentumModalOpen] = useState(false);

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

  const topBatters = [...(scorecardInnings?.batting ?? [])]
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 2);

  const topBowlers = [...(scorecardInnings?.bowling ?? [])]
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 2);

  const ballStrip = useMemo(
    () => [...recentBalls].sort((a, b) => a.sequence - b.sequence).slice(-14),
    [recentBalls],
  );

  const selectedBall = useMemo(() => {
    if (selectedBallSeq === null) return null;
    return ballStrip.find((b) => b.sequence === selectedBallSeq) ?? null;
  }, [ballStrip, selectedBallSeq]);

  const overMomentum = useMemo(() => {
    const map = new Map<number, OverMomentumPoint>();
    for (const ball of recentBalls) {
      const existing = map.get(ball.over) ?? {
        over: ball.over,
        runs: 0,
        wickets: 0,
        boundaries: 0,
      };
      existing.runs += ball.totalRuns;
      if (ball.wicket.isWicket) existing.wickets += 1;
      if (ball.isBoundary) existing.boundaries += 1;
      map.set(ball.over, existing);
    }
    return Array.from(map.values())
      .sort((a, b) => a.over - b.over)
      .slice(-12);
  }, [recentBalls]);

  const maxOverRuns = Math.max(6, ...overMomentum.map((o) => o.runs));
  const activeMomentumOver =
    hoveredOver !== null
      ? overMomentum.find((o) => o.over === hoveredOver) ?? null
      : overMomentum[overMomentum.length - 1] ?? null;

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Completed Match: Top Batters & Top Bowlers */}
      {currentInnings && isInningsFinished && (topBatters.length > 0 || topBowlers.length > 0) && (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 sm:p-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#D97706]" strokeWidth={2.25} />
                <h2 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#111827]">
                  Top Batters
                </h2>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                SR
              </span>
            </div>
            <div className="mt-1 divide-y divide-[#F1F5F9]">
              {topBatters.map((b) => (
                <div key={b.playerId} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-[#111827]">{b.name}</p>
                    <p className="truncate text-[11px] font-medium text-[#64748B]">
                      {b.isOut ? b.dismissal : "Not out"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 tabular-nums">
                    <span className="text-sm font-extrabold text-[#111827] sm:text-base">
                      {b.runs}
                      {!b.isOut ? "*" : ""}{" "}
                      <span className="text-xs font-semibold text-[#64748B]">({b.balls})</span>
                    </span>
                    <span className="w-12 rounded bg-[#F1F5F9] py-0.5 text-center text-[11px] font-extrabold text-[#334155]">
                      {b.strikeRate.toFixed(1)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 sm:p-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#2563EB]" strokeWidth={2.25} />
                <h2 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#111827]">
                  Top Bowlers
                </h2>
              </div>
              <div className="grid grid-cols-4 gap-3 text-right text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                <span>O</span>
                <span>R</span>
                <span>W</span>
                <span>Eco</span>
              </div>
            </div>
            <div className="mt-1 divide-y divide-[#F1F5F9]">
              {topBowlers.map((b) => (
                <div key={b.playerId} className="flex items-center justify-between gap-3 py-2.5">
                  <p className="truncate text-sm font-extrabold text-[#111827]">{b.name}</p>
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

      {/* Live Match: Current Batters & Bowler at the Crease */}
      {currentInnings && !isInningsFinished && matchStatus === "live" && (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 sm:p-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#2563EB]" strokeWidth={2.25} />
                <h2 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#111827]">
                  At the Crease
                </h2>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                SR
              </span>
            </div>
            <div className="mt-1 divide-y divide-[#F1F5F9]">
              {activeBatters.length === 0 ? (
                <p className="py-3 text-xs text-[#64748B]">Waiting for batters at the crease.</p>
              ) : (
                activeBatters.map((b) => {
                  const sr = b.row ? b.row.strikeRate : 0;
                  const barPct = Math.min(100, Math.round((sr / 220) * 100));
                  return (
                    <div key={b.id} className="py-2 space-y-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="flex min-w-0 items-center gap-2 text-sm font-extrabold text-[#111827]">
                          {b.isStriker && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-[#2563EB]" />
                          )}
                          <span className="truncate">
                            {playerName(b.id)}
                            {b.isStriker && <span className="ml-0.5 text-[#2563EB]">*</span>}
                          </span>
                        </p>
                        <div className="flex shrink-0 items-center gap-3 tabular-nums">
                          <span className="text-sm font-extrabold text-[#111827] sm:text-base">
                            {b.row ? `${b.row.runs}*` : "0*"}{" "}
                            <span className="text-xs font-semibold text-[#64748B]">
                              ({b.row?.balls ?? 0})
                            </span>
                          </span>
                          <span className="w-11 text-right text-xs font-extrabold text-[#334155]">
                            {sr.toFixed(1)}
                          </span>
                        </div>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                        <div
                          style={{ width: `${barPct}%` }}
                          className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                            b.isStriker ? "bg-[#2563EB]" : "bg-[#94A3B8]"
                          }`}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 sm:p-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#DC2626]" strokeWidth={2.25} />
                <h2 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#111827]">
                  Current Bowler
                </h2>
              </div>
              <div className="grid grid-cols-5 gap-2 text-right text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                <span>O</span>
                <span>M</span>
                <span>R</span>
                <span>W</span>
                <span>Eco</span>
              </div>
            </div>
            {!activeBowlerId ? (
              <p className="py-4 text-xs text-[#64748B]">Waiting for next bowler.</p>
            ) : (
              <div className="mt-2 flex items-center justify-between gap-3 py-1.5">
                <p className="truncate text-sm font-extrabold text-[#111827]">
                  {playerName(activeBowlerId)}
                </p>
                <div className="grid shrink-0 grid-cols-5 gap-2 text-right text-xs font-bold text-[#111827] tabular-nums">
                  <span>{activeBowlerRow?.overs ?? "0.0"}</span>
                  <span>{activeBowlerRow?.maidens ?? 0}</span>
                  <span>{activeBowlerRow?.runs ?? 0}</span>
                  <span className="font-extrabold text-[#DC2626]">
                    {activeBowlerRow?.wickets ?? 0}
                  </span>
                  <span>{activeBowlerRow ? activeBowlerRow.economy.toFixed(2) : "0.00"}</span>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Interactive Ball-by-Ball Timeline — padded so badges never clip or trigger vertical scrollbars */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[#111827]" strokeWidth={2.25} />
            <h2 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#111827]">
              {isInningsFinished ? "Final Deliveries" : "Ball-by-Ball"}
            </h2>
            {currentInnings && (
              <span className="text-xs font-bold text-[#64748B] tabular-nums">
                · {currentInnings.overs} ov
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {overMomentum.length > 0 && (
              <button
                type="button"
                onClick={() => setMomentumModalOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 text-[11px] font-bold text-[#047857] transition-colors hover:bg-[#D1FAE5] cursor-pointer md:hidden"
              >
                <BarChart3 className="h-3.5 w-3.5" strokeWidth={2.25} />
                Momentum
              </button>
            )}
            {currentInnings && (
              <button
                type="button"
                onClick={onOpenSummaryModal}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DDD6FE] bg-[#F5F3FF] px-2.5 text-[11px] font-bold text-[#6D28D9] transition-colors hover:bg-[#EDE9FE] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={2.25} />
                <span className="hidden sm:inline">AI Summary</span>
                <span className="sm:hidden">AI</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenScorecardModal}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#111827] px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-[#1F2937] cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={2.25} />
              <span className="hidden sm:inline">Full Scorecard</span>
              <span className="sm:hidden">Card</span>
            </button>
          </div>
        </div>

        {ballStrip.length === 0 ? (
          <p className="mt-3 text-xs font-medium text-[#64748B]">
            No deliveries recorded in this innings yet.
          </p>
        ) : (
          <>
            <div className="mt-2 flex items-center gap-2 overflow-x-auto overflow-y-hidden px-1 py-2">
              {ballStrip.map((ball) => {
                const isSelected = selectedBallSeq === ball.sequence;
                return (
                  <button
                    key={ball.id || ball.sequence}
                    type="button"
                    onClick={() =>
                      setSelectedBallSeq((prev) =>
                        prev === ball.sequence ? null : ball.sequence,
                      )
                    }
                    title={`Over ${ball.over}.${ball.ballInOver} — click for details`}
                    className="flex shrink-0 flex-col items-center gap-1 transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 cursor-pointer"
                  >
                    <span
                      className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border text-[11px] sm:text-xs font-extrabold tabular-nums ${getBallBadgeStyle(
                        ball,
                      )} ${isSelected ? "ring-2 ring-[#111827] ring-offset-1" : ""}`}
                    >
                      {getBallLabel(ball)}
                    </span>
                    <span className="text-[10px] font-bold leading-none text-[#94A3B8] tabular-nums">
                      {ball.over}.{ball.ballInOver}
                    </span>
                  </button>
                );
              })}
            </div>

            <AnimatePresence initial={false}>
              {selectedBall && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14 }}
                  className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="rounded bg-[#111827] px-1.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                      {selectedBall.over}.{selectedBall.ballInOver}
                    </span>
                    <span className="font-extrabold text-[#111827]">
                      {getBallDescription(selectedBall)}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#64748B] tabular-nums">
                    Seq #{selectedBall.sequence} · {selectedBall.totalRuns} run
                    {selectedBall.totalRuns === 1 ? "" : "s"}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </section>

      {/* Inline Match Momentum Chart on md+ screens (mobile opens it cleanly in a popup modal!) */}
      {overMomentum.length > 0 && (
        <section className="hidden rounded-xl border border-[#E2E8F0] bg-white p-4 md:block">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1F5F9] pb-2.5">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#059669]" strokeWidth={2.25} />
              <h2 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#111827]">
                Match Momentum
              </h2>
            </div>
            {activeMomentumOver && (
              <p className="text-[11px] font-bold text-[#475569] tabular-nums">
                Over {activeMomentumOver.over + 1}:{" "}
                <strong className="text-[#111827]">{activeMomentumOver.runs} runs</strong>
                {activeMomentumOver.wickets > 0 && (
                  <strong className="ml-1.5 text-[#DC2626]">
                    · {activeMomentumOver.wickets}W
                  </strong>
                )}
                {activeMomentumOver.boundaries > 0 && (
                  <strong className="ml-1.5 text-[#059669]">
                    · {activeMomentumOver.boundaries} boundary
                  </strong>
                )}
              </p>
            )}
          </div>
          <div className="mt-4">
            <MomentumBars
              overMomentum={overMomentum}
              maxOverRuns={maxOverRuns}
              hoveredOver={hoveredOver}
              onHoverOver={setHoveredOver}
            />
          </div>
        </section>
      )}

      {/* Handy Mobile Popup Modal for Match Momentum */}
      <FanModal
        open={momentumModalOpen}
        onClose={() => setMomentumModalOpen(false)}
        title="Match Momentum"
        subtitle={
          activeMomentumOver
            ? `Over ${activeMomentumOver.over + 1}: ${activeMomentumOver.runs} runs${activeMomentumOver.wickets > 0 ? ` · ${activeMomentumOver.wickets}W` : ""}`
            : "Tap any over bar to inspect runs and wickets"
        }
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <MomentumBars
            overMomentum={overMomentum}
            maxOverRuns={maxOverRuns}
            hoveredOver={hoveredOver}
            onHoverOver={setHoveredOver}
          />
          <div className="flex flex-wrap items-center justify-center gap-4 border-t border-[#E2E8F0] pt-3 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#2563EB]" /> Normal
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#F59E0B]" /> 12+ Runs
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#DC2626]" /> Wicket
            </span>
          </div>
        </div>
      </FanModal>
    </div>
  );
}
