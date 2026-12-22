import { CheckCircle2, Globe2, Shield, Trophy } from "lucide-react";
import type { Team } from "./types.ts";

interface TeamsStatsProps {
  teams: Team[];
}

export default function TeamsStats({ teams }: TeamsStatsProps) {
  const totalTeams = teams.length;
  const activeTeams = teams.filter((t) => t.status === "active").length;
  const inactiveTeams = totalTeams - activeTeams;
  const internationalTeams = teams.filter((t) => t.teamType === "international").length;
  const countriesCount = new Set(teams.map((t) => t.country.trim().toLowerCase())).size;

  const stats = [
    {
      label: "Total Teams",
      value: totalTeams,
      meta: `${inactiveTeams} inactive`,
      icon: Shield,
      iconWrap: "border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]",
    },
    {
      label: "Active Teams",
      value: activeTeams,
      meta:
        totalTeams > 0
          ? `${Math.round((activeTeams / totalTeams) * 100)}% match-ready`
          : "0% match-ready",
      icon: CheckCircle2,
      iconWrap: "border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]",
    },
    {
      label: "International",
      value: internationalTeams,
      meta: `${totalTeams - internationalTeams} domestic / franchise / club`,
      icon: Trophy,
      iconWrap: "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]",
    },
    {
      label: "Countries",
      value: countriesCount,
      meta: "Unique regions represented",
      icon: Globe2,
      iconWrap: "border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]",
    },
  ];

  return (
    <section
      aria-label="Teams overview statistics"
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
