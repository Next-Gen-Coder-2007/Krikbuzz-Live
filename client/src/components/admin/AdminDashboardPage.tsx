import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  BarChart3,
  CalendarDays,
  CircleDot,
  Radio,
  RefreshCw,
  Shield,
  Sparkles,
  Users,
  UserCog,
  Wifi,
} from "lucide-react";
import { api, getApiErrorMessage } from "../../api/client.ts";
import { useMessage } from "../../context/MessageContext.tsx";
import Loader from "../Loader.tsx";
import MatchStatusBadge, { MatchFormatBadge } from "./matches/MatchStatusBadge.tsx";
import type { AdminStatsResponse } from "./adminStatsTypes.ts";

interface AdminDashboardPageProps {
  userName: string;
}

export default function AdminDashboardPage({ userName }: AdminDashboardPageProps) {
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { showError } = useMessage();

  const fetchStats = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      try {
        const { data } = await api.get<AdminStatsResponse>("/admin/stats");
        setStats(data);
      } catch (err) {
        showError(getApiErrorMessage(err, "Failed to load admin overview statistics."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showError],
  );

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  if (loading && !stats) {
    return (
      <div className="flex justify-center rounded-xl border border-[#E2E8F0] bg-white py-20">
        <Loader size="md" text="Loading admin dashboard..." />
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center">
        <p className="text-sm font-bold text-[#111827]">Unable to load dashboard stats.</p>
        <button
          type="button"
          onClick={() => void fetchStats(true)}
          className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#111827] px-4 text-xs font-bold text-white cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  const { overview, recentMatches, system } = stats;

  const kpiCards = [
    {
      label: "Total Matches",
      value: overview.matches.total,
      sub: `${overview.matches.live} live · ${overview.matches.upcoming} upcoming`,
      icon: CalendarDays,
      accent: "text-[#2563EB] bg-[#EFF6FF] border-[#BFDBFE]",
      to: "/admin/matches",
    },
    {
      label: "Teams",
      value: overview.teams.total,
      sub: `${overview.teams.active} active`,
      icon: Shield,
      accent: "text-[#059669] bg-[#ECFDF5] border-[#A7F3D0]",
      to: "/admin/teams",
    },
    {
      label: "Players",
      value: overview.players.total,
      sub: `${overview.players.active} active`,
      icon: Users,
      accent: "text-[#7C3AED] bg-[#F5F3FF] border-[#DDD6FE]",
      to: "/admin/players",
    },
    {
      label: "Users",
      value: overview.users.total,
      sub: `${overview.users.admins} admin · ${overview.users.fans} fans`,
      icon: UserCog,
      accent: "text-[#D97706] bg-[#FFFBEB] border-[#FDE68A]",
      to: "/admin/users",
    },
    {
      label: "Balls Scored",
      value: overview.balls.total,
      sub: `${overview.balls.fours} fours · ${overview.balls.sixes} sixes · ${overview.balls.wickets} wkts`,
      icon: CircleDot,
      accent: "text-[#111827] bg-[#F1F5F9] border-[#CBD5E1]",
      to: "/admin/live-control",
    },
    {
      label: "AI Commentary",
      value: overview.commentary.total,
      sub: `${overview.commentary.gemini} Gemini · ${overview.commentary.fallback} template`,
      icon: Sparkles,
      accent: "text-[#6D28D9] bg-[#F5F3FF] border-[#DDD6FE]",
      to: "/admin/analytics",
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Operations Overview
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Welcome back, {userName}
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Live platform metrics, simulator state, and AI commentary health.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/admin/analytics"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-4 text-xs font-bold text-white hover:bg-[#1F2937] transition-colors"
          >
            <BarChart3 className="h-4 w-4" strokeWidth={2} />
            View Analytics
          </Link>
          <button
            type="button"
            onClick={() => void fetchStats(true)}
            disabled={refreshing}
            aria-label="Refresh stats"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} strokeWidth={2} />
          </button>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className="group rounded-xl border border-[#E2E8F0] bg-white p-5 transition-colors hover:border-[#94A3B8]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    {card.label}
                  </p>
                  <p className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] tabular-nums">
                    {card.value.toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#64748B] tabular-nums">{card.sub}</p>
                </div>
                <span
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${card.accent}`}
                >
                  <Icon className="h-5 w-5" strokeWidth={2} />
                </span>
              </div>
            </Link>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#111827] p-5 text-white">
          <div className="flex items-center gap-2 text-[#93C5FD]">
            <Radio className="h-4 w-4" strokeWidth={2.25} />
            <span className="text-[11px] font-bold uppercase tracking-[0.14em]">
              Demo Simulator
            </span>
          </div>
          <p className="mt-3 text-xl font-extrabold">
            {system.simulator.running ? "Running" : "Stopped"}
          </p>
          <p className="mt-1 text-xs text-[#94A3B8] tabular-nums">
            Interval: {(system.simulator.intervalMs / 1000).toFixed(1)}s · Generated:{" "}
            {system.simulator.deliveriesGenerated}
          </p>
          <Link
            to="/admin/ball-simulator"
            className="mt-4 inline-flex h-8 items-center rounded-md bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/20"
          >
            Manage Simulator
          </Link>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex items-center gap-2 text-[#059669]">
            <Wifi className="h-4 w-4" strokeWidth={2.25} />
            <span className="text-[11px] font-bold uppercase tracking-[0.14em]">
              WebSocket Live Feed
            </span>
          </div>
          <p className="mt-3 text-xl font-extrabold text-[#111827] tabular-nums">
            {system.websocket.totalConnections} connected
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            Active match rooms: {system.websocket.activeRooms}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex items-center gap-2 text-[#6D28D9]">
            <Activity className="h-4 w-4" strokeWidth={2.25} />
            <span className="text-[11px] font-bold uppercase tracking-[0.14em]">
              Gemini AI Engine
            </span>
          </div>
          <p className="mt-3 text-xl font-extrabold text-[#111827]">
            {system.gemini.configured ? system.gemini.model : "Not Configured"}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            Success: {system.gemini.successes} · Failures: {system.gemini.failures} · Pending:{" "}
            {system.commentaryQueue.pending}
          </p>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
          <h3 className="text-sm font-extrabold tracking-tight text-[#111827]">
            Recent Matches
          </h3>
          <Link
            to="/admin/matches"
            className="text-xs font-bold text-[#2563EB] hover:underline"
          >
            View all
          </Link>
        </div>

        {recentMatches.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-[#64748B]">No matches found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-[0.1em] text-[#64748B]">
                  <th className="px-5 py-3">Match</th>
                  <th className="px-3 py-3">Format</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Venue</th>
                  <th className="px-5 py-3 text-right">Start Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {recentMatches.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3 font-bold text-[#111827]">{m.title}</td>
                    <td className="px-3 py-3">
                      <MatchFormatBadge format={m.format} />
                    </td>
                    <td className="px-3 py-3">
                      <MatchStatusBadge status={m.status} />
                    </td>
                    <td className="px-3 py-3 text-[#475569]">{m.venue}</td>
                    <td className="px-5 py-3 text-right font-medium text-[#64748B] tabular-nums">
                      {new Date(m.startTime).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
