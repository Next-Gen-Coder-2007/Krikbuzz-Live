import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Globe2,
  Pencil,
  RefreshCw,
  Ruler,
  Shield,
  Trophy,
} from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import TeamLogo from "../teams/TeamLogo.tsx";
import PlayerAvatar from "./PlayerAvatar.tsx";
import PlayerFormModal from "./PlayerFormModal.tsx";
import PlayerStatusBadge from "./PlayerStatusBadge.tsx";
import {
  BATTING_STYLE_LABELS,
  BOWLING_STYLE_LABELS,
  PLAYER_GENDER_LABELS,
  PLAYER_ROLE_LABELS,
  type Player,
  type PlayerWritePayload,
} from "./types.ts";

interface PlayerStatsResponse {
  playerId: string;
  summary: {
    matchesPlayed: number;
    batting: {
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      highestScore: number;
      timesOut: number;
      average: number;
      strikeRate: number;
      fifties: number;
      hundreds: number;
      ducks: number;
    };
    bowling: {
      wickets: number;
      legalBalls: number;
      overs: string;
      runsConceded: number;
      economy: number;
      wides: number;
      noBalls: number;
      bestBowling: string;
    };
  };
  matches: {
    matchId: string;
    title: string;
    format: string;
    status: string;
    venue: string;
    startTime: string;
    resultSummary: string | null;
    batting: {
      batted: boolean;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      isOut: boolean;
      strikeRate: number;
    };
    bowling: {
      overs: string;
      legalBalls: number;
      runsConceded: number;
      wickets: number;
      economy: number;
    };
  }[];
}

export default function PlayerDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [player, setPlayer] = useState<Player | null>(null);
  const [stats, setStats] = useState<PlayerStatsResponse | null>(null);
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
      const [playerRes, statsRes] = await Promise.all([
        api.get<{ player: Player }>(`/players/${id}`),
        api.get<PlayerStatsResponse>(`/players/${id}/stats`),
      ]);
      setPlayer(playerRes.data.player);
      setStats(statsRes.data);
    } catch (err) {
      setFetchError(getApiErrorMessage(err, "Failed to load player details."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleSave = async (payload: PlayerWritePayload) => {
    if (!player) return;
    setSaving(true);
    try {
      const { data } = await api.patch<{ player: Player }>(`/players/${player.id}`, payload);
      setPlayer(data.player);
      setEditOpen(false);
      showSuccess(`Player "${data.player.displayName}" updated.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to update player."));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl rounded-xl border border-[#E2E8F0] bg-white py-20 flex justify-center">
        <Loader size="md" text="Loading player career stats..." />
      </div>
    );
  }

  if (fetchError || !player) {
    return (
      <div className="mx-auto max-w-2xl flex flex-col items-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-6 py-12 text-center">
        <AlertCircle className="h-6 w-6 text-[#DC2626]" />
        <h2 className="mt-3 text-lg font-extrabold text-[#111827]">Could not load player</h2>
        <p className="mt-1 text-sm text-[#7F1D1D]">{fetchError || "Player not found."}</p>
        <div className="mt-5 flex items-center gap-2.5">
          <Link
            to="/admin/players"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#111827]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Players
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
          to="/admin/players"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#475569] hover:bg-[#F8FAFC] hover:text-[#111827]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Players
        </Link>

        <button
          type="button"
          onClick={() => setEditOpen(true)}
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
        >
          <Pencil className="h-4 w-4" strokeWidth={2} />
          Edit Player
        </button>
      </div>

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#111827] text-white">
        <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <PlayerAvatar
              name={player.displayName}
              imageUrl={player.profileImage}
              size="lg"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <PlayerStatusBadge status={player.status} />
                <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  {PLAYER_ROLE_LABELS[player.role]}
                </span>
                <span className="text-xs font-medium text-[#94A3B8]">
                  {PLAYER_GENDER_LABELS[player.gender]}
                </span>
              </div>
              <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                {player.displayName}
              </h2>
              <p className="text-sm text-[#94A3B8]">{player.fullName}</p>
            </div>
          </div>

          {player.team && (
            <Link
              to={`/admin/teams/${player.team.id}`}
              className="flex items-center gap-3 rounded-xl border border-white/15 bg-[#181F2E] px-4 py-3 hover:bg-white/10 transition-colors"
            >
              <TeamLogo
                name={player.team.name}
                shortName={player.team.shortName}
                accentColor={player.team.primaryColor || "#2563EB"}
                logoUrl={player.team.logo}
                size="sm"
              />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                  Team
                </p>
                <p className="text-sm font-extrabold text-white">{player.team.name}</p>
              </div>
            </Link>
          )}
        </div>
      </section>

      {s && (
        <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Matches", value: s.matchesPlayed, color: "text-[#111827]" },
            { label: "Total Runs", value: s.batting.runs, color: "text-[#2563EB]" },
            { label: "Wickets", value: s.bowling.wickets, color: "text-[#DC2626]" },
            { label: "Strike Rate", value: s.batting.strikeRate.toFixed(1), color: "text-[#059669]" },
            { label: "Economy", value: s.bowling.economy.toFixed(2), color: "text-[#6D28D9]" },
            { label: "4s / 6s", value: `${s.batting.fours} / ${s.batting.sixes}`, color: "text-[#D97706]" },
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

      {s && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#111827]">
              Batting Career Summary
            </h3>
            <div className="mt-4 grid grid-cols-3 gap-4 text-sm tabular-nums">
              <div><p className="text-[11px] text-[#64748B]">Runs</p><p className="font-extrabold text-[#111827]">{s.batting.runs}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Balls Faced</p><p className="font-extrabold text-[#111827]">{s.batting.balls}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Highest</p><p className="font-extrabold text-[#111827]">{s.batting.highestScore}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Average</p><p className="font-extrabold text-[#111827]">{s.batting.average.toFixed(2)}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Strike Rate</p><p className="font-extrabold text-[#111827]">{s.batting.strikeRate.toFixed(2)}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Times Out</p><p className="font-extrabold text-[#111827]">{s.batting.timesOut}</p></div>
              <div><p className="text-[11px] text-[#64748B]">50s / 100s</p><p className="font-extrabold text-[#111827]">{s.batting.fifties} / {s.batting.hundreds}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Fours / Sixes</p><p className="font-extrabold text-[#111827]">{s.batting.fours} / {s.batting.sixes}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Ducks</p><p className="font-extrabold text-[#111827]">{s.batting.ducks}</p></div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#111827]">
              Bowling Career Summary
            </h3>
            <div className="mt-4 grid grid-cols-3 gap-4 text-sm tabular-nums">
              <div><p className="text-[11px] text-[#64748B]">Wickets</p><p className="font-extrabold text-[#111827]">{s.bowling.wickets}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Overs</p><p className="font-extrabold text-[#111827]">{s.bowling.overs}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Runs Conceded</p><p className="font-extrabold text-[#111827]">{s.bowling.runsConceded}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Economy</p><p className="font-extrabold text-[#111827]">{s.bowling.economy.toFixed(2)}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Best Bowling</p><p className="font-extrabold text-[#111827]">{s.bowling.bestBowling}</p></div>
              <div><p className="text-[11px] text-[#64748B]">Wides / No-Balls</p><p className="font-extrabold text-[#111827]">{s.bowling.wides} / {s.bowling.noBalls}</p></div>
            </div>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
          <Trophy className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-extrabold text-[#111827]">
            Match-by-Match Contributions ({stats?.matches.length ?? 0})
          </h3>
        </div>
        {!stats || stats.matches.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-[#64748B]">
            This player hasn't recorded any match contributions yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-[0.1em] text-[#64748B]">
                  <th className="px-5 py-3">Match</th>
                  <th className="px-3 py-3">Format</th>
                  <th className="px-3 py-3 text-right">Batting</th>
                  <th className="px-3 py-3 text-right">4s / 6s</th>
                  <th className="px-3 py-3 text-right">SR</th>
                  <th className="px-5 py-3 text-right">Bowling</th>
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
                      <p className="text-[11px] text-[#64748B]">
                        {m.resultSummary || m.status.toUpperCase()} · {m.startTime.slice(0, 10)}
                      </p>
                    </td>
                    <td className="px-3 py-3 font-bold text-[#475569]">{m.format}</td>
                    <td className="px-3 py-3 text-right font-extrabold text-[#111827] tabular-nums">
                      {m.batting.batted
                        ? `${m.batting.runs}${m.batting.isOut ? "" : "*"} (${m.batting.balls})`
                        : "—"}
                    </td>
                    <td className="px-3 py-3 text-right text-[#475569] tabular-nums">
                      {m.batting.batted ? `${m.batting.fours}/${m.batting.sixes}` : "—"}
                    </td>
                    <td className="px-3 py-3 text-right text-[#475569] tabular-nums">
                      {m.batting.batted ? m.batting.strikeRate.toFixed(1) : "—"}
                    </td>
                    <td className="px-5 py-3 text-right font-extrabold text-[#111827] tabular-nums">
                      {m.bowling.legalBalls > 0
                        ? `${m.bowling.wickets}/${m.bowling.runsConceded} (${m.bowling.overs})`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
        <h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#111827]">
          Profile Information
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-start gap-2.5">
            <Globe2 className="mt-0.5 h-4 w-4 text-[#64748B]" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Nationality</p>
              <p className="text-sm font-bold text-[#111827]">
                {player.nationality} ({player.countryCode})
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Shield className="mt-0.5 h-4 w-4 text-[#64748B]" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Styles</p>
              <p className="text-sm font-bold text-[#111827]">
                {[
                  player.battingStyle !== "none" ? `${BATTING_STYLE_LABELS[player.battingStyle]} Bat` : null,
                  player.bowlingStyle !== "none" ? BOWLING_STYLE_LABELS[player.bowlingStyle] : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Not specified"}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Calendar className="mt-0.5 h-4 w-4 text-[#64748B]" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Date of Birth</p>
              <p className="text-sm font-bold text-[#111827] tabular-nums">
                {player.dateOfBirth || "Not specified"}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Ruler className="mt-0.5 h-4 w-4 text-[#64748B]" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Height</p>
              <p className="text-sm font-bold text-[#111827] tabular-nums">
                {player.height !== undefined ? `${player.height} cm` : "Not specified"}
              </p>
            </div>
          </div>
        </div>
        {player.biography && (
          <p className="mt-4 border-t border-[#E2E8F0] pt-4 text-sm leading-relaxed text-[#334155]">
            {player.biography}
          </p>
        )}
      </section>

      <PlayerFormModal
        open={editOpen}
        mode="edit"
        initialPlayer={player}
        existingPlayers={[player]}
        submitting={saving}
        onClose={() => {
          if (!saving) setEditOpen(false);
        }}
        onSave={(payload) => void handleSave(payload)}
      />
    </div>
  );
}
