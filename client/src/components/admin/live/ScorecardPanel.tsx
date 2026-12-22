import { useState } from "react";
import {
  getBallBadgeText,
  type LiveBall,
  type ScorecardInnings,
} from "./types.ts";

interface ScorecardPanelProps {
  recentBalls: LiveBall[];
  scorecardInnings: ScorecardInnings | null;
}

function getBallBadgeColor(ball: LiveBall): string {
  if (ball.wicket?.isWicket) return "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]";
  if (ball.boundaryType === "six") return "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]";
  if (ball.boundaryType === "four") return "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]";
  if (ball.extras.type === "wide" || ball.extras.type === "no_ball") {
    return "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]";
  }
  return "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]";
}

export default function ScorecardPanel({
  recentBalls,
  scorecardInnings,
}: ScorecardPanelProps) {
  const [tab, setTab] = useState<"batting" | "bowling">("batting");

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#111827]">
            Recent Deliveries
          </h3>
          <span className="text-xs font-medium text-[#64748B] tabular-nums">
            Last {recentBalls.length} balls
          </span>
        </div>

        {recentBalls.length === 0 ? (
          <p className="mt-3 text-xs font-medium text-[#64748B]">
            No deliveries recorded yet.
          </p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              {recentBalls.slice(0, 18).map((ball) => (
                <span
                  key={ball.sequence}
                  title={`#${ball.sequence} · ${ball.over}.${ball.ballInOver}${ball.commentary ? ` — ${ball.commentary}` : ""}`}
                  className={`inline-flex h-9 min-w-9 items-center justify-center rounded-full border px-2 text-xs font-extrabold tabular-nums ${getBallBadgeColor(ball)}`}
                >
                  {getBallBadgeText(ball)}
                </span>
              ))}
            </div>

            <div className="mt-4 divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0]">
              {recentBalls.slice(0, 6).map((ball) => (
                <div
                  key={ball.sequence}
                  className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-extrabold text-[#111827] tabular-nums">
                      {ball.over}.{ball.ballInOver}
                    </span>
                    <span className="ml-2 font-medium text-[#475569]">
                      {ball.commentary ||
                        (ball.wicket?.isWicket
                          ? `Wicket! (${ball.wicket.kind?.replace(/_/g, " ")})`
                          : ball.extras.type !== "none"
                            ? `${ball.extras.type.replace(/_/g, " ")} — ${ball.totalRuns} run(s)`
                            : `${ball.runsOffBat} run(s)`)}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${getBallBadgeColor(ball)}`}
                  >
                    {getBallBadgeText(ball)}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab("batting")}
              className={`h-8 rounded-md px-3 text-xs font-bold transition-colors cursor-pointer ${
                tab === "batting"
                  ? "bg-[#111827] text-white"
                  : "text-[#475569] hover:bg-[#E2E8F0]"
              }`}
            >
              Batting
            </button>
            <button
              type="button"
              onClick={() => setTab("bowling")}
              className={`h-8 rounded-md px-3 text-xs font-bold transition-colors cursor-pointer ${
                tab === "bowling"
                  ? "bg-[#111827] text-white"
                  : "text-[#475569] hover:bg-[#E2E8F0]"
              }`}
            >
              Bowling
            </button>
          </div>
          {scorecardInnings && (
            <span className="text-xs font-bold text-[#64748B] tabular-nums">
              Extras: {scorecardInnings.extras.total} (wd {scorecardInnings.extras.wide}, nb{" "}
              {scorecardInnings.extras.noBall}, b {scorecardInnings.extras.bye}, lb{" "}
              {scorecardInnings.extras.legBye})
            </span>
          )}
        </div>

        {!scorecardInnings ? (
          <p className="p-6 text-center text-xs font-medium text-[#64748B]">
            Scorecard will appear once the innings starts.
          </p>
        ) : tab === "batting" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-[0.1em] text-[#64748B]">
                  <th className="px-4 py-2.5">Batter</th>
                  <th className="px-2 py-2.5 text-right">R</th>
                  <th className="px-2 py-2.5 text-right">B</th>
                  <th className="px-2 py-2.5 text-right">4s</th>
                  <th className="px-2 py-2.5 text-right">6s</th>
                  <th className="px-4 py-2.5 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {scorecardInnings.batting.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[#64748B]">
                      No batting stats yet.
                    </td>
                  </tr>
                ) : (
                  scorecardInnings.batting.map((row) => (
                    <tr key={row.playerId}>
                      <td className="px-4 py-2.5">
                        <p className="font-bold text-[#111827]">{row.name}</p>
                        <p className="text-[11px] text-[#64748B]">{row.dismissal}</p>
                      </td>
                      <td className="px-2 py-2.5 text-right font-extrabold text-[#111827] tabular-nums">
                        {row.runs}
                      </td>
                      <td className="px-2 py-2.5 text-right text-[#475569] tabular-nums">
                        {row.balls}
                      </td>
                      <td className="px-2 py-2.5 text-right text-[#475569] tabular-nums">
                        {row.fours}
                      </td>
                      <td className="px-2 py-2.5 text-right text-[#475569] tabular-nums">
                        {row.sixes}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-[#334155] tabular-nums">
                        {row.strikeRate.toFixed(1)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-[0.1em] text-[#64748B]">
                  <th className="px-4 py-2.5">Bowler</th>
                  <th className="px-2 py-2.5 text-right">O</th>
                  <th className="px-2 py-2.5 text-right">M</th>
                  <th className="px-2 py-2.5 text-right">R</th>
                  <th className="px-2 py-2.5 text-right">W</th>
                  <th className="px-4 py-2.5 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {scorecardInnings.bowling.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[#64748B]">
                      No bowling stats yet.
                    </td>
                  </tr>
                ) : (
                  scorecardInnings.bowling.map((row) => (
                    <tr key={row.playerId}>
                      <td className="px-4 py-2.5 font-bold text-[#111827]">{row.name}</td>
                      <td className="px-2 py-2.5 text-right text-[#475569] tabular-nums">
                        {row.overs}
                      </td>
                      <td className="px-2 py-2.5 text-right text-[#475569] tabular-nums">
                        {row.maidens}
                      </td>
                      <td className="px-2 py-2.5 text-right text-[#475569] tabular-nums">
                        {row.runs}
                      </td>
                      <td className="px-2 py-2.5 text-right font-extrabold text-[#111827] tabular-nums">
                        {row.wickets}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-[#334155] tabular-nums">
                        {row.economy.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {scorecardInnings && scorecardInnings.fallOfWickets.length > 0 && (
          <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
              Fall of Wickets
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {scorecardInnings.fallOfWickets.map((fow) => (
                <span
                  key={fow.wicketNumber}
                  className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#334155] tabular-nums"
                >
                  {fow.wicketNumber}-{fow.runs} ({fow.playerOut}, {fow.overs})
                </span>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
