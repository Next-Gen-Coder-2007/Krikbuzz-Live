import TeamLogo from "../admin/teams/TeamLogo.tsx";
import WinnerBanner from "../admin/live/WinnerBanner.tsx";
import { resolveId, type LiveInnings, type MatchResult } from "../admin/live/types.ts";
import type { Match } from "../admin/matches/types.ts";

interface FanMatchHeroProps {
  match: Match;
  inningsList: LiveInnings[];
  currentInnings: LiveInnings | null;
  matchResult: MatchResult | null;
  onSelectInnings: (inningsNumber: number) => void;
  compact?: boolean;
  onExpand?: () => void;
}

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

export default function FanMatchHero({
  match,
  inningsList,
  currentInnings,
  matchResult,
  onSelectInnings,
  compact = false,
  onExpand,
}: FanMatchHeroProps) {
  const teamA = match.teams[0] ?? null;
  const teamB = match.teams[1] ?? null;
  const teamAInnings = teamA
    ? inningsList.find((i) => resolveId(i.battingTeam) === teamA.id) ?? null
    : null;
  const teamBInnings = teamB
    ? inningsList.find((i) => resolveId(i.battingTeam) === teamB.id) ?? null
    : null;

  const battingTeamId = currentInnings ? resolveId(currentInnings.battingTeam) : null;
  const battingTeam = battingTeamId
    ? match.teams.find((t) => t.id === battingTeamId) ?? null
    : null;

  const runsNeeded =
    currentInnings && currentInnings.target !== null
      ? Math.max(0, currentInnings.target - currentInnings.totalRuns)
      : null;

  if (compact) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#0F172A] px-4 py-2.5 text-white">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold tabular-nums">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
              match.status === "live"
                ? "bg-[#DC2626] text-white"
                : match.status === "completed"
                  ? "bg-[#334155] text-white"
                  : "bg-[#2563EB] text-white"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            {match.status === "live"
              ? "Live"
              : match.status === "completed"
                ? "Final"
                : "Upcoming"}
          </span>

          <span className="truncate font-extrabold text-white">
            {teamA?.shortName ?? "T1"}{" "}
            {teamAInnings ? `${teamAInnings.totalRuns}/${teamAInnings.wickets}` : ""}
          </span>
          <span className="text-[#94A3B8]">vs</span>
          <span className="truncate font-extrabold text-white">
            {teamB?.shortName ?? "T2"}{" "}
            {teamBInnings ? `${teamBInnings.totalRuns}/${teamBInnings.wickets}` : ""}
          </span>

          {currentInnings && match.status === "live" && (
            <span className="text-[11px] font-semibold text-[#93C5FD]">
              ({currentInnings.overs} ov · CRR {currentInnings.runRate.toFixed(2)})
            </span>
          )}
          {match.status === "completed" && matchResult?.summary && (
            <span className="hidden text-[11px] font-semibold text-[#FCD34D] sm:inline">
              · {matchResult.summary}
            </span>
          )}
        </div>

        {onExpand && (
          <button
            type="button"
            onClick={onExpand}
            className="shrink-0 text-[11px] font-bold text-[#93C5FD] hover:text-white cursor-pointer"
          >
            Match View →
          </button>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-3">
      <section className="relative overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1120] text-white">
        <img
          src="/hero-stadium.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#0B1120]/65"
        />

        <div className="relative p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                match.status === "live"
                  ? "bg-[#DC2626] text-white"
                  : match.status === "completed"
                    ? "bg-[#334155] text-white"
                    : "bg-[#2563EB] text-white"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-white" />
              {match.status === "live"
                ? "Live Match"
                : match.status === "completed"
                  ? "Match Completed"
                  : "Upcoming"}
            </span>

            <p className="text-xs font-bold text-[#E2E8F0]">
              {match.format} · {match.venue}
            </p>

            <span className="hidden text-[11px] font-semibold text-[#CBD5E1] tabular-nums sm:inline">
              {formatStartTime(match.startTime)}
            </span>
          </div>

          <h1 className="mt-3 text-center text-xl font-extrabold uppercase tracking-wide text-white sm:text-2xl">
            {teamA?.name ?? "Team A"}{" "}
            <span className="mx-1.5 text-sm font-bold lowercase text-[#93C5FD]">vs</span>{" "}
            {teamB?.name ?? "Team B"}
          </h1>

          <div className="mt-5 grid grid-cols-1 items-center gap-4 sm:grid-cols-[1fr_auto_1fr]">
            {/* Team A */}
            <div className="flex items-center justify-center gap-3.5 sm:justify-start">
              {teamA && (
                <TeamLogo
                  name={teamA.name}
                  shortName={teamA.shortName}
                  accentColor={teamA.primaryColor || "#2563EB"}
                  logoUrl={teamA.logo}
                  size="lg"
                />
              )}
              <div>
                <p className="text-2xl font-extrabold leading-none tabular-nums sm:text-3xl">
                  {teamAInnings
                    ? `${teamAInnings.totalRuns}/${teamAInnings.wickets}`
                    : "—"}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-[#CBD5E1] tabular-nums">
                  {teamAInnings
                    ? `${teamAInnings.overs} overs`
                    : teamA?.shortName ?? "Yet to bat"}
                </p>
              </div>
            </div>

            {/* Center Status Pill */}
            <div className="mx-auto min-w-[140px] rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-center">
              {match.status === "completed" && matchResult ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#DBEAFE]">
                    Result
                  </p>
                  <p className="text-xs font-extrabold text-white">{matchResult.summary}</p>
                </>
              ) : runsNeeded !== null ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#DBEAFE]">
                    {battingTeam?.shortName ?? "Batting"} Needs
                  </p>
                  <p className="text-lg font-extrabold text-white tabular-nums">
                    {runsNeeded} runs
                  </p>
                </>
              ) : currentInnings ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#DBEAFE]">
                    Innings {currentInnings.inningsNumber}
                  </p>
                  <p className="text-sm font-extrabold text-white">
                    {battingTeam?.shortName ?? "Live"} Batting
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#DBEAFE]">
                    Status
                  </p>
                  <p className="text-sm font-extrabold text-white">Pre-Match</p>
                </>
              )}
            </div>

            {/* Team B */}
            <div className="flex items-center justify-center gap-3.5 sm:flex-row-reverse sm:justify-start sm:text-right">
              {teamB && (
                <TeamLogo
                  name={teamB.name}
                  shortName={teamB.shortName}
                  accentColor={teamB.primaryColor || "#F59E0B"}
                  logoUrl={teamB.logo}
                  size="lg"
                />
              )}
              <div>
                <p className="text-2xl font-extrabold leading-none tabular-nums sm:text-3xl">
                  {teamBInnings
                    ? `${teamBInnings.totalRuns}/${teamBInnings.wickets}`
                    : "—"}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-[#CBD5E1] tabular-nums">
                  {teamBInnings
                    ? `${teamBInnings.overs} overs`
                    : teamB?.shortName ?? "Yet to bat"}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-t border-white/15 bg-[#0F172A]/85 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-[#E2E8F0] tabular-nums">
          <span>CRR: {currentInnings ? currentInnings.runRate.toFixed(2) : "—"}</span>
          <span className="text-white/30">|</span>
          <span>
            RRR:{" "}
            {currentInnings?.requiredRunRate !== null &&
            currentInnings?.requiredRunRate !== undefined
              ? currentInnings.requiredRunRate.toFixed(2)
              : "—"}
          </span>
          <span className="text-white/30">|</span>
          <span>Target: {currentInnings?.target ?? "—"}</span>
          <span className="text-white/30">|</span>
          <span>Extras: {currentInnings?.extras.total ?? 0}</span>
        </div>
      </section>

      {match.status === "completed" && matchResult && (
        <WinnerBanner
          result={matchResult}
          inningsList={inningsList}
          teams={match.teams.map((t) => ({
            id: t.id,
            name: t.name,
            shortName: t.shortName,
          }))}
        />
      )}

      {inningsList.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          {inningsList.map((inn) => {
            const active = currentInnings?.inningsNumber === inn.inningsNumber;
            const team = match.teams.find((t) => t.id === resolveId(inn.battingTeam));
            return (
              <button
                key={inn.id}
                type="button"
                onClick={() => onSelectInnings(inn.inningsNumber)}
                className={`inline-flex h-8 items-center gap-2 rounded-full border px-3.5 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                  active
                    ? "border-[#2563EB] bg-[#2563EB] text-white"
                    : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#94A3B8]"
                }`}
              >
                <span>
                  Inn {inn.inningsNumber} · {team?.shortName ?? "—"}
                </span>
                <span className="font-extrabold">
                  {inn.totalRuns}/{inn.wickets} ({inn.overs})
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
