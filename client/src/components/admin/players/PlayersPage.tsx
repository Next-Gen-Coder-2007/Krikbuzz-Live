import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Plus, RefreshCw } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import DeletePlayerDialog from "./DeletePlayerDialog.tsx";
import PlayerFormModal from "./PlayerFormModal.tsx";
import PlayersStats from "./PlayersStats.tsx";
import PlayersTable from "./PlayersTable.tsx";
import PlayerViewModal from "./PlayerViewModal.tsx";
import type { Player, PlayerWritePayload } from "./types.ts";

export default function PlayersPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    player: Player | null;
  }>({ open: false, mode: "create", player: null });
  const [viewingPlayer, setViewingPlayer] = useState<Player | null>(null);
  const [deletingPlayer, setDeletingPlayer] = useState<Player | null>(null);
  const { showError, showSuccess } = useMessage();

  const fetchPlayers = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const { data } = await api.get<{ players: Player[] }>("/players");
      setPlayers(data.players);
    } catch (err) {
      setFetchError(getApiErrorMessage(err, "Failed to load players."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPlayers();
  }, [fetchPlayers]);

  const openCreateModal = () => {
    setFormState({ open: true, mode: "create", player: null });
  };

  const openEditModal = (player: Player) => {
    setFormState({ open: true, mode: "edit", player });
  };

  const closeFormModal = () => {
    if (submitting) return;
    setFormState((prev) => ({ ...prev, open: false }));
  };

  const handleSavePlayer = async (payload: PlayerWritePayload, editingId?: string) => {
    setSubmitting(true);
    try {
      if (editingId) {
        const { data } = await api.patch<{ player: Player }>(`/players/${editingId}`, payload);
        setPlayers((prev) =>
          prev.map((player) => (player.id === editingId ? data.player : player)),
        );
        showSuccess(`${data.player.displayName} updated.`);
      } else {
        const { data } = await api.post<{ player: Player }>("/players", payload);
        setPlayers((prev) => [data.player, ...prev]);
        showSuccess(`${data.player.displayName} created.`);
      }
      setFormState((prev) => ({ ...prev, open: false }));
    } catch (err) {
      showError(
        getApiErrorMessage(
          err,
          editingId ? "Failed to update player." : "Failed to create player.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async (player: Player) => {
    setDeleting(true);
    try {
      await api.delete(`/players/${player.id}`);
      setPlayers((prev) => prev.filter((item) => item.id !== player.id));
      setDeletingPlayer(null);
      showSuccess(`${player.displayName} deleted.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to delete player."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Roster &amp; Profiles
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Players Management
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#64748B]">
            Manage player profiles, roles, batting and bowling styles, and availability.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 cursor-pointer"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          Add Player
        </button>
      </header>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white py-20">
          <Loader size="md" text="Loading players..." />
        </div>
      ) : fetchError ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-6 py-12 text-center">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#FECACA] bg-white text-[#DC2626]">
            <AlertCircle className="h-5 w-5" strokeWidth={2} />
          </span>
          <h3 className="mt-4 text-base font-extrabold text-[#111827]">
            Could not load players
          </h3>
          <p className="mt-1 max-w-sm text-sm text-[#7F1D1D]">{fetchError}</p>
          <button
            type="button"
            onClick={() => void fetchPlayers()}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1F2937] cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={2} />
            Retry
          </button>
        </div>
      ) : (
        <>
          <PlayersStats players={players} />

          <PlayersTable
            players={players}
            onAddPlayer={openCreateModal}
            onViewPlayer={setViewingPlayer}
            onEditPlayer={openEditModal}
            onDeletePlayer={setDeletingPlayer}
          />
        </>
      )}

      <PlayerFormModal
        open={formState.open}
        mode={formState.mode}
        initialPlayer={formState.player}
        existingPlayers={players}
        submitting={submitting}
        onClose={closeFormModal}
        onSave={handleSavePlayer}
      />

      <PlayerViewModal
        player={viewingPlayer}
        onClose={() => setViewingPlayer(null)}
        onEdit={openEditModal}
      />

      <DeletePlayerDialog
        player={deletingPlayer}
        deleting={deleting}
        onCancel={() => {
          if (!deleting) setDeletingPlayer(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
