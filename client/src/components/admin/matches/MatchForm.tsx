import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Save } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import PlayerSelector from "./PlayerSelector.tsx";
import TeamSelector from "./TeamSelector.tsx";
import {
  MATCH_FORMATS,
  MATCH_STATUSES,
  type Match,
  type MatchFormat,
  type MatchPlayerRef,
  type MatchStatus,
  type MatchTeamRef,
  type MatchWritePayload,
} from "./types.ts";

interface MatchFormProps {
  mode: "create" | "edit";
  initialMatch?: Match | null;
  submitting: boolean;
  onSubmit: (payload: MatchWritePayload) => void;
  formId?: string;
  hideFooter?: boolean;
}

function toLocalDateTimeInput(iso?: string): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function MatchForm({
  mode,
  initialMatch,
  submitting,
  onSubmit,
  formId,
  hideFooter = false,
}: MatchFormProps) {
  const [teams, setTeams] = useState<MatchTeamRef[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(true);

  const [title, setTitle] = useState(initialMatch?.title ?? "");
  const [format, setFormat] = useState<MatchFormat>(initialMatch?.format ?? "T20");
  const [venue, setVenue] = useState(initialMatch?.venue ?? "");
  const [startTime, setStartTime] = useState(toLocalDateTimeInput(initialMatch?.startTime));
  const [status, setStatus] = useState<MatchStatus>(initialMatch?.status ?? "upcoming");

  const [teamAId, setTeamAId] = useState(initialMatch?.teams[0]?.id ?? "");
  const [teamBId, setTeamBId] = useState(initialMatch?.teams[1]?.id ?? "");

  const [teamAPlayers, setTeamAPlayers] = useState<MatchPlayerRef[]>([]);
  const [teamBPlayers, setTeamBPlayers] = useState<MatchPlayerRef[]>([]);
  const [loadingA, setLoadingA] = useState(false);
  const [loadingB, setLoadingB] = useState(false);

  const [selectedAIds, setSelectedAIds] = useState<string[]>(() => {
    const id = initialMatch?.teams[0]?.id;
    return initialMatch?.playingXI.find((e) => e.team === id)?.players.map((p) => p.id) ?? [];
  });
  const [selectedBIds, setSelectedBIds] = useState<string[]>(() => {
    const id = initialMatch?.teams[1]?.id;
    return initialMatch?.playingXI.find((e) => e.team === id)?.players.map((p) => p.id) ?? [];
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const { showError } = useMessage();

  useEffect(() => {
    let active = true;
    setLoadingTeams(true);
    api
      .get<{ teams: MatchTeamRef[] }>("/teams?status=active")
      .then(({ data }) => {
        if (active) setTeams(data.teams);
      })
      .catch((err) => {
        if (active) showError(getApiErrorMessage(err, "Failed to load active teams."));
      })
      .finally(() => {
        if (active) setLoadingTeams(false);
      });
    return () => {
      active = false;
    };
  }, [showError]);

  useEffect(() => {
    if (!teamAId) {
      setTeamAPlayers([]);
      return;
    }
    let active = true;
    setLoadingA(true);
    api
      .get<{ players: MatchPlayerRef[] }>(`/players?team=${teamAId}`)
      .then(({ data }) => {
        if (active) setTeamAPlayers(data.players);
      })
      .catch(() => {
        if (active) setTeamAPlayers([]);
      })
      .finally(() => {
        if (active) setLoadingA(false);
      });
    return () => {
      active = false;
    };
  }, [teamAId]);

  useEffect(() => {
    if (!teamBId) {
      setTeamBPlayers([]);
      return;
    }
    let active = true;
    setLoadingB(true);
    api
      .get<{ players: MatchPlayerRef[] }>(`/players?team=${teamBId}`)
      .then(({ data }) => {
        if (active) setTeamBPlayers(data.players);
      })
      .catch(() => {
        if (active) setTeamBPlayers([]);
      })
      .finally(() => {
        if (active) setLoadingB(false);
      });
    return () => {
      active = false;
    };
  }, [teamBId]);

  const handleSelectTeamA = (nextId: string) => {
    if (nextId !== teamAId) {
      setTeamAId(nextId);
      setSelectedAIds([]);
      setErrors((prev) => ({ ...prev, teamA: "", playingXIA: "" }));
    }
  };

  const handleSelectTeamB = (nextId: string) => {
    if (nextId !== teamBId) {
      setTeamBId(nextId);
      setSelectedBIds([]);
      setErrors((prev) => ({ ...prev, teamB: "", playingXIB: "" }));
    }
  };

  const togglePlayerA = (playerId: string) => {
    setSelectedAIds((prev) =>
      prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : prev.length < 11
          ? [...prev, playerId]
          : prev,
    );
  };

  const togglePlayerB = (playerId: string) => {
    setSelectedBIds((prev) =>
      prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : prev.length < 11
          ? [...prev, playerId]
          : prev,
    );
  };

  const teamA = teams.find((t) => t.id === teamAId) ?? initialMatch?.teams.find((t) => t.id === teamAId);
  const teamB = teams.find((t) => t.id === teamBId) ?? initialMatch?.teams.find((t) => t.id === teamBId);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};

    if (!title.trim() || title.trim().length < 3) {
      next.title = "Match title must be at least 3 characters.";
    }
    if (!venue.trim() || venue.trim().length < 2) {
      next.venue = "Venue must be at least 2 characters.";
    }
    if (!startTime || Number.isNaN(Date.parse(startTime))) {
      next.startTime = "Enter a valid start date and time.";
    }
    if (!teamAId) {
      next.teamA = "Select Team A.";
    }
    if (!teamBId) {
      next.teamB = "Select Team B.";
    }
    if (teamAId && teamBId && teamAId === teamBId) {
      next.teamB = "Team B must be different from Team A.";
    }

    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }

    onSubmit({
      title: title.trim(),
      teams: [teamAId, teamBId],
      playingXI: [
        { team: teamAId, players: selectedAIds },
        { team: teamBId, players: selectedBIds },
      ],
      format,
      venue: venue.trim(),
      startTime: new Date(startTime).toISOString(),
      status,
    });
  };

  if (loadingTeams) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white py-20">
        <Loader size="md" text="Loading active teams..." />
      </div>
    );
  }

  return (
    <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-6">
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <h3 className="text-sm font-extrabold uppercase tracking-[0.12em] text-[#111827]">
          Match Details
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label
              htmlFor="match-title"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Match Title <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="match-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errors.title) setErrors((p) => ({ ...p, title: "" }));
              }}
              placeholder="e.g. India vs Australia — 1st T20I"
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none ${
                errors.title
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.title && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.title}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="match-format"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Format
            </label>
            <select
              id="match-format"
              value={format}
              onChange={(e) => setFormat(e.target.value as MatchFormat)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-bold text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {MATCH_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="match-status"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Status
            </label>
            <select
              id="match-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as MatchStatus)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {MATCH_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="match-venue"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Venue <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="match-venue"
              type="text"
              value={venue}
              onChange={(e) => {
                setVenue(e.target.value);
                if (errors.venue) setErrors((p) => ({ ...p, venue: "" }));
              }}
              placeholder="e.g. Wankhede Stadium, Mumbai"
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none ${
                errors.venue
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.venue && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.venue}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="match-start-time"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Start Date &amp; Time <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="match-start-time"
              type="datetime-local"
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                if (errors.startTime) setErrors((p) => ({ ...p, startTime: "" }));
              }}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] tabular-nums focus:outline-none ${
                errors.startTime
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.startTime && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.startTime}</p>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <h3 className="text-sm font-extrabold uppercase tracking-[0.12em] text-[#111827]">
          Select Teams
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <TeamSelector
            label="Team A"
            teams={teams}
            selectedTeamId={teamAId}
            disabledTeamId={teamBId}
            onSelect={handleSelectTeamA}
            error={errors.teamA}
          />
          <TeamSelector
            label="Team B"
            teams={teams}
            selectedTeamId={teamBId}
            disabledTeamId={teamAId}
            onSelect={handleSelectTeamB}
            error={errors.teamB}
          />
        </div>
      </div>

      <div>
        <h3 className="mb-3 text-sm font-extrabold uppercase tracking-[0.12em] text-[#111827]">
          Playing XI Selection
        </h3>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <PlayerSelector
            team={teamA}
            players={teamAPlayers}
            selectedPlayerIds={selectedAIds}
            loading={loadingA}
            onTogglePlayer={togglePlayerA}
            error={errors.playingXIA}
          />
          <PlayerSelector
            team={teamB}
            players={teamBPlayers}
            selectedPlayerIds={selectedBIds}
            loading={loadingB}
            onTogglePlayer={togglePlayerB}
            error={errors.playingXIB}
          />
        </div>
      </div>

      {!hideFooter && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-5 py-4">
          <Link
            to="/admin/matches"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F8FAFC] hover:text-[#111827]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} />
            Back to Matches
          </Link>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-4 w-4" strokeWidth={2} />
            {submitting
              ? mode === "create"
                ? "Creating..."
                : "Saving..."
              : mode === "create"
                ? "Create Match"
                : "Save Changes"}
          </button>
        </div>
      )}
    </form>
  );
}
