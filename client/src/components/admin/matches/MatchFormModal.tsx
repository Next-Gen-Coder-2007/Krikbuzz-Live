import { useId } from "react";
import { Save } from "lucide-react";
import Modal from "../../Modal.tsx";
import MatchForm from "./MatchForm.tsx";
import type { Match, MatchWritePayload } from "./types.ts";

interface MatchFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialMatch?: Match | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (payload: MatchWritePayload, editingId?: string) => void;
}

export default function MatchFormModal({
  open,
  mode,
  initialMatch,
  submitting,
  onClose,
  onSubmit,
}: MatchFormModalProps) {
  const formId = useId();

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      eyebrow={mode === "create" ? "Schedule Fixture" : "Update Fixture"}
      title={mode === "create" ? "Create Match" : `Edit ${initialMatch?.title ?? "Match"}`}
      closeOnBackdrop={!submitting}
      closeOnEscape={!submitting}
      bodyClassName="p-5 sm:p-6 bg-[#F8FAFC]"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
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
        </>
      }
    >
      {open && (
        <MatchForm
          key={mode === "edit" ? initialMatch?.id ?? "edit" : "create"}
          formId={formId}
          hideFooter
          mode={mode}
          initialMatch={mode === "edit" ? initialMatch : null}
          submitting={submitting}
          onSubmit={(payload) =>
            onSubmit(payload, mode === "edit" ? initialMatch?.id : undefined)
          }
        />
      )}
    </Modal>
  );
}
