import { useMemo, useState } from "react";
import { Eye, Pencil, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import PlayerAvatar from "./PlayerAvatar.tsx";
import PlayerStatusBadge from "./PlayerStatusBadge.tsx";
import {
  BATTING_STYLE_LABELS,
  BOWLING_STYLE_LABELS,
  PLAYER_GENDERS,
  PLAYER_GENDER_LABELS,
  PLAYER_ROLES,
  PLAYER_ROLE_LABELS,
  PLAYER_STATUSES,
  type Player,
  type PlayerGender,
  type PlayerRole,
  type PlayerStatus,
} from "./types.ts";

interface PlayersTableProps {
  players: Player[];
  onAddPlayer: () => void;
  onViewPlayer: (player: Player) => void;
  onEditPlayer: (player: Player) => void;
  onDeletePlayer: (player: Player) => void;
}

export default function PlayersTable({
  players,
  onAddPlayer,
  onViewPlayer,
  onEditPlayer,
  onDeletePlayer,
}: PlayersTableProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PlayerStatus | "all">("all");
  const [roleFilter, setRoleFilter] = useState<PlayerRole | "all">("all");
  const [genderFilter, setGenderFilter] = useState<PlayerGender | "all">("all");
  const [nationalityFilter, setNationalityFilter] = useState<string>("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");

  const nationalities = useMemo(() => {
    return Array.from(new Set(players.map((p) => p.nationality))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [players]);

  const teams = useMemo(() => {
    const map = new Map<string, { id: string; name: string; shortName: string }>();
    for (const p of players) {
      if (p.team) map.set(p.team.id, p.team);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return players.filter((player) => {
      if (statusFilter !== "all" && player.status !== statusFilter) return false;
      if (roleFilter !== "all" && player.role !== roleFilter) return false;
      if (genderFilter !== "all" && player.gender !== genderFilter) return false;
      if (nationalityFilter !== "all" && player.nationality !== nationalityFilter) return false;
      if (teamFilter === "unassigned" && player.team) return false;
      if (teamFilter !== "all" && teamFilter !== "unassigned" && player.team?.id !== teamFilter) {
        return false;
      }

      if (!query) return true;
      return (
        player.fullName.toLowerCase().includes(query) ||
        player.displayName.toLowerCase().includes(query) ||
        player.slug.toLowerCase().includes(query) ||
        player.nationality.toLowerCase().includes(query) ||
        player.countryCode.toLowerCase().includes(query) ||
        (player.state?.toLowerCase().includes(query) ?? false) ||
        (player.city?.toLowerCase().includes(query) ?? false) ||
        (player.team?.name.toLowerCase().includes(query) ?? false) ||
        (player.team?.shortName.toLowerCase().includes(query) ?? false)
      );
    });
  }, [players, search, statusFilter, roleFilter, genderFilter, nationalityFilter, teamFilter]);

  const hasFilters =
    search.trim() !== "" ||
    statusFilter !== "all" ||
    roleFilter !== "all" ||
    genderFilter !== "all" ||
    nationalityFilter !== "all" ||
    teamFilter !== "all";

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setRoleFilter("all");
    setGenderFilter("all");
    setNationalityFilter("all");
    setTeamFilter("all");
  };

  return (
    <section
      aria-label="Players directory"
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
              placeholder="Search player name, nationality..."
              aria-label="Search players"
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
              onChange={(e) => setStatusFilter(e.target.value as PlayerStatus | "all")}
              aria-label="Filter by status"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Statuses</option>
              {PLAYER_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as PlayerRole | "all")}
              aria-label="Filter by role"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Roles</option>
              {PLAYER_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>

            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value as PlayerGender | "all")}
              aria-label="Filter by gender"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Genders</option>
              {PLAYER_GENDERS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>

            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              aria-label="Filter by team"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Teams</option>
              <option value="unassigned">Unassigned</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.shortName})
                </option>
              ))}
            </select>

            <select
              value={nationalityFilter}
              onChange={(e) => setNationalityFilter(e.target.value)}
              aria-label="Filter by nationality"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Nationalities</option>
              {nationalities.map((nat) => (
                <option key={nat} value={nat}>
                  {nat}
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
            Showing <span className="font-bold text-[#111827]">{filteredPlayers.length}</span> of{" "}
            <span className="font-bold text-[#111827]">{players.length}</span> players
          </p>
          {hasFilters && (
            <span className="rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
              Filtered
            </span>
          )}
        </div>
      </div>

      {filteredPlayers.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                <th scope="col" className="px-5 py-3.5">
                  Player
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Role
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Team
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Nationality
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Styles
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
              {filteredPlayers.map((player) => (
                <tr key={player.id} className="transition-colors hover:bg-[#F8FAFC]">
                  <td className="px-5 py-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <PlayerAvatar
                        name={player.displayName}
                        imageUrl={player.profileImage}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[#111827]">{player.displayName}</p>
                        <p className="truncate text-xs font-medium text-[#64748B]">
                          {player.fullName} · {PLAYER_GENDER_LABELS[player.gender]}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3.5">
                    <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-bold text-[#111827] whitespace-nowrap">
                      {PLAYER_ROLE_LABELS[player.role]}
                    </span>
                  </td>

                  <td className="px-4 py-3.5">
                    {player.team ? (
                      <span className="inline-flex items-center rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-xs font-bold text-[#1D4ED8] whitespace-nowrap">
                        {player.team.shortName}
                      </span>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">Unassigned</span>
                    )}
                  </td>

                  <td className="px-4 py-3.5">
                    <div>
                      <span className="font-medium text-[#334155]">{player.nationality}</span>
                      <span className="ml-1.5 text-xs font-bold text-[#94A3B8] tabular-nums">
                        {player.countryCode}
                      </span>
                    </div>
                    {(player.city || player.state) && (
                      <p className="text-xs text-[#64748B]">
                        {[player.city, player.state].filter(Boolean).join(", ")}
                      </p>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-xs font-medium text-[#475569]">
                    {player.battingStyle !== "none" && (
                      <p>{BATTING_STYLE_LABELS[player.battingStyle]} Bat</p>
                    )}
                    {player.bowlingStyle !== "none" && (
                      <p className="text-[#64748B]">{BOWLING_STYLE_LABELS[player.bowlingStyle]}</p>
                    )}
                    {player.battingStyle === "none" && player.bowlingStyle === "none" && (
                      <p className="text-[#94A3B8]">—</p>
                    )}
                  </td>

                  <td className="px-4 py-3.5">
                    <PlayerStatusBadge status={player.status} />
                  </td>

                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onViewPlayer(player)}
                        aria-label={`View ${player.displayName}`}
                        title="View details"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] cursor-pointer"
                      >
                        <Eye className="h-4 w-4" strokeWidth={2} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditPlayer(player)}
                        aria-label={`Edit ${player.displayName}`}
                        title="Edit player"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" strokeWidth={2} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePlayer(player)}
                        aria-label={`Delete ${player.displayName}`}
                        title="Delete player"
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
            {players.length === 0 ? "No players yet" : "No matching players found"}
          </h3>
          <p className="mt-1 max-w-sm text-sm text-[#64748B]">
            {hasFilters
              ? "Try adjusting your search query or clearing the active filters."
              : "Add your first cricket player to get started."}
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
              onClick={onAddPlayer}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2.25} />
              Add Player
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
