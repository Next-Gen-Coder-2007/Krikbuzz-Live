import { Check } from "lucide-react";
import TeamLogo from "../teams/TeamLogo.tsx";
import type { MatchTeamRef } from "./types.ts";

interface TeamSelectorProps {
  label: string;
  teams: MatchTeamRef[];
  selectedTeamId: string;
  disabledTeamId?: string;
  onSelect: (teamId: string) => void;
  error?: string | undefined;
}

export default function TeamSelector({
  label,
  teams,
  selectedTeamId,
  disabledTeamId,
  onSelect,
  error,
}: TeamSelectorProps) {
  return (
    <div>
      <span className="mb-2 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]">
        {label} <span className="text-[#DC2626]">*</span>
      </span>

      {teams.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-xs font-medium text-[#64748B]">
          No active teams found. Create active teams first in the Teams page.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-56 overflow-y-auto pr-1">
          {teams.map((team) => {
            const isSelected = selectedTeamId === team.id;
            const isDisabled = disabledTeamId === team.id;
            return (
              <button
                key={team.id}
                type="button"
                disabled={isDisabled}
                onClick={() => onSelect(team.id)}
                className={`flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                  isSelected
                    ? "border-[#2563EB] bg-[#EFF6FF]"
                    : isDisabled
                      ? "border-[#E2E8F0] bg-[#F8FAFC] opacity-45 cursor-not-allowed"
                      : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1] hover:bg-[#F8FAFC] cursor-pointer"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <TeamLogo
                    name={team.name}
                    shortName={team.shortName}
                    accentColor={team.primaryColor || "#2563EB"}
                    logoUrl={team.logo}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#111827]">{team.name}</p>
                    <p className="text-[11px] font-bold text-[#64748B] tabular-nums">
                      {team.shortName} · {team.countryCode}
                    </p>
                  </div>
                </div>
                {isSelected && (
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {error && <p className="mt-1.5 text-xs font-medium text-[#DC2626]">{error}</p>}
    </div>
  );
}
