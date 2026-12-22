import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Plus, RefreshCw } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import DeleteUserDialog from "./DeleteUserDialog.tsx";
import UserFormModal from "./UserFormModal.tsx";
import UsersStats from "./UsersStats.tsx";
import UsersTable from "./UsersTable.tsx";
import UserViewModal from "./UserViewModal.tsx";
import type { ManagedUser, UserWritePayload } from "./types.ts";

interface UsersPageProps {
  currentUserId: string;
}

export default function UsersPage({ currentUserId }: UsersPageProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    user: ManagedUser | null;
  }>({ open: false, mode: "create", user: null });
  const [viewingUser, setViewingUser] = useState<ManagedUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<ManagedUser | null>(null);
  const { showError, showSuccess } = useMessage();

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const { data } = await api.get<{ users: ManagedUser[] }>("/users");
      setUsers(data.users);
    } catch (err) {
      setFetchError(getApiErrorMessage(err, "Failed to load users."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const openCreateModal = () => {
    setFormState({ open: true, mode: "create", user: null });
  };

  const openEditModal = (user: ManagedUser) => {
    setFormState({ open: true, mode: "edit", user });
  };

  const closeFormModal = () => {
    if (submitting) return;
    setFormState((prev) => ({ ...prev, open: false }));
  };

  const handleSaveUser = async (payload: UserWritePayload, editingId?: string) => {
    setSubmitting(true);
    try {
      if (editingId) {
        const { data } = await api.patch<{ user: ManagedUser }>(`/users/${editingId}`, payload);
        setUsers((prev) =>
          prev.map((user) => (user.id === editingId ? data.user : user)),
        );
        showSuccess(`${data.user.name} updated.`);
      } else {
        const { data } = await api.post<{ user: ManagedUser }>("/users", payload);
        setUsers((prev) => [data.user, ...prev]);
        showSuccess(`${data.user.name} created.`);
      }
      setFormState((prev) => ({ ...prev, open: false }));
    } catch (err) {
      showError(
        getApiErrorMessage(
          err,
          editingId ? "Failed to update user." : "Failed to create user.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async (user: ManagedUser) => {
    setDeleting(true);
    try {
      await api.delete(`/users/${user.id}`);
      setUsers((prev) => prev.filter((item) => item.id !== user.id));
      setDeletingUser(null);
      showSuccess(`${user.name} deleted.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to delete user."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Access &amp; Accounts
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Users Management
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#64748B]">
            Manage fan and admin accounts, role assignments, and password resets.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 cursor-pointer"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          Add User
        </button>
      </header>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white py-20">
          <Loader size="md" text="Loading users..." />
        </div>
      ) : fetchError ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-6 py-12 text-center">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#FECACA] bg-white text-[#DC2626]">
            <AlertCircle className="h-5 w-5" strokeWidth={2} />
          </span>
          <h3 className="mt-4 text-base font-extrabold text-[#111827]">
            Could not load users
          </h3>
          <p className="mt-1 max-w-sm text-sm text-[#7F1D1D]">{fetchError}</p>
          <button
            type="button"
            onClick={() => void fetchUsers()}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1F2937] cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={2} />
            Retry
          </button>
        </div>
      ) : (
        <>
          <UsersStats users={users} />

          <UsersTable
            users={users}
            currentUserId={currentUserId}
            onAddUser={openCreateModal}
            onViewUser={setViewingUser}
            onEditUser={openEditModal}
            onDeleteUser={setDeletingUser}
          />
        </>
      )}

      <UserFormModal
        open={formState.open}
        mode={formState.mode}
        initialUser={formState.user}
        currentUserId={currentUserId}
        submitting={submitting}
        onClose={closeFormModal}
        onSave={handleSaveUser}
      />

      <UserViewModal
        user={viewingUser}
        onClose={() => setViewingUser(null)}
        onEdit={openEditModal}
      />

      <DeleteUserDialog
        user={deletingUser}
        deleting={deleting}
        onCancel={() => {
          if (!deleting) setDeletingUser(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
