import { AlertTriangle, Trash2 } from "lucide-react";
import Modal from "../../Modal.tsx";
import type { ManagedUser } from "./types.ts";

interface DeleteUserDialogProps {
  user: ManagedUser | null;
  deleting?: boolean;
  onCancel: () => void;
  onConfirm: (user: ManagedUser) => void;
}

export default function DeleteUserDialog({
  user,
  deleting = false,
  onCancel,
  onConfirm,
}: DeleteUserDialogProps) {
  return (
    <Modal
      open={Boolean(user)}
      onClose={onCancel}
      size="sm"
      role="alertdialog"
      closeOnBackdrop={!deleting}
      closeOnEscape={!deleting}
      icon={
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
          <AlertTriangle className="h-5 w-5" strokeWidth={2} />
        </span>
      }
      title={user ? `Delete ${user.name}?` : "Delete user?"}
      description={
        user && (
          <>
            This will permanently delete{" "}
            <strong className="text-[#111827]">{user.email}</strong>. This action cannot be undone.
          </>
        )
      }
      footer={
        user && (
          <>
            <button
              type="button"
              onClick={onCancel}
              disabled={deleting}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] disabled:opacity-60 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm(user)}
              disabled={deleting}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" strokeWidth={2} />
              {deleting ? "Deleting..." : "Delete User"}
            </button>
          </>
        )
      }
    />
  );
}
