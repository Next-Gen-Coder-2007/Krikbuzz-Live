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
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#B91C1C]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
        Live
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#475569]">
        Completed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#DBEAFE] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1D4ED8]">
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
  heading = "Matches",
  subheading = "Select a match to open live scores, commentary, predictions, and chat.",
}: FanMatchesGridProps) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111827]">{heading}</h1>
          <p className="mt-1 text-sm text-[#64748B]">{subheading}</p>
        </div>

        <div className="inline-flex w-fit rounded-xl border border-[#E2E8F0] bg-white p-1">
          {STATUS_TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => onStatusChange(t.value)}
              className={`h-8 rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
                statusTab === t.value
                  ? "bg-[#2563EB] text-white"
                  : "text-[#475569] hover:bg-[#F1F5F9]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white px-6 py-16 text-center">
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
          {matches.map((match) => {
            const [teamA, teamB] = match.teams;
            return (
              <button
                key={match.id}
                type="button"
                onClick={() => onOpenMatch(match.id)}
                className="group flex flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-4 text-left transition-colors hover:border-[#2563EB] cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#334155]">
                      {match.format}
                    </span>
                    <StatusPill status={match.status} />
                  </div>

                  {teamA && teamB ? (
                    <div className="mt-3.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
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
                      <span className="shrink-0 text-[10px] font-extrabold uppercase text-[#94A3B8]">
                        vs
                      </span>
                      <div className="flex min-w-0 items-center gap-2">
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
                    <p className="mt-3.5 truncate text-sm font-extrabold text-[#111827]">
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
                    className="h-4 w-4 shrink-0 text-[#94A3B8] transition-colors group-hover:text-[#2563EB]"
                    strokeWidth={2.25}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
