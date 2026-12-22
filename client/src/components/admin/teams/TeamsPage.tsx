import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Plus, RefreshCw } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import DeleteTeamDialog from "./DeleteTeamDialog.tsx";
import TeamFormModal from "./TeamFormModal.tsx";
import TeamsStats from "./TeamsStats.tsx";
import TeamsTable from "./TeamsTable.tsx";
import TeamViewModal from "./TeamViewModal.tsx";
import type { Team, TeamWritePayload } from "./types.ts";

export default function TeamsPage() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    team: Team | null;
  }>({ open: false, mode: "create", team: null });
  const [viewingTeam, setViewingTeam] = useState<Team | null>(null);
  const [deletingTeam, setDeletingTeam] = useState<Team | null>(null);
  const { showError, showSuccess } = useMessage();

  const fetchTeams = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const { data } = await api.get<{ teams: Team[] }>("/teams");
      setTeams(data.teams);
    } catch (err) {
      const message = getApiErrorMessage(err, "Failed to load teams.");
      setFetchError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTeams();
  }, [fetchTeams]);

  const openCreateModal = () => {
    setFormState({ open: true, mode: "create", team: null });
  };

  const openEditModal = (team: Team) => {
    setFormState({ open: true, mode: "edit", team });
  };

  const closeFormModal = () => {
    if (submitting) return;
    setFormState((prev) => ({ ...prev, open: false }));
  };

  const handleSaveTeam = async (payload: TeamWritePayload, editingId?: string) => {
    setSubmitting(true);
    try {
      if (editingId) {
        const { data } = await api.patch<{ team: Team }>(`/teams/${editingId}`, payload);
        setTeams((prev) =>
          prev.map((team) => (team.id === editingId ? data.team : team)),
        );
        showSuccess(`${data.team.name} (${data.team.shortName}) updated.`);
      } else {
        const { data } = await api.post<{ team: Team }>("/teams", payload);
        setTeams((prev) => [data.team, ...prev]);
        showSuccess(`${data.team.name} (${data.team.shortName}) created.`);
      }
      setFormState((prev) => ({ ...prev, open: false }));
    } catch (err) {
      showError(
        getApiErrorMessage(
          err,
          editingId ? "Failed to update team." : "Failed to create team.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async (team: Team) => {
    setDeleting(true);
    try {
      await api.delete(`/teams/${team.id}`);
      setTeams((prev) => prev.filter((item) => item.id !== team.id));
      setDeletingTeam(null);
      showSuccess(`${team.name} deleted.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to delete team."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Directory &amp; Squads
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Teams Management
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#64748B]">
            Manage international, franchise, and domestic cricket teams, squad counts, and
            availability statuses.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 cursor-pointer"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          Add Team
        </button>
      </header>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white py-20">
          <Loader size="md" text="Loading teams..." />
        </div>
      ) : fetchError ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-6 py-12 text-center">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#FECACA] bg-white text-[#DC2626]">
            <AlertCircle className="h-5 w-5" strokeWidth={2} />
          </span>
          <h3 className="mt-4 text-base font-extrabold text-[#111827]">
            Could not load teams
          </h3>
          <p className="mt-1 max-w-sm text-sm text-[#7F1D1D]">{fetchError}</p>
          <button
            type="button"
            onClick={() => void fetchTeams()}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1F2937] cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={2} />
            Retry
          </button>
        </div>
      ) : (
        <>
          <TeamsStats teams={teams} />

          <TeamsTable
            teams={teams}
            onAddTeam={openCreateModal}
            onViewTeam={setViewingTeam}
            onEditTeam={openEditModal}
            onDeleteTeam={setDeletingTeam}
          />
        </>
      )}

      <TeamFormModal
        open={formState.open}
        mode={formState.mode}
        initialTeam={formState.team}
        existingTeams={teams}
        submitting={submitting}
        onClose={closeFormModal}
        onSave={handleSaveTeam}
      />

      <TeamViewModal
        team={viewingTeam}
        onClose={() => setViewingTeam(null)}
        onEdit={openEditModal}
      />

      <DeleteTeamDialog
        team={deletingTeam}
        deleting={deleting}
        onCancel={() => {
          if (!deleting) setDeletingTeam(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
