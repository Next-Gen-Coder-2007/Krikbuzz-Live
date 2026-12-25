import { motion } from "framer-motion";
import { Calendar, ChevronRight, MapPin, Radio } from "lucide-react";
import type { Match } from "../admin/matches/types.ts";
import TeamLogo from "../admin/teams/TeamLogo.tsx";
import type { MatchStatusFilter } from "./FanMatchSwitcher.tsx";

const STATUS_TABS: { value: MatchStatusFilter; label: string }[] = [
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

function StatusPill({ status }: { status: Match["status"] }) {
  if (status === "live") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DC2626] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-white">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
        </span>
        Live
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#475569]">
        Final
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#1D4ED8]">
      Upcoming
    </span>
  );
}

interface FanMatchesGridProps {
  matches: Match[];
  statusTab: MatchStatusFilter;
  onStatusChange: (status: MatchStatusFilter) => void;
  onOpenMatch: (matchId: string) => void;
  heading?: string;
  subheading?: string;
}

export default function FanMatchesGrid({
  matches,
  statusTab,
  onStatusChange,
  onOpenMatch,
  heading = "Match Centre",
  subheading = "Choose any fixture to enter the live stadium scoreboard, commentary, predictions, and chat.",
}: FanMatchesGridProps) {
  const liveCount = matches.filter((m) => m.status === "live").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-1 w-6 bg-[#2563EB]" />
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#2563EB]">
              Stadium Feed
            </p>
            {liveCount > 0 && (
              <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#B91C1C] tabular-nums">
                {liveCount} live now
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
            {heading}
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">{subheading}</p>
        </div>

        <div className="grid w-full grid-cols-4 rounded-lg border border-[#E2E8F0] bg-white p-1 sm:inline-flex sm:w-fit">
          {STATUS_TABS.map((t) => {
            const active = statusTab === t.value;
            return (
              <button
                key={t.value}
                type="button"
                onClick={() => onStatusChange(t.value)}
                className={`relative h-8 rounded-md px-2 sm:px-3 text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                  active ? "text-white" : "text-[#475569] hover:text-[#111827]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="matchesStatusPill"
                    transition={{ type: "spring", stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-md bg-[#111827]"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-16 text-center">
          <Radio className="mx-auto h-8 w-8 text-[#94A3B8]" strokeWidth={1.75} />
          <h2 className="mt-3 text-base font-extrabold text-[#111827]">
            No {statusTab === "all" ? "" : `${statusTab} `}matches found
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Try clearing your search or switching the status filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map((match, idx) => {
            const [teamA, teamB] = match.teams;
            const isLive = match.status === "live";
            return (
              <motion.button
                key={match.id}
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.25,
                  delay: Math.min(idx * 0.035, 0.28),
                  ease: [0.22, 1, 0.36, 1],
                }}
                whileHover={{ y: -2 }}
                onClick={() => onOpenMatch(match.id)}
                className={`group flex flex-col justify-between overflow-hidden rounded-xl border bg-white text-left transition-colors cursor-pointer ${
                  isLive
                    ? "border-[#FCA5A5] hover:border-[#DC2626]"
                    : "border-[#E2E8F0] hover:border-[#2563EB]"
                }`}
              >
                <div
                  className={`h-1 w-full ${
                    isLive
                      ? "bg-[#DC2626]"
                      : match.status === "completed"
                        ? "bg-[#10B981]"
                        : "bg-[#2563EB]"
                  }`}
                />
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#334155]">
                        {match.format}
                      </span>
                      <StatusPill status={match.status} />
                    </div>

                    {teamA && teamB ? (
                      <div className="mt-4 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <TeamLogo
                            name={teamA.name}
                            shortName={teamA.shortName}
                            accentColor={teamA.primaryColor || "#2563EB"}
                            logoUrl={teamA.logo}
                            size="sm"
                          />
                          <span className="truncate text-sm font-extrabold text-[#111827]">
                            {teamA.name}
                          </span>
                        </div>
                        <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-widest text-[#94A3B8]">
                          vs
                        </span>
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="truncate text-sm font-extrabold text-[#111827]">
                            {teamB.name}
                          </span>
                          <TeamLogo
                            name={teamB.name}
                            shortName={teamB.shortName}
                            accentColor={teamB.primaryColor || "#111827"}
                            logoUrl={teamB.logo}
                            size="sm"
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="mt-4 truncate text-sm font-extrabold text-[#111827]">
                        {match.title}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3 text-[11px] font-medium text-[#64748B]">
                    <div className="min-w-0 space-y-0.5">
                      <p className="flex items-center gap-1 truncate">
                        <MapPin className="h-3 w-3 shrink-0" strokeWidth={2} />
                        <span className="truncate">{match.venue}</span>
                      </p>
                      <p className="flex items-center gap-1 tabular-nums">
                        <Calendar className="h-3 w-3 shrink-0" strokeWidth={2} />
                        <span>{formatStartTime(match.startTime)}</span>
                      </p>
                    </div>
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 text-[#94A3B8] transition-all group-hover:translate-x-0.5 ${
                        isLive ? "group-hover:text-[#DC2626]" : "group-hover:text-[#2563EB]"
                      }`}
                      strokeWidth={2.25}
                    />
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
}
