import { useEffect, useState } from "react";
import { BarChart3, Calendar, Globe2, Link2, Pencil, Ruler, Shield, Trophy, Users } from "lucide-react";
import { api } from "../../../api/client.ts";
import Loader from "../../Loader.tsx";
import Modal from "../../Modal.tsx";
import TeamLogo from "../teams/TeamLogo.tsx";
import PlayerAvatar from "./PlayerAvatar.tsx";
import PlayerStatusBadge from "./PlayerStatusBadge.tsx";
import {
  BATTING_STYLE_LABELS,
  BOWLING_STYLE_LABELS,
  PLAYER_GENDER_LABELS,
  PLAYER_ROLE_LABELS,
  type Player,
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

interface PlayerViewModalProps {
  player: Player | null;
  onClose: () => void;
  onEdit: (player: Player) => void;
}

export default function PlayerViewModal({ player, onClose, onEdit }: PlayerViewModalProps) {
  const [tab, setTab] = useState<"overview" | "stats">("stats");
  const [stats, setStats] = useState<PlayerStatsResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  useEffect(() => {
    if (!player) {
      setStats(null);
      return;
    }
    let active = true;
    setLoadingStats(true);
    setTab("stats");
    api
      .get<PlayerStatsResponse>(`/players/${player.id}/stats`)
      .then(({ data }) => {
        if (active) setStats(data);
      })
      .catch(() => {
        if (active) setStats(null);
      })
      .finally(() => {
        if (active) setLoadingStats(false);
      });
    return () => {
      active = false;
    };
  }, [player]);

  return (
    <Modal
      open={Boolean(player)}
      onClose={onClose}
      size="xl"
      bodyClassName="p-0"
      icon={
        player && (
          <PlayerAvatar
            name={player.displayName}
            imageUrl={player.profileImage}
            size="lg"
          />
        )
      }
      title={player ? player.displayName : "Player Details"}
      description={
        player && (
          <span className="inline-flex flex-wrap items-center gap-2 pt-0.5">
            <PlayerStatusBadge status={player.status} />
            <span className="text-xs font-semibold text-[#64748B]">
              {player.fullName} · {PLAYER_ROLE_LABELS[player.role]} ·{" "}
              {PLAYER_GENDER_LABELS[player.gender]}
            </span>
          </span>
        )
      }
      footer={
        player && (
          <>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(player);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Pencil className="h-4 w-4" strokeWidth={2} />
              Edit Player
            </button>
          </>
        )
      }
    >
      {player && (
        <div>
          <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-2.5 sm:px-6">
            <button
              type="button"
              onClick={() => setTab("stats")}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold cursor-pointer ${
                tab === "stats"
                  ? "bg-[#111827] text-white"
                  : "text-[#475569] hover:bg-[#E2E8F0]"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Career Stats & Matches
            </button>
            <button
              type="button"
              onClick={() => setTab("overview")}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold cursor-pointer ${
                tab === "overview"
                  ? "bg-[#111827] text-white"
                  : "text-[#475569] hover:bg-[#E2E8F0]"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Profile Details
            </button>
          </div>

          {tab === "stats" ? (
            <div className="max-h-[65vh] overflow-y-auto p-5 space-y-5 sm:p-6">
              {loadingStats ? (
                <div className="flex justify-center py-12">
                  <Loader size="md" text="Calculating career stats..." />
                </div>
              ) : !stats ? (
                <p className="py-10 text-center text-sm text-[#64748B]">
                  Unable to load career statistics.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {[
                      { label: "Matches", value: stats.summary.matchesPlayed, accent: "text-[#111827]" },
                      { label: "Total Runs", value: stats.summary.batting.runs, accent: "text-[#2563EB]" },
                      { label: "Wickets", value: stats.summary.bowling.wickets, accent: "text-[#DC2626]" },
                      { label: "Strike Rate", value: stats.summary.batting.strikeRate.toFixed(1), accent: "text-[#059669]" },
                      { label: "Economy", value: stats.summary.bowling.economy.toFixed(2), accent: "text-[#6D28D9]" },
                      { label: "4s / 6s", value: `${stats.summary.batting.fours} / ${stats.summary.batting.sixes}`, accent: "text-[#D97706]" },
                    ].map((kpi) => (
                      <div
                        key={kpi.label}
                        className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                          {kpi.label}
                        </p>
                        <p className={`mt-1 text-xl font-extrabold tabular-nums ${kpi.accent}`}>
                          {kpi.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                      <h4 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#111827]">
                        Batting Career
                      </h4>
                      <div className="mt-3 grid grid-cols-3 gap-3 text-xs tabular-nums">
                        <div><p className="text-[#64748B]">Runs</p><p className="font-extrabold text-[#111827]">{stats.summary.batting.runs}</p></div>
                        <div><p className="text-[#64748B]">Balls</p><p className="font-extrabold text-[#111827]">{stats.summary.batting.balls}</p></div>
                        <div><p className="text-[#64748B]">Highest</p><p className="font-extrabold text-[#111827]">{stats.summary.batting.highestScore}</p></div>
                        <div><p className="text-[#64748B]">Average</p><p className="font-extrabold text-[#111827]">{stats.summary.batting.average.toFixed(2)}</p></div>
                        <div><p className="text-[#64748B]">Strike Rate</p><p className="font-extrabold text-[#111827]">{stats.summary.batting.strikeRate.toFixed(2)}</p></div>
                        <div><p className="text-[#64748B]">Outs</p><p className="font-extrabold text-[#111827]">{stats.summary.batting.timesOut}</p></div>
                        <div><p className="text-[#64748B]">50s / 100s</p><p className="font-extrabold text-[#111827]">{stats.summary.batting.fifties} / {stats.summary.batting.hundreds}</p></div>
                        <div><p className="text-[#64748B]">4s / 6s</p><p className="font-extrabold text-[#111827]">{stats.summary.batting.fours} / {stats.summary.batting.sixes}</p></div>
                        <div><p className="text-[#64748B]">Ducks</p><p className="font-extrabold text-[#111827]">{stats.summary.batting.ducks}</p></div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                      <h4 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#111827]">
                        Bowling Career
                      </h4>
                      <div className="mt-3 grid grid-cols-3 gap-3 text-xs tabular-nums">
                        <div><p className="text-[#64748B]">Wickets</p><p className="font-extrabold text-[#111827]">{stats.summary.bowling.wickets}</p></div>
                        <div><p className="text-[#64748B]">Overs</p><p className="font-extrabold text-[#111827]">{stats.summary.bowling.overs}</p></div>
                        <div><p className="text-[#64748B]">Runs</p><p className="font-extrabold text-[#111827]">{stats.summary.bowling.runsConceded}</p></div>
                        <div><p className="text-[#64748B]">Economy</p><p className="font-extrabold text-[#111827]">{stats.summary.bowling.economy.toFixed(2)}</p></div>
                        <div><p className="text-[#64748B]">Best</p><p className="font-extrabold text-[#111827]">{stats.summary.bowling.bestBowling}</p></div>
                        <div><p className="text-[#64748B]">Wd / Nb</p><p className="font-extrabold text-[#111827]">{stats.summary.bowling.wides} / {stats.summary.bowling.noBalls}</p></div>
                      </div>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                    <div className="flex items-center gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                      <Trophy className="h-4 w-4 text-[#2563EB]" />
                      <h4 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#111827]">
                        Match-by-Match Contributions ({stats.matches.length})
                      </h4>
                    </div>
                    {stats.matches.length === 0 ? (
                      <p className="px-4 py-8 text-center text-xs text-[#64748B]">
                        This player hasn't recorded any batting or bowling events yet.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-[0.1em] text-[#64748B]">
                              <th className="px-4 py-2.5">Match</th>
                              <th className="px-2 py-2.5">Format</th>
                              <th className="px-2 py-2.5 text-right">Batting</th>
                              <th className="px-2 py-2.5 text-right">4s/6s</th>
                              <th className="px-4 py-2.5 text-right">Bowling</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E8F0]">
                            {stats.matches.map((m) => (
                              <tr key={m.matchId} className="hover:bg-[#F8FAFC]">
                                <td className="px-4 py-2.5">
                                  <p className="font-bold text-[#111827]">{m.title}</p>
                                  <p className="text-[11px] text-[#64748B]">
                                    {m.resultSummary || m.status.toUpperCase()} ·{" "}
                                    {m.startTime.slice(0, 10)}
                                  </p>
                                </td>
                                <td className="px-2 py-2.5 font-bold text-[#475569]">
                                  {m.format}
                                </td>
                                <td className="px-2 py-2.5 text-right font-extrabold text-[#111827] tabular-nums">
                                  {m.batting.batted
                                    ? `${m.batting.runs}${m.batting.isOut ? "" : "*"} (${m.batting.balls})`
                                    : "—"}
                                </td>
                                <td className="px-2 py-2.5 text-right text-[#475569] tabular-nums">
                                  {m.batting.batted ? `${m.batting.fours}/${m.batting.sixes}` : "—"}
                                </td>
                                <td className="px-4 py-2.5 text-right font-extrabold text-[#111827] tabular-nums">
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
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] sm:grid-cols-2 sm:divide-y-0">
              <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:border-r sm:px-6">
                <Globe2 className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    Nationality
                  </p>
                  <p className="text-sm font-bold text-[#111827]">
                    {player.nationality} ({player.countryCode})
                  </p>
                  {(player.city || player.state) && (
                    <p className="text-xs font-medium text-[#64748B]">
                      {[player.city, player.state].filter(Boolean).join(", ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:px-6">
                <Shield className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    Styles
                  </p>
                  <p className="text-sm font-bold text-[#111827]">
                    {[
                      player.battingStyle !== "none"
                        ? `${BATTING_STYLE_LABELS[player.battingStyle]} Bat`
                        : null,
                      player.bowlingStyle !== "none"
                        ? BOWLING_STYLE_LABELS[player.bowlingStyle]
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Not specified"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:border-r sm:px-6">
                <Calendar className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    Date of Birth
                  </p>
                  <p className="text-sm font-bold text-[#111827] tabular-nums">
                    {player.dateOfBirth || "Not specified"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:px-6">
                <Ruler className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    Height
                  </p>
                  <p className="text-sm font-bold text-[#111827] tabular-nums">
                    {player.height !== undefined ? `${player.height} cm` : "Not specified"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
                {player.team ? (
                  <TeamLogo
                    name={player.team.name}
                    shortName={player.team.shortName}
                    accentColor={player.team.primaryColor || "#2563EB"}
                    logoUrl={player.team.logo}
                    size="sm"
                  />
                ) : (
                  <Users className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
                )}
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    Team
                  </p>
                  <p className="text-sm font-bold text-[#111827]">
                    {player.team
                      ? `${player.team.name} (${player.team.shortName})`
                      : "Unassigned"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
                <Link2 className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    Slug
                  </p>
                  <p className="truncate text-sm font-bold text-[#111827]">{player.slug}</p>
                </div>
              </div>

              {player.biography && (
                <div className="border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    Biography
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[#334155]">{player.biography}</p>
                </div>
              )}

              <div className="flex items-center gap-3 px-5 py-3.5 sm:col-span-2 sm:px-6">
                <Calendar className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    Last Updated
                  </p>
                  <p className="text-sm font-bold text-[#111827] tabular-nums">
                    {player.updatedAt.slice(0, 10)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
