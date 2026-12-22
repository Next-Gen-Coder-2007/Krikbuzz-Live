import { AlertTriangle, Trash2 } from "lucide-react";
import Modal from "../../Modal.tsx";
import type { Team } from "./types.ts";

interface DeleteTeamDialogProps {
  team: Team | null;
  deleting?: boolean;
  onCancel: () => void;
  onConfirm: (team: Team) => void;
}

export default function DeleteTeamDialog({
  team,
  deleting = false,
  onCancel,
  onConfirm,
}: DeleteTeamDialogProps) {
  return (
    <Modal
      open={Boolean(team)}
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
      title={team ? `Delete ${team.name}?` : "Delete team?"}
      description={
        team && (
          <>
            This will permanently remove <strong className="text-[#111827]">{team.name}</strong> (
            <span className="font-bold text-[#111827]">{team.shortName}</span>) from the database.
            This action cannot be undone.
          </>
        )
      }
      footer={
        team && (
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
              onClick={() => onConfirm(team)}
              disabled={deleting}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" strokeWidth={2} />
              {deleting ? "Deleting..." : "Delete Team"}
            </button>
          </>
        )
      }
    />
  );
}
