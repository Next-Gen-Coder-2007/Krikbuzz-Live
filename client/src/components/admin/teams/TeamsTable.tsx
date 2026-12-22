import { useMemo, useState } from "react";
import { Eye, Pencil, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import TeamLogo from "./TeamLogo.tsx";
import TeamStatusBadge from "./TeamStatusBadge.tsx";
import {
  TEAM_GENDERS,
  TEAM_GENDER_LABELS,
  TEAM_STATUSES,
  TEAM_TYPES,
  TEAM_TYPE_LABELS,
  type Team,
  type TeamGender,
  type TeamStatus,
  type TeamType,
} from "./types.ts";

interface TeamsTableProps {
  teams: Team[];
  onAddTeam: () => void;
  onViewTeam: (team: Team) => void;
  onEditTeam: (team: Team) => void;
  onDeleteTeam: (team: Team) => void;
}

export default function TeamsTable({
  teams,
  onAddTeam,
  onViewTeam,
  onEditTeam,
  onDeleteTeam,
}: TeamsTableProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<TeamStatus | "all">("all");
  const [typeFilter, setTypeFilter] = useState<TeamType | "all">("all");
  const [genderFilter, setGenderFilter] = useState<TeamGender | "all">("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");

  const countries = useMemo(() => {
    return Array.from(new Set(teams.map((t) => t.country))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [teams]);

  const filteredTeams = useMemo(() => {
    const query = search.trim().toLowerCase();
    return teams.filter((team) => {
      if (statusFilter !== "all" && team.status !== statusFilter) return false;
      if (typeFilter !== "all" && team.teamType !== typeFilter) return false;
      if (genderFilter !== "all" && team.gender !== genderFilter) return false;
      if (countryFilter !== "all" && team.country !== countryFilter) return false;

      if (!query) return true;
      return (
        team.name.toLowerCase().includes(query) ||
        team.shortName.toLowerCase().includes(query) ||
        team.slug.toLowerCase().includes(query) ||
        team.country.toLowerCase().includes(query) ||
        team.countryCode.toLowerCase().includes(query) ||
        (team.state?.toLowerCase().includes(query) ?? false) ||
        (team.city?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [teams, search, statusFilter, typeFilter, genderFilter, countryFilter]);

  const hasFilters =
    search.trim() !== "" ||
    statusFilter !== "all" ||
    typeFilter !== "all" ||
    genderFilter !== "all" ||
    countryFilter !== "all";

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setTypeFilter("all");
    setGenderFilter("all");
    setCountryFilter("all");
  };

  return (
    <section
      aria-label="Teams directory"
      className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
    >
      <div className="border-b border-[#E2E8F0] p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              strokeWidth={2}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team, short name, country..."
              aria-label="Search teams"
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-9 text-sm text-[#111827] placeholder:text-[#94A3B8] transition-colors focus:border-[#3B82F6] focus:bg-white focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as TeamStatus | "all")}
              aria-label="Filter by status"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Statuses</option>
              {TEAM_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TeamType | "all")}
              aria-label="Filter by team type"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Types</option>
              {TEAM_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>

            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value as TeamGender | "all")}
              aria-label="Filter by gender"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Genders</option>
              {TEAM_GENDERS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>

            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              aria-label="Filter by country"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Countries</option>
              {countries.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs font-medium text-[#64748B]">
          <p className="tabular-nums">
            Showing <span className="font-bold text-[#111827]">{filteredTeams.length}</span> of{" "}
            <span className="font-bold text-[#111827]">{teams.length}</span> teams
          </p>
          {hasFilters && (
            <span className="rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
              Filtered
            </span>
          )}
        </div>
      </div>

      {filteredTeams.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                <th scope="col" className="px-5 py-3.5">
                  Team
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Short Name
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Country
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Status
                </th>
                <th scope="col" className="px-5 py-3.5 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-sm">
              {filteredTeams.map((team) => (
                <tr key={team.id} className="transition-colors hover:bg-[#F8FAFC]">
                  <td className="px-5 py-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <TeamLogo
                        name={team.name}
                        shortName={team.shortName}
                        accentColor={team.primaryColor || "#2563EB"}
                        logoUrl={team.logo}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[#111827]">{team.name}</p>
                        <p className="truncate text-xs font-medium text-[#64748B]">
                          {TEAM_TYPE_LABELS[team.teamType]} · {TEAM_GENDER_LABELS[team.gender]}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3.5">
                    <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-extrabold tracking-wider text-[#111827] tabular-nums">
                      {team.shortName}
                    </span>
                  </td>

                  <td className="px-4 py-3.5">
                    <div>
                      <span className="font-medium text-[#334155]">{team.country}</span>
                      <span className="ml-1.5 text-xs font-bold text-[#94A3B8] tabular-nums">
                        {team.countryCode}
                      </span>
                    </div>
                    {(team.city || team.state) && (
                      <p className="text-xs text-[#64748B]">
                        {[team.city, team.state].filter(Boolean).join(", ")}
                      </p>
                    )}
                  </td>

                  <td className="px-4 py-3.5">
                    <TeamStatusBadge status={team.status} />
                  </td>

                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onViewTeam(team)}
                        aria-label={`View ${team.name}`}
                        title="View details"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] cursor-pointer"
                      >
                        <Eye className="h-4 w-4" strokeWidth={2} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditTeam(team)}
                        aria-label={`Edit ${team.name}`}
                        title="Edit team"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" strokeWidth={2} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTeam(team)}
                        aria-label={`Delete ${team.name}`}
                        title="Delete team"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={2} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
            <Search className="h-5 w-5" strokeWidth={2} />
          </div>
          <h3 className="mt-4 text-base font-extrabold text-[#111827]">
            {teams.length === 0 ? "No teams yet" : "No matching teams found"}
          </h3>
          <p className="mt-1 max-w-sm text-sm text-[#64748B]">
            {hasFilters
              ? "Try adjusting your search query or clearing the active filters."
              : "Add your first cricket team to get started."}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F8FAFC] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={2} />
                Clear filters
              </button>
            )}
            <button
              type="button"
              onClick={onAddTeam}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2.25} />
              Add Team
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
