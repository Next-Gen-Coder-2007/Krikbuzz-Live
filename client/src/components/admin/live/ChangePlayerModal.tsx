import { useEffect, useId, useState, type FormEvent } from "react";
import Modal from "../../Modal.tsx";
import type { MatchPlayerRef } from "../matches/types.ts";

interface ChangePlayerModalProps {
  open: boolean;
  kind: "batter" | "bowler";
  players: MatchPlayerRef[];
  excludedPlayerIds: string[];
  submitting: boolean;
  onClose: () => void;
  onConfirm: (playerId: string) => void;
}

export default function ChangePlayerModal({
  open,
  kind,
  players,
  excludedPlayerIds,
  submitting,
  onClose,
  onConfirm,
}: ChangePlayerModalProps) {
  const formId = useId();
  const [selectedId, setSelectedId] = useState("");

  const available = players.filter((p) => !excludedPlayerIds.includes(p.id));

  useEffect(() => {
    if (!open) return;
    setSelectedId(available[0]?.id ?? "");
  }, [open, kind]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    onConfirm(selectedId);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      eyebrow={kind === "batter" ? "Wicket Fallen" : "Over / Bowler"}
      title={kind === "batter" ? "Select Next Batter" : "Select Bowler"}
      closeOnBackdrop={!submitting}
      closeOnEscape={!submitting}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            disabled={submitting || !selectedId}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#2563EB] px-5 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? "Saving..." : "Confirm"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit}>
        {available.length === 0 ? (
          <p className="text-sm text-[#64748B]">
            No eligible {kind === "batter" ? "batters" : "bowlers"} remaining.
          </p>
        ) : (
          <div>
            <label
              htmlFor="change-player-select"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              {kind === "batter" ? "Incoming Batter" : "Bowler"}
            </label>
            <select
              id="change-player-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {available.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName} ({p.role.replace("_", " ")})
                </option>
              ))}
            </select>
          </div>
        )}
      </form>
    </Modal>
  );
}
