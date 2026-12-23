import { Trophy } from "lucide-react";
import { resolveId, type LiveInnings, type MatchResult } from "./types.ts";

interface WinnerBannerProps {
  result: MatchResult;
  inningsList: LiveInnings[];
  teams: { id: string; name: string; shortName: string }[];
}

export default function WinnerBanner({ result, inningsList, teams }: WinnerBannerProps) {
  return (
    <section
      aria-label="Match result"
      className="overflow-hidden rounded-xl border border-[#F59E0B]/40 bg-[#111827] text-white"
    >
      <div className="flex flex-col items-center justify-between gap-5 px-6 py-7 text-center sm:flex-row sm:text-left">
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FCD34D]">
            <Trophy className="h-7 w-7" strokeWidth={2.25} />
          </span>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#FCD34D]">
              Final Result · Match Completed
            </p>
            <h3 className="mt-1 text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              {result.isTie
                ? "MATCH TIED"
                : `${(result.winnerName || "Winner").toUpperCase()} WON`}
            </h3>
            <p className="mt-1 text-sm sm:text-base font-bold text-[#93C5FD]">
              {result.isTie ? result.summary : `by ${result.margin}`}
            </p>
          </div>
        </div>

        {inningsList.length > 0 && (
          <div className="flex flex-wrap justify-center gap-3 sm:justify-end">
            {inningsList.map((inn) => {
              const teamId = resolveId(inn.battingTeam);
              const team = teams.find((t) => t.id === teamId);
              const isWinner = !result.isTie && result.winnerTeamId === teamId;
              return (
                <div
                  key={inn.id}
                  className={`min-w-[140px] rounded-xl border px-4 py-3 text-left ${
                    isWinner
                      ? "border-[#F59E0B]/60 bg-[#F59E0B]/15"
                      : "border-white/10 bg-[#181F2E]"
                  }`}
                >
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                    Inn {inn.inningsNumber} · {team?.shortName ?? "—"}
                    {isWinner ? " · WINNER" : ""}
                  </p>
                  <p className="mt-0.5 text-xl font-extrabold tabular-nums text-white">
                    {inn.totalRuns}/{inn.wickets}
                    <span className="ml-1.5 text-xs font-bold text-[#94A3B8]">
                      ({inn.overs})
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
