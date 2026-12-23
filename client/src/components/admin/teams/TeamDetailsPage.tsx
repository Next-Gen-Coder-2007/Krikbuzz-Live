import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Globe2,
  MapPin,
  Pencil,
  RefreshCw,
  Trophy,
  Users,
} from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import PlayerAvatar from "../players/PlayerAvatar.tsx";
import { PLAYER_ROLE_LABELS, type PlayerRole } from "../players/types.ts";
import TeamFormModal from "./TeamFormModal.tsx";
import TeamLogo from "./TeamLogo.tsx";
import TeamStatusBadge from "./TeamStatusBadge.tsx";
import { TEAM_TYPE_LABELS, type Team, type TeamWritePayload } from "./types.ts";

interface TeamStatsResponse {
  teamId: string;
  summary: {
    matches: {
      total: number;
      completed: number;
      won: number;
      lost: number;
      tied: number;
      live: number;
      upcoming: number;
      winRate: number;
    };
    batting: {
      innings: number;
      totalRuns: number;
      wicketsLost: number;
      highestTotal: number;
      lowestTotal: number;
      fours: number;
      sixes: number;
      runRate: number;
    };
    bowling: {
      innings: number;
      wicketsTaken: number;
      runsConceded: number;
      economy: number;
    };
    squadCount: number;
    roles: Record<string, number>;
  };
  formatBreakdown: {
    T20: { played: number; won: number; lost: number; tied: number };
    ODI: { played: number; won: number; lost: number; tied: number };
    TEST: { played: number; won: number; lost: number; tied: number };
  };
  squad: {
    id: string;
    fullName: string;
    displayName: string;
    role: PlayerRole;
    status: string;
    profileImage: string;
  }[];
  matches: {
    matchId: string;
    title: string;
    format: string;
    status: string;
    venue: string;
    startTime: string;
    outcome: "WON" | "LOST" | "TIED" | "LIVE" | "UPCOMING" | "COMPLETED";
    resultSummary: string | null;
  }[];
}

const OUTCOME_BADGE: Record<string, string> = {
  WON: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
  LOST: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
  TIED: "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]",
  LIVE: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]",
  UPCOMING: "border-[#CBD5E1] bg-[#F8FAFC] text-[#475569]",
  COMPLETED: "border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]",
};

export default function TeamDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [team, setTeam] = useState<Team | null>(null);
  const [stats, setStats] = useState<TeamStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const { showError, showSuccess } = useMessage();

  const fetchData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setFetchError(null);
    try {
      const [teamRes, statsRes] = await Promise.all([
        api.get<{ team: Team }>(`/teams/${id}`),
        api.get<TeamStatsResponse>(`/teams/${id}/stats`),
      ]);
      setTeam(teamRes.data.team);
      setStats(statsRes.data);
    } catch (err) {
      setFetchError(getApiErrorMessage(err, "Failed to load team details."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleSave = async (payload: TeamWritePayload) => {
    if (!team) return;
    setSaving(true);
    try {
      const { data } = await api.patch<{ team: Team }>(`/teams/${team.id}`, payload);
      setTeam(data.team);
      setEditOpen(false);
      showSuccess(`Team "${data.team.name}" updated.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to update team."));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl rounded-xl border border-[#E2E8F0] bg-white py-20 flex justify-center">
        <Loader size="md" text="Loading team statistics..." />
      </div>
    );
  }

  if (fetchError || !team) {
    return (
      <div className="mx-auto max-w-2xl flex flex-col items-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-6 py-12 text-center">
        <AlertCircle className="h-6 w-6 text-[#DC2626]" />
        <h2 className="mt-3 text-lg font-extrabold text-[#111827]">Could not load team</h2>
        <p className="mt-1 text-sm text-[#7F1D1D]">{fetchError || "Team not found."}</p>
        <div className="mt-5 flex items-center gap-2.5">
          <Link
            to="/admin/teams"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#111827]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Teams
          </Link>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-4 text-sm font-semibold text-white cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const s = stats?.summary;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/admin/teams"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#475569] hover:bg-[#F8FAFC] hover:text-[#111827]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Teams
        </Link>

        <button
          type="button"
          onClick={() => setEditOpen(true)}
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
        >
          <Pencil className="h-4 w-4" strokeWidth={2} />
          Edit Team
        </button>
      </div>

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#111827] text-white">
        <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <TeamLogo
              name={team.name}
              shortName={team.shortName}
              accentColor={team.primaryColor || "#2563EB"}
              logoUrl={team.logo}
              size="lg"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <TeamStatusBadge status={team.status} />
                <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  {TEAM_TYPE_LABELS[team.teamType]}
                </span>
                <span className="text-xs font-medium text-[#94A3B8]">
                  {team.shortName} · {team.country}
                </span>
              </div>
              <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                {team.name}
              </h2>
              {team.homeGround && (
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#94A3B8]">
                  <MapPin className="h-3.5 w-3.5" />
                  {team.homeGround}
                </p>
              )}
            </div>
          </div>

          {s && (
            <div className="rounded-xl border border-white/15 bg-[#181F2E] px-5 py-3.5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
                Win Rate
              </p>
              <p className="mt-0.5 text-3xl font-extrabold text-[#FCD34D] tabular-nums">
                {s.matches.winRate}%
              </p>
              <p className="text-[11px] font-semibold text-[#CBD5E1] tabular-nums">
                {s.matches.won}W · {s.matches.lost}L · {s.matches.tied}T
              </p>
            </div>
          )}
        </div>
      </section>

      {s && (
        <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Matches", value: s.matches.total, color: "text-[#111827]" },
            { label: "Wins", value: s.matches.won, color: "text-[#059669]" },
            { label: "Total Runs", value: s.batting.totalRuns, color: "text-[#2563EB]" },
            { label: "Wickets Taken", value: s.bowling.wicketsTaken, color: "text-[#DC2626]" },
            { label: "Highest Total", value: s.batting.highestTotal, color: "text-[#6D28D9]" },
            { label: "Squad Size", value: s.squadCount, color: "text-[#D97706]" },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                {kpi.label}
              </p>
              <p className={`mt-1.5 text-2xl font-extrabold tabular-nums ${kpi.color}`}>
                {kpi.value}
              </p>
            </div>
          ))}
        </section>
      )}

      {s && stats && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#111827]">
              Batting Totals
            </h3>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm tabular-nums">
              <div><p className="text-[11px] text-[#64748B]">Innings</p><p className="font-extrabold text-[#111827]">{s.batting.innings}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Run Rate</p><p className="font-extrabold text-[#111827]">{s.batting.runRate.toFixed(2)}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Highest / Lowest</p><p className="font-extrabold text-[#111827]">{s.batting.highestTotal} / {s.batting.lowestTotal}</p></div>
              <div><p className="text-[11px] text-[#64748B]">4s / 6s</p><p className="font-extrabold text-[#111827]">{s.batting.fours} / {s.batting.sixes}</p></div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#111827]">
              Bowling Totals
            </h3>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm tabular-nums">
              <div><p className="text-[11px] text-[#64748B]">Innings</p><p className="font-extrabold text-[#111827]">{s.bowling.innings}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Economy</p><p className="font-extrabold text-[#111827]">{s.bowling.economy.toFixed(2)}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Wickets Taken</p><p className="font-extrabold text-[#111827]">{s.bowling.wicketsTaken}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Runs Conceded</p><p className="font-extrabold text-[#111827]">{s.bowling.runsConceded}</p></div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#111827]">
              Format Record
            </h3>
            <div className="mt-3 space-y-2.5 text-xs tabular-nums">
              {(["T20", "ODI", "TEST"] as const).map((fmt) => {
                const row = stats.formatBreakdown[fmt];
                return (
                  <div
                    key={fmt}
                    className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2"
                  >
                    <span className="font-extrabold text-[#111827]">{fmt}</span>
                    <span className="font-semibold text-[#475569]">
                      {row.played} P · {row.won} W · {row.lost} L · {row.tied} T
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
          <Trophy className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-extrabold text-[#111827]">
            Match History ({stats?.matches.length ?? 0})
          </h3>
        </div>
        {!stats || stats.matches.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-[#64748B]">
            No matches recorded for this team yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-[0.1em] text-[#64748B]">
                  <th className="px-5 py-3">Match</th>
                  <th className="px-3 py-3">Format</th>
                  <th className="px-3 py-3">Result</th>
                  <th className="px-3 py-3">Venue</th>
                  <th className="px-5 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {stats.matches.map((m) => (
                  <tr key={m.matchId} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3">
                      <Link
                        to={`/admin/matches/${m.matchId}`}
                        className="font-bold text-[#2563EB] hover:underline"
                      >
                        {m.title}
                      </Link>
                      {m.resultSummary && (
                        <p className="text-[11px] text-[#64748B]">{m.resultSummary}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 font-bold text-[#475569]">{m.format}</td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${OUTCOME_BADGE[m.outcome]}`}
                      >
                        {m.outcome}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-[#475569]">{m.venue}</td>
                    <td className="px-5 py-3 text-right font-medium text-[#64748B] tabular-nums">
                      {m.startTime.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#059669]" />
            <h3 className="text-sm font-extrabold text-[#111827]">
              Squad Roster ({stats?.squad.length ?? 0})
            </h3>
          </div>
        </div>
        {!stats || stats.squad.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-[#64748B]">
            No players assigned to this team yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] sm:grid-cols-2 sm:divide-y-0">
            {stats.squad.map((p) => (
              <Link
                key={p.id}
                to={`/admin/players/${p.id}`}
                className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-3 hover:bg-[#F8FAFC] sm:odd:border-r"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <PlayerAvatar name={p.displayName} imageUrl={p.profileImage} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#111827]">{p.displayName}</p>
                    <p className="truncate text-xs text-[#64748B]">{p.fullName}</p>
                  </div>
                </div>
                <span className="shrink-0 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-bold text-[#475569]">
                  {PLAYER_ROLE_LABELS[p.role]}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-start gap-2.5">
            <Globe2 className="mt-0.5 h-4 w-4 text-[#64748B]" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Country</p>
              <p className="text-sm font-bold text-[#111827]">
                {team.country} ({team.countryCode})
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Calendar className="mt-0.5 h-4 w-4 text-[#64748B]" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Founded</p>
              <p className="text-sm font-bold text-[#111827] tabular-nums">
                {team.foundedYear ?? "Not specified"}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 text-[#64748B]" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Home Ground</p>
              <p className="text-sm font-bold text-[#111827]">
                {team.homeGround || "Not specified"}
              </p>
            </div>
          </div>
        </div>
        {team.description && (
          <p className="mt-4 border-t border-[#E2E8F0] pt-4 text-sm leading-relaxed text-[#334155]">
            {team.description}
          </p>
        )}
      </section>

      <TeamFormModal
        open={editOpen}
        mode="edit"
        initialTeam={team}
        existingTeams={[team]}
        submitting={saving}
        onClose={() => {
          if (!saving) setEditOpen(false);
        }}
        onSave={(payload) => void handleSave(payload)}
      />
    </div>
  );
}
