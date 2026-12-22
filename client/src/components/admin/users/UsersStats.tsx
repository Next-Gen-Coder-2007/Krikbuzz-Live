import { CalendarClock, ShieldCheck, UserCog, Users } from "lucide-react";
import type { ManagedUser } from "./types.ts";

interface UsersStatsProps {
  users: ManagedUser[];
}

export default function UsersStats({ users }: UsersStatsProps) {
  const totalUsers = users.length;
  const admins = users.filter((u) => u.role === "admin").length;
  const fans = totalUsers - admins;
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recentUsers = users.filter((u) => Date.parse(u.createdAt) >= thirtyDaysAgo).length;

  const stats = [
    {
      label: "Total Users",
      value: totalUsers,
      meta: "Registered accounts",
      icon: Users,
      iconWrap: "border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]",
    },
    {
      label: "Admins",
      value: admins,
      meta: "Console access enabled",
      icon: ShieldCheck,
      iconWrap: "border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]",
    },
    {
      label: "Fans",
      value: fans,
      meta:
        totalUsers > 0
          ? `${Math.round((fans / totalUsers) * 100)}% of accounts`
          : "0% of accounts",
      icon: UserCog,
      iconWrap: "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]",
    },
    {
      label: "Joined (30d)",
      value: recentUsers,
      meta: "New accounts last 30 days",
      icon: CalendarClock,
      iconWrap: "border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]",
    },
  ];

  return (
    <section
      aria-label="Users overview statistics"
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
