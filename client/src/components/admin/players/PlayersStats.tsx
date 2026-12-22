import { Award, CheckCircle2, Globe2, Users } from "lucide-react";
import type { Player } from "./types.ts";

interface PlayersStatsProps {
  players: Player[];
}

export default function PlayersStats({ players }: PlayersStatsProps) {
  const totalPlayers = players.length;
  const activePlayers = players.filter((p) => p.status === "active").length;
  const allRounders = players.filter((p) => p.role === "all_rounder").length;
  const nationalitiesCount = new Set(
    players.map((p) => p.nationality.trim().toLowerCase()),
  ).size;
  const otherStatuses = totalPlayers - activePlayers;

  const stats = [
    {
      label: "Total Players",
      value: totalPlayers,
      meta: `${otherStatuses} inactive / retired / suspended`,
      icon: Users,
      iconWrap: "border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]",
    },
    {
      label: "Active Players",
      value: activePlayers,
      meta:
        totalPlayers > 0
          ? `${Math.round((activePlayers / totalPlayers) * 100)}% available`
          : "0% available",
      icon: CheckCircle2,
      iconWrap: "border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]",
    },
    {
      label: "All-Rounders",
      value: allRounders,
      meta: `${totalPlayers - allRounders} specialists`,
      icon: Award,
      iconWrap: "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]",
    },
    {
      label: "Nationalities",
      value: nationalitiesCount,
      meta: "Unique countries represented",
      icon: Globe2,
      iconWrap: "border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]",
    },
  ];

  return (
    <section
      aria-label="Players overview statistics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {stats.map((stat) => {
        const Icon = stat.icon;
        return (
          <div
            key={stat.label}
            className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 transition-colors hover:border-[#CBD5E1]"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748B]">
                {stat.label}
              </p>
              <span
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${stat.iconWrap}`}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
              </span>
            </div>

            <div className="mt-4">
              <p className="text-3xl font-extrabold tracking-tight text-[#111827] tabular-nums">
                {stat.value}
              </p>
              <p className="mt-1 text-xs font-medium text-[#64748B] tabular-nums">
                {stat.meta}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
