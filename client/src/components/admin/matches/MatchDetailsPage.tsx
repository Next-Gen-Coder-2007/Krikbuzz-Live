import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  MapPin,
  Pencil,
  RefreshCw,
  Trash2,
  User,
} from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import Modal from "../../Modal.tsx";
import PlayerAvatar from "../players/PlayerAvatar.tsx";
import TeamLogo from "../teams/TeamLogo.tsx";
import MatchFormModal from "./MatchFormModal.tsx";
import MatchStatusBadge, { MatchFormatBadge } from "./MatchStatusBadge.tsx";
import { ROLE_SHORT_LABELS, type Match, type MatchWritePayload } from "./types.ts";

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MatchDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [match, setMatch] = useState<Match | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { showError, showSuccess } = useMessage();

  const fetchMatch = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setFetchError(null);
    try {
      const { data } = await api.get<{ match: Match }>(`/matches/${id}`);
      setMatch(data.match);
    } catch (err) {
      setFetchError(getApiErrorMessage(err, "Failed to load match details."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void fetchMatch();
  }, [fetchMatch]);

  const handleUpdate = async (payload: MatchWritePayload) => {
    if (!match) return;
    setSaving(true);
    try {
      const { data } = await api.patch<{ match: Match }>(`/matches/${match.id}`, payload);
      setMatch(data.match);
      setEditOpen(false);
      showSuccess(`Match "${data.match.title}" updated.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to update match."));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!match) return;
    setDeleting(true);
    try {
      await api.delete(`/matches/${match.id}`);
      showSuccess(`Match "${match.title}" deleted.`);
      navigate("/admin/matches", { replace: true });
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to delete match."));
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl rounded-xl border border-[#E2E8F0] bg-white py-20 flex justify-center">
        <Loader size="md" text="Loading match details..." />
      </div>
    );
  }

  if (fetchError || !match) {
    return (
      <div className="mx-auto max-w-2xl flex flex-col items-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-6 py-12 text-center">
        <AlertCircle className="h-6 w-6 text-[#DC2626]" strokeWidth={2} />
        <h2 className="mt-3 text-lg font-extrabold text-[#111827]">Could not load match</h2>
        <p className="mt-1 text-sm text-[#7F1D1D]">{fetchError || "Match not found."}</p>
        <div className="mt-5 flex items-center gap-2.5">
          <Link
            to="/admin/matches"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#111827]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} />
            Back
          </Link>
          <button
            type="button"
            onClick={() => void fetchMatch()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-4 text-sm font-semibold text-white cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={2} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const [teamA, teamB] = match.teams;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/admin/matches"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#475569] hover:bg-[#F8FAFC] hover:text-[#111827]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Matches
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Pencil className="h-4 w-4" strokeWidth={2} />
            Edit Match
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#FECACA] bg-white px-4 text-sm font-semibold text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
          >
            <Trash2 className="h-4 w-4" strokeWidth={2} />
            Delete
          </button>
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <MatchFormatBadge format={match.format} />
            <MatchStatusBadge status={match.status} />
          </div>
          <p className="text-xs font-medium text-[#64748B] tabular-nums">
            ID: <span className="font-bold text-[#334155]">{match.id}</span>
          </p>
        </div>

        <div className="p-6">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            {match.title}
          </h2>

          {teamA && teamB && (
            <div className="mt-6 grid grid-cols-1 items-center gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:grid-cols-[1fr_auto_1fr]">
              <div className="flex items-center gap-3.5">
                <TeamLogo
                  name={teamA.name}
                  shortName={teamA.shortName}
                  accentColor={teamA.primaryColor || "#2563EB"}
                  logoUrl={teamA.logo}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="truncate text-lg font-extrabold text-[#111827]">{teamA.name}</p>
                  <p className="text-xs font-bold text-[#64748B] tabular-nums">
                    {teamA.shortName} · {teamA.country}
                  </p>
                </div>
              </div>

              <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#CBD5E1] bg-white text-xs font-extrabold text-[#475569] mx-auto">
                VS
              </span>

              <div className="flex items-center gap-3.5 sm:flex-row-reverse sm:text-right">
                <TeamLogo
                  name={teamB.name}
                  shortName={teamB.shortName}
                  accentColor={teamB.primaryColor || "#111827"}
                  logoUrl={teamB.logo}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="truncate text-lg font-extrabold text-[#111827]">{teamB.name}</p>
                  <p className="text-xs font-bold text-[#64748B] tabular-nums">
                    {teamB.shortName} · {teamB.country}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] px-4 py-3">
              <MapPin className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                  Venue
                </p>
                <p className="truncate text-sm font-bold text-[#111827]">{match.venue}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] px-4 py-3">
              <Calendar className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                  Start Time
                </p>
                <p className="truncate text-sm font-bold text-[#111827] tabular-nums">
                  {formatDateTime(match.startTime)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] px-4 py-3">
              <User className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                  Created By
                </p>
                <p className="truncate text-sm font-bold text-[#111827]">
                  {match.createdBy.name || match.createdBy.id}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {match.teams.map((team) => {
          const entry = match.playingXI.find((e) => e.team === team.id);
          const players = entry?.players ?? [];
          return (
            <div
              key={team.id}
              className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <TeamLogo
                    name={team.name}
                    shortName={team.shortName}
                    accentColor={team.primaryColor || "#2563EB"}
                    logoUrl={team.logo}
                    size="sm"
                  />
                  <h3 className="truncate text-sm font-extrabold text-[#111827]">
                    {team.name} Playing XI
                  </h3>
                </div>
                <span className="rounded-full border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-xs font-extrabold text-[#334155] tabular-nums">
                  {players.length} / 11
                </span>
              </div>

              {players.length === 0 ? (
                <p className="px-5 py-10 text-center text-xs font-medium text-[#64748B]">
                  No players selected for {team.name} yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#E2E8F0]">
                  {players.map((player, index) => (
                    <li
                      key={player.id}
                      className="flex items-center justify-between gap-3 px-5 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="w-5 text-xs font-bold text-[#94A3B8] tabular-nums">
                          {index + 1}
                        </span>
                        <PlayerAvatar
                          name={player.displayName}
                          imageUrl={player.profileImage}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#111827]">
                            {player.displayName}
                          </p>
                          <p className="truncate text-xs text-[#64748B]">{player.fullName}</p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-extrabold text-[#475569]">
                        {ROLE_SHORT_LABELS[player.role]}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </section>

      <MatchFormModal
        open={editOpen}
        mode="edit"
        initialMatch={match}
        submitting={saving}
        onClose={() => {
          if (!saving) setEditOpen(false);
        }}
        onSubmit={(payload) => void handleUpdate(payload)}
      />

      <Modal
        open={confirmDelete}
        onClose={() => {
          if (!deleting) setConfirmDelete(false);
        }}
        size="sm"
        role="alertdialog"
        closeOnBackdrop={!deleting}
        closeOnEscape={!deleting}
        icon={
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
            <AlertTriangle className="h-5 w-5" strokeWidth={2} />
          </span>
        }
        title="Delete match?"
        description={
          <>
            This will permanently delete <strong className="text-[#111827]">{match.title}</strong>.
            This action cannot be undone.
          </>
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] hover:bg-[#F1F5F9] disabled:opacity-60 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={deleting}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" strokeWidth={2} />
              {deleting ? "Deleting..." : "Delete Match"}
            </button>
          </>
        }
      />
    </div>
  );
}
