import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Flame, Radio, Trophy, Zap } from "lucide-react";
import TeamLogo from "../admin/teams/TeamLogo.tsx";
import WinnerBanner from "../admin/live/WinnerBanner.tsx";
import {
  resolveId,
  type LiveBall,
  type LiveInnings,
  type MatchResult,
} from "../admin/live/types.ts";
import type { Match } from "../admin/matches/types.ts";

interface FanMatchHeroProps {
  match: Match;
  inningsList: LiveInnings[];
  currentInnings: LiveInnings | null;
  matchResult: MatchResult | null;
  onSelectInnings: (inningsNumber: number) => void;
  latestBall?: LiveBall | null;
  compact?: boolean;
  onExpand?: () => void;
}

interface EventFlash {
  key: string;
  kind: "wicket" | "six" | "four";
  label: string;
  detail: string;
  bg: string;
  text: string;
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

function AnimatedScoreNumber({ value, className }: { value: string; className?: string }) {
  return (
    <span className={`relative inline-flex overflow-hidden align-bottom ${className ?? ""}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: "45%", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "-45%", opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="inline-block tabular-nums"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export default function FanMatchHero({
  match,
  inningsList,
  currentInnings,
  matchResult,
  onSelectInnings,
  latestBall = null,
  compact = false,
  onExpand,
}: FanMatchHeroProps) {
  const [flash, setFlash] = useState<EventFlash | null>(null);
  const lastFlashedSeqRef = useRef<number | null>(null);
  const mountedRef = useRef(false);

  // Trigger dramatic flat broadcast flash for live WICKET / SIX / FOUR deliveries
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      lastFlashedSeqRef.current = latestBall?.sequence ?? null;
      return;
    }
    if (!latestBall || match.status !== "live") return;
    if (lastFlashedSeqRef.current === latestBall.sequence) return;
    lastFlashedSeqRef.current = latestBall.sequence;

    let next: EventFlash | null = null;
    const overText = `Over ${latestBall.over}.${latestBall.ballInOver}`;
    if (latestBall.wicket.isWicket) {
      next = {
        key: `w-${latestBall.sequence}`,
        kind: "wicket",
        label: "WICKET!",
        detail: `${overText} · ${(latestBall.wicket.kind ?? "out").replace(/_/g, " ").toUpperCase()}`,
        bg: "bg-[#DC2626]",
        text: "text-white",
      };
    } else if (latestBall.boundaryType === "six") {
      next = {
        key: `6-${latestBall.sequence}`,
        kind: "six",
        label: "MASSIVE SIX!",
        detail: `${overText} · 6 runs into the stands`,
        bg: "bg-[#F59E0B]",
        text: "text-[#111827]",
      };
    } else if (latestBall.boundaryType === "four") {
      next = {
        key: `4-${latestBall.sequence}`,
        kind: "four",
        label: "BOUNDARY · FOUR!",
        detail: `${overText} · Cracking shot to the fence`,
        bg: "bg-[#059669]",
        text: "text-white",
      };
    }

    if (!next) return;
    setFlash(next);
    const timer = window.setTimeout(() => {
      setFlash((curr) => (curr?.key === next!.key ? null : curr));
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [latestBall, match.status]);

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

  const ballsRemaining =
    currentInnings && currentInnings.maxOvers !== null
      ? Math.max(0, currentInnings.maxOvers * 6 - currentInnings.legalBalls)
      : null;

  const scoreA = teamAInnings ? `${teamAInnings.totalRuns}/${teamAInnings.wickets}` : "—";
  const scoreB = teamBInnings ? `${teamBInnings.totalRuns}/${teamBInnings.wickets}` : "—";

  if (compact) {
    return (
      <motion.section
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1E293B] bg-[#0B1120] px-4 py-2.5 text-white"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold tabular-nums">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em] ${
              match.status === "live"
                ? "bg-[#DC2626] text-white"
                : match.status === "completed"
                  ? "bg-[#334155] text-white"
                  : "bg-[#2563EB] text-white"
            }`}
          >
            <span className="relative flex h-1.5 w-1.5">
              {match.status === "live" && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
              )}
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
            </span>
            {match.status === "live"
              ? "Live"
              : match.status === "completed"
                ? "Final"
                : "Upcoming"}
          </span>

          <span className="truncate font-extrabold text-white">
            {teamA?.shortName ?? "T1"} <AnimatedScoreNumber value={scoreA} />
          </span>
          <span className="text-[#64748B]">vs</span>
          <span className="truncate font-extrabold text-white">
            {teamB?.shortName ?? "T2"} <AnimatedScoreNumber value={scoreB} />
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
            className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-[#93C5FD] transition-colors hover:text-white cursor-pointer"
          >
            Match View →
          </button>
        )}
      </motion.section>
    );
  }

  return (
    <div className="space-y-3">
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-xl border-2 border-[#0F172A] bg-[#0B1120] text-white"
      >
        {/* Subtle broadcast stadium photograph backdrop (flat tint overlay, zero blur) */}
        <img
          src="/hero-stadium.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#0B1120]/75"
        />

        {/* Top hairline broadcast accent bar */}
        <div
          aria-hidden="true"
          className={`relative h-1 w-full ${
            match.status === "live"
              ? "bg-[#DC2626]"
              : match.status === "completed"
                ? "bg-[#10B981]"
                : "bg-[#2563EB]"
          }`}
        />

        <div className="relative p-3.5 sm:p-7">
          {/* Top Metadata Strip */}
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] ${
                match.status === "live"
                  ? "bg-[#DC2626] text-white"
                  : match.status === "completed"
                    ? "bg-[#10B981] text-[#052E16]"
                    : "bg-[#2563EB] text-white"
              }`}
            >
              <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2">
                {match.status === "live" && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" />
                )}
                <span className="relative inline-flex h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-current" />
              </span>
              {match.status === "live"
                ? "Live"
                : match.status === "completed"
                  ? "Final"
                  : "Pre-Match"}
            </span>

            <p className="truncate text-right text-[10px] font-bold uppercase tracking-[0.1em] text-[#CBD5E1] sm:text-center sm:text-[11px] sm:tracking-[0.14em]">
              {match.format} · {match.venue}
            </p>

            <span className="hidden text-[11px] font-semibold text-[#94A3B8] tabular-nums sm:inline">
              {formatStartTime(match.startTime)}
            </span>
          </div>

          {/* Match Fixture Headline (desktop/tablet; mobile uses compact codes inside scoreboard row) */}
          <h1 className="mt-3 hidden text-center text-lg font-extrabold uppercase tracking-[0.06em] text-white sm:mt-4 sm:block sm:text-2xl">
            {teamA?.name ?? "Team A"}
            <span className="mx-2.5 text-xs font-bold uppercase tracking-[0.2em] text-[#60A5FA]">
              vs
            </span>
            {teamB?.name ?? "Team B"}
          </h1>

          {/* Monumental Broadcast Scoreboard Grid — stays horizontal on mobile */}
          <div className="mt-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:mt-6 sm:gap-5">
            {/* Team A */}
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-4">
              {teamA && (
                <div className="shrink-0 scale-90 sm:scale-100">
                  <TeamLogo
                    name={teamA.name}
                    shortName={teamA.shortName}
                    accentColor={teamA.primaryColor || "#2563EB"}
                    logoUrl={teamA.logo}
                    size="lg"
                  />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#94A3B8]">
                  {teamA?.shortName ?? "T1"}
                  {battingTeamId === teamA?.id && match.status === "live" && (
                    <span className="ml-1 text-[#F59E0B]">●</span>
                  )}
                </p>
                <p className="mt-0.5 text-2xl font-extrabold leading-none tracking-[-0.03em] text-white sm:text-5xl">
                  <AnimatedScoreNumber value={scoreA} />
                </p>
                <p className="mt-1 truncate text-[10px] font-bold uppercase tracking-wider text-[#CBD5E1] tabular-nums sm:mt-1.5 sm:text-xs">
                  {teamAInnings ? `${teamAInnings.overs} ov` : "Yet to bat"}
                </p>
              </div>
            </div>

            {/* Center VS divider on mobile, full situation box on sm+ */}
            <div className="px-1 text-center sm:hidden">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#64748B]">
                vs
              </span>
            </div>

            <div className="mx-auto hidden w-full min-w-[168px] max-w-[230px] rounded-lg border border-white/20 bg-[#1E293B] px-4 py-3 text-center sm:block">
              {match.status === "completed" && matchResult ? (
                <>
                  <p className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#10B981]">
                    <Trophy className="h-3 w-3" strokeWidth={2.5} />
                    Result
                  </p>
                  <p className="mt-1 text-xs font-extrabold leading-snug text-white">
                    {matchResult.summary}
                  </p>
                </>
              ) : runsNeeded !== null ? (
                <>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#93C5FD]">
                    {battingTeam?.shortName ?? "Chase"} Needs
                  </p>
                  <p className="mt-0.5 text-2xl font-extrabold text-[#F59E0B] tabular-nums">
                    <AnimatedScoreNumber value={`${runsNeeded}`} />
                    <span className="ml-1 text-xs font-bold text-[#CBD5E1]">runs</span>
                  </p>
                  {ballsRemaining !== null && (
                    <p className="text-[11px] font-bold text-[#94A3B8] tabular-nums">
                      from {ballsRemaining} ball{ballsRemaining === 1 ? "" : "s"}
                    </p>
                  )}
                </>
              ) : currentInnings ? (
                <>
                  <p className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#93C5FD]">
                    <Radio className="h-3 w-3" strokeWidth={2.5} />
                    Innings {currentInnings.inningsNumber}
                  </p>
                  <p className="mt-1 text-sm font-extrabold text-white">
                    {battingTeam?.shortName ?? "Live"} Batting
                  </p>
                  <p className="text-[11px] font-bold text-[#94A3B8] tabular-nums">
                    {currentInnings.overs} overs played
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#93C5FD]">
                    Status
                  </p>
                  <p className="mt-1 text-sm font-extrabold text-white">Pre-Match</p>
                </>
              )}
            </div>

            {/* Team B */}
            <div className="flex min-w-0 flex-row-reverse items-center gap-2.5 text-right sm:gap-4">
              {teamB && (
                <div className="shrink-0 scale-90 sm:scale-100">
                  <TeamLogo
                    name={teamB.name}
                    shortName={teamB.shortName}
                    accentColor={teamB.primaryColor || "#F59E0B"}
                    logoUrl={teamB.logo}
                    size="lg"
                  />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#94A3B8]">
                  {battingTeamId === teamB?.id && match.status === "live" && (
                    <span className="mr-1 text-[#F59E0B]">●</span>
                  )}
                  {teamB?.shortName ?? "T2"}
                </p>
                <p className="mt-0.5 text-2xl font-extrabold leading-none tracking-[-0.03em] text-white sm:text-5xl">
                  <AnimatedScoreNumber value={scoreB} />
                </p>
                <p className="mt-1 truncate text-[10px] font-bold uppercase tracking-wider text-[#CBD5E1] tabular-nums sm:mt-1.5 sm:text-xs">
                  {teamBInnings ? `${teamBInnings.overs} ov` : "Yet to bat"}
                </p>
              </div>
            </div>
          </div>

          {/* Mobile compact situation bar */}
          <div className="mt-3 flex items-center justify-center gap-2 rounded-md border border-white/15 bg-[#1E293B] px-3 py-1.5 text-center text-[11px] font-bold sm:hidden">
            {match.status === "completed" && matchResult ? (
              <span className="text-[#10B981]">{matchResult.summary}</span>
            ) : runsNeeded !== null ? (
              <span className="text-[#F59E0B] tabular-nums">
                {battingTeam?.shortName ?? "Chase"} need {runsNeeded} runs
                {ballsRemaining !== null ? ` in ${ballsRemaining}b` : ""}
              </span>
            ) : currentInnings ? (
              <span className="text-[#93C5FD] tabular-nums">
                Innings {currentInnings.inningsNumber} · {battingTeam?.shortName ?? "Live"} batting
              </span>
            ) : (
              <span className="text-[#93C5FD]">Pre-Match</span>
            )}
          </div>
        </div>

        {/* Dynamic Live Event Celebration Flash Bar (Wicket / Six / Four) */}
        <AnimatePresence>
          {flash && (
            <motion.div
              key={flash.key}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className={`relative overflow-hidden ${flash.bg} ${flash.text}`}
            >
              <div className="flex items-center justify-center gap-3 px-4 py-2 text-center">
                {flash.kind === "wicket" ? (
                  <Flame className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                ) : (
                  <Zap className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                )}
                <span className="text-xs font-extrabold uppercase tracking-[0.16em]">
                  {flash.label}
                </span>
                <span className="hidden text-xs font-bold opacity-90 sm:inline">
                  · {flash.detail}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom Architectural Hairline Metrics Bar */}
        <div className="relative grid grid-cols-2 divide-x divide-white/10 border-t border-white/15 bg-[#0F172A] text-center tabular-nums sm:grid-cols-4">
          <div className="px-3 py-2.5">
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
              Current RR
            </p>
            <p className="mt-0.5 text-sm font-extrabold text-white">
              {currentInnings ? currentInnings.runRate.toFixed(2) : "—"}
            </p>
          </div>
          <div className="px-3 py-2.5">
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
              Required RR
            </p>
            <p className="mt-0.5 text-sm font-extrabold text-[#93C5FD]">
              {currentInnings?.requiredRunRate !== null &&
              currentInnings?.requiredRunRate !== undefined
                ? currentInnings.requiredRunRate.toFixed(2)
                : "—"}
            </p>
          </div>
          <div className="border-t border-white/10 px-3 py-2.5 sm:border-t-0">
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
              Target
            </p>
            <p className="mt-0.5 text-sm font-extrabold text-[#F59E0B]">
              {currentInnings?.target ?? "—"}
            </p>
          </div>
          <div className="border-t border-white/10 px-3 py-2.5 sm:border-t-0">
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
              Extras
            </p>
            <p className="mt-0.5 text-sm font-extrabold text-white">
              {currentInnings?.extras.total ?? 0}
            </p>
          </div>
        </div>
      </motion.section>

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

      {/* Animated Innings Switcher with layoutId glide */}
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
                className={`relative inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                  active
                    ? "border-[#0F172A] text-white"
                    : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#94A3B8]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activeInningsPill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-[7px] bg-[#0F172A]"
                  />
                )}
                <span className="relative z-10">
                  Inn {inn.inningsNumber} · {team?.shortName ?? "—"}
                </span>
                <span className="relative z-10 font-extrabold">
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
