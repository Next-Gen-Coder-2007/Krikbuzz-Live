import type { Match } from "../admin/matches/types.ts";

export type MatchStatusFilter = "all" | "live" | "upcoming" | "completed";

const STATUS_TABS: { value: MatchStatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "live", label: "Live" },
  { value: "upcoming", label: "Upcoming" },
  { value: "completed", label: "Completed" },
];

interface FanMatchSwitcherProps {
  matches: Match[];
  selectedMatchId: string | null;
  statusTab: MatchStatusFilter;
  onStatusChange: (status: MatchStatusFilter) => void;
  onSelectMatch: (matchId: string) => void;
}

export default function FanMatchSwitcher({
  matches,
  selectedMatchId,
  statusTab,
  onStatusChange,
  onSelectMatch,
}: FanMatchSwitcherProps) {
  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="inline-flex w-fit rounded-xl border border-[#E2E8F0] bg-white p-1">
        {STATUS_TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => onStatusChange(t.value)}
            className={`h-7 rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
              statusTab === t.value
                ? "bg-[#2563EB] text-white"
                : "text-[#475569] hover:bg-[#F1F5F9]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-0.5">
        {matches.slice(0, 8).map((m) => {
          const selected = m.id === selectedMatchId;
          const [tA, tB] = m.teams;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMatch(m.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                selected
                  ? "border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]"
                  : "border-[#E2E8F0] bg-white text-[#334155] hover:border-[#94A3B8]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  m.status === "live"
                    ? "bg-[#DC2626]"
                    : m.status === "completed"
                      ? "bg-[#64748B]"
                      : "bg-[#2563EB]"
                }`}
              />
              <span>
                {tA?.shortName ?? "T1"} vs {tB?.shortName ?? "T2"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
