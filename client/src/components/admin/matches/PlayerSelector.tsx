import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import Loader from "../../Loader.tsx";
import PlayerAvatar from "../players/PlayerAvatar.tsx";
import TeamLogo from "../teams/TeamLogo.tsx";
import { ROLE_SHORT_LABELS, type MatchPlayerRef, type MatchTeamRef } from "./types.ts";

interface PlayerSelectorProps {
  team: MatchTeamRef | undefined;
  players: MatchPlayerRef[];
  selectedPlayerIds: string[];
  loading: boolean;
  onTogglePlayer: (playerId: string) => void;
  error?: string | undefined;
}

const MAX_XI = 11;

export default function PlayerSelector({
  team,
  players,
  selectedPlayerIds,
  loading,
  onTogglePlayer,
  error,
}: PlayerSelectorProps) {
  const [search, setSearch] = useState("");

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) =>
        p.displayName.toLowerCase().includes(q) ||
        p.fullName.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q),
    );
  }, [players, search]);

  const count = selectedPlayerIds.length;
  const isFull = count >= MAX_XI;

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {team ? (
            <TeamLogo
              name={team.name}
              shortName={team.shortName}
              accentColor={team.primaryColor || "#2563EB"}
              logoUrl={team.logo}
              size="sm"
            />
          ) : (
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-dashed border-[#CBD5E1] bg-white text-[11px] font-bold text-[#94A3B8]">
              XI
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-[#111827]">
              {team ? `${team.name} Playing XI` : "Select a team first"}
            </p>
            <p className="text-[11px] font-medium text-[#64748B]">
              {team ? "Choose up to 11 squad players" : "Roster appears after picking a team"}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${
            count === MAX_XI
              ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
              : "border-[#CBD5E1] bg-white text-[#334155]"
          }`}
        >
          {count} / {MAX_XI}
        </span>
      </div>

      {team && players.length > 0 && (
        <div className="border-b border-[#E2E8F0] px-3 py-2">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
              strokeWidth={2}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${team.shortName} players...`}
              aria-label={`Search ${team.name} players`}
              className="h-8 w-full rounded-md border border-[#E2E8F0] bg-[#F8FAFC] pl-8 pr-8 text-xs text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:bg-white focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-3 w-3" strokeWidth={2} />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="max-h-72 flex-1 overflow-y-auto p-3">
        {!team ? (
          <p className="py-8 text-center text-xs font-medium text-[#94A3B8]">
            Pick a team above to load its players.
          </p>
        ) : loading ? (
          <div className="flex justify-center py-8">
            <Loader size="sm" text={`Loading ${team.shortName} squad...`} />
          </div>
        ) : players.length === 0 ? (
          <p className="py-8 text-center text-xs font-medium text-[#64748B]">
            No players are assigned to <strong className="text-[#111827]">{team.name}</strong> yet.
            Assign players from the Players page.
          </p>
        ) : filteredPlayers.length === 0 ? (
          <p className="py-8 text-center text-xs font-medium text-[#64748B]">
            No players match "{search}".
          </p>
        ) : (
          <div className="space-y-1.5">
            {filteredPlayers.map((player) => {
              const selected = selectedPlayerIds.includes(player.id);
              const blocked = !selected && isFull;
              return (
                <button
                  key={player.id}
                  type="button"
                  disabled={blocked}
                  onClick={() => onTogglePlayer(player.id)}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? "border-[#2563EB] bg-[#EFF6FF]"
                      : blocked
                        ? "border-[#E2E8F0] bg-[#F8FAFC] opacity-45 cursor-not-allowed"
                        : "border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] cursor-pointer"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <PlayerAvatar
                      name={player.displayName}
                      imageUrl={player.profileImage}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#111827]">
                        {player.displayName}
                      </p>
                      <p className="truncate text-[11px] font-medium text-[#64748B]">
                        {player.fullName}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-extrabold text-[#475569]">
                      {ROLE_SHORT_LABELS[player.role]}
                    </span>
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded border ${
                        selected
                          ? "border-[#2563EB] bg-[#2563EB] text-white"
                          : "border-[#CBD5E1] bg-white"
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && (
        <p className="border-t border-[#FECACA] bg-[#FEF2F2] px-4 py-2 text-xs font-medium text-[#DC2626]">
          {error}
        </p>
      )}
    </div>
  );
}
