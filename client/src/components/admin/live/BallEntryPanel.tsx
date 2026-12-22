import { useState } from "react";
import { AlertCircle, Flame, X } from "lucide-react";
import Modal from "../../Modal.tsx";
import type { MatchPlayerRef } from "../matches/types.ts";
import {
  WICKET_KIND_OPTIONS,
  type ExtraType,
  type LiveInnings,
  type WicketKind,
} from "./types.ts";

export interface BallSubmitPayload {
  runsOffBat: number;
  extraType: ExtraType;
  extraRuns: number;
  wicket?: {
    kind: WicketKind;
    playerOut?: string;
    fielder?: string;
  };
  commentary?: string;
  clientEventId: string;
  expectedSequence: number;
}

interface BallEntryPanelProps {
  innings: LiveInnings;
  strikerName: string;
  nonStrikerName: string;
  bowlingPlayers: MatchPlayerRef[];
  submitting: boolean;
  onSubmitBall: (payload: BallSubmitPayload) => Promise<void>;
  onSelectBatter: () => void;
  onSelectBowler: () => void;
}

const RUN_BUTTONS = [0, 1, 2, 3, 4, 6] as const;

const WIDE_ALLOWED = new Set<WicketKind>([
  "stumped",
  "run_out",
  "hit_wicket",
  "obstructing_field",
]);
const NO_BALL_ALLOWED = new Set<WicketKind>(["run_out", "obstructing_field"]);

function generateEventId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `ball-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function BallEntryPanel({
  innings,
  strikerName,
  nonStrikerName,
  bowlingPlayers,
  submitting,
  onSubmitBall,
  onSelectBatter,
  onSelectBowler,
}: BallEntryPanelProps) {
  const [extraMode, setExtraMode] = useState<ExtraType>("none");
  const [commentary, setCommentary] = useState("");
  const [wicketOpen, setWicketOpen] = useState(false);
  const [wicketKind, setWicketKind] = useState<WicketKind>("bowled");
  const [playerOut, setPlayerOut] = useState<string>("");
  const [fielder, setFielder] = useState<string>("");
  const [wicketRuns, setWicketRuns] = useState(0);

  const isCompleted = innings.status === "completed";
  const blocked =
    isCompleted || innings.needsNewBatter || innings.needsNewBowler || submitting;

  const submit = async (
    runsOffBat: number,
    extraType: ExtraType,
    extraRuns: number,
    wicket?: BallSubmitPayload["wicket"],
  ) => {
    const payload: BallSubmitPayload = {
      runsOffBat,
      extraType,
      extraRuns,
      ...(wicket ? { wicket } : {}),
      ...(commentary.trim() ? { commentary: commentary.trim() } : {}),
      clientEventId: generateEventId(),
      expectedSequence: innings.lastBallSequence,
    };
    await onSubmitBall(payload);
    setExtraMode("none");
    setCommentary("");
  };

  const handleRunTap = (runs: number) => {
    if (blocked) return;

    if (extraMode === "wide") {
      // Wide penalty (1) + additional runs crossed
      void submit(0, "wide", runs);
      return;
    }
    if (extraMode === "no_ball") {
      // No-ball penalty (1) + runs off bat
      void submit(runs, "no_ball", 0);
      return;
    }
    if (extraMode === "bye" || extraMode === "leg_bye") {
      if (runs < 1) return;
      void submit(0, extraMode, runs);
      return;
    }

    void submit(runs, "none", 0);
  };

  const allowedWicketKinds = WICKET_KIND_OPTIONS.filter((opt) => {
    if (extraMode === "wide") return WIDE_ALLOWED.has(opt.value);
    if (extraMode === "no_ball") return NO_BALL_ALLOWED.has(opt.value);
    return true;
  });

  const openWicketModal = () => {
    const defaultKind = allowedWicketKinds[0]?.value ?? "bowled";
    setWicketKind(defaultKind);
    setPlayerOut(innings.currentStriker ?? "");
    setFielder("");
    setWicketRuns(0);
    setWicketOpen(true);
  };

  const handleConfirmWicket = async () => {
    const wicketObj: NonNullable<BallSubmitPayload["wicket"]> = {
      kind: wicketKind,
      ...(playerOut ? { playerOut } : {}),
      ...(fielder ? { fielder } : {}),
    };

    const isWide = extraMode === "wide";
    const isBye = extraMode === "bye" || extraMode === "leg_bye";

    setWicketOpen(false);
    await submit(
      isWide || isBye ? 0 : wicketRuns,
      extraMode,
      isWide || isBye ? wicketRuns : 0,
      wicketObj,
    );
  };

  const toggleExtra = (type: ExtraType) => {
    setExtraMode((prev) => (prev === type ? "none" : type));
  };

  return (
    <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Scoring Desk
          </p>
          <h3 className="text-base font-extrabold text-[#111827]">Ball Entry Panel</h3>
        </div>
        {extraMode !== "none" && (
          <button
            type="button"
            onClick={() => setExtraMode("none")}
            className="inline-flex items-center gap-1 rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-2.5 py-0.5 text-xs font-bold text-[#B45309] cursor-pointer"
          >
            Mode: {extraMode.replace("_", " ").toUpperCase()}
            <X className="h-3 w-3" strokeWidth={2.5} />
          </button>
        )}
      </div>

      {isCompleted && (
        <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-[#CBD5E1] bg-[#F1F5F9] px-4 py-3 text-sm font-semibold text-[#334155]">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
          Innings completed ({innings.endReason?.replace(/_/g, " ") ?? "ended"}). Ball entry is
          locked.
        </div>
      )}

      {!isCompleted && innings.needsNewBatter && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#991B1B]">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
            Wicket fell — select the next batter to continue scoring.
          </div>
          <button
            type="button"
            onClick={onSelectBatter}
            className="inline-flex h-8 items-center rounded-md bg-[#DC2626] px-3 text-xs font-bold text-white hover:bg-[#B91C1C] cursor-pointer"
          >
            Select Batter
          </button>
        </div>
      )}

      {!isCompleted && !innings.needsNewBatter && innings.needsNewBowler && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#92400E]">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
            Over complete — select a new bowler to start the next over.
          </div>
          <button
            type="button"
            onClick={onSelectBowler}
            className="inline-flex h-8 items-center rounded-md bg-[#D97706] px-3 text-xs font-bold text-white hover:bg-[#B45309] cursor-pointer"
          >
            Select Bowler
          </button>
        </div>
      )}

      <div className="mt-4">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
          {extraMode === "none"
            ? "Runs Off Bat"
            : extraMode === "wide"
              ? "Wide + Extra Runs"
              : extraMode === "no_ball"
                ? "No-Ball + Runs Off Bat"
                : `${extraMode.replace("_", " ")} Runs`}
        </p>
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {RUN_BUTTONS.map((runs) => {
            const disabled =
              blocked || ((extraMode === "bye" || extraMode === "leg_bye") && runs === 0);
            const colorClass =
              runs === 4
                ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]"
                : runs === 6
                  ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]"
                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#111827] hover:bg-[#E2E8F0]";

            return (
              <button
                key={runs}
                type="button"
                disabled={disabled}
                onClick={() => handleRunTap(runs)}
                className={`flex h-14 flex-col items-center justify-center rounded-lg border text-xl font-extrabold tabular-nums transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${colorClass}`}
              >
                {runs}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
          Extras &amp; Wicket
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {(
            [
              { type: "wide", label: "Wide" },
              { type: "no_ball", label: "No-Ball" },
              { type: "bye", label: "Bye" },
              { type: "leg_bye", label: "Leg-Bye" },
            ] as const
          ).map((item) => {
            const active = extraMode === item.type;
            return (
              <button
                key={item.type}
                type="button"
                disabled={blocked}
                onClick={() => toggleExtra(item.type)}
                className={`h-11 rounded-lg border text-sm font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                  active
                    ? "border-[#D97706] bg-[#FFFBEB] text-[#B45309]"
                    : "border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]"
                }`}
              >
                {item.label}
              </button>
            );
          })}

          <button
            type="button"
            disabled={blocked}
            onClick={openWicketModal}
            className="col-span-2 inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-sm font-extrabold text-[#DC2626] transition-colors hover:bg-[#FEE2E2] disabled:opacity-40 disabled:cursor-not-allowed sm:col-span-1 cursor-pointer"
          >
            <Flame className="h-4 w-4" strokeWidth={2.25} />
            Wicket
          </button>
        </div>
      </div>

      <div className="mt-4">
        <label
          htmlFor="ball-commentary"
          className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]"
        >
          Commentary <span className="font-normal text-[#94A3B8]">(optional)</span>
        </label>
        <input
          id="ball-commentary"
          type="text"
          maxLength={300}
          disabled={blocked}
          value={commentary}
          onChange={(e) => setCommentary(e.target.value)}
          placeholder="e.g. Driven through extra cover for four!"
          className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:bg-white focus:outline-none disabled:opacity-50"
        />
      </div>

      <Modal
        open={wicketOpen}
        onClose={() => setWicketOpen(false)}
        size="sm"
        eyebrow="Dismissal"
        title="Record Wicket"
        footer={
          <>
            <button
              type="button"
              onClick={() => setWicketOpen(false)}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmWicket()}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-semibold text-white hover:bg-[#B91C1C] cursor-pointer"
            >
              Confirm Wicket
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="wicket-kind"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Dismissal Type
            </label>
            <select
              id="wicket-kind"
              value={wicketKind}
              onChange={(e) => {
                const next = e.target.value as WicketKind;
                setWicketKind(next);
                if (next !== "run_out" && next !== "retired_out") {
                  setPlayerOut(innings.currentStriker ?? "");
                }
              }}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {allowedWicketKinds.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {(wicketKind === "run_out" || wicketKind === "retired_out") && (
            <div>
              <label
                htmlFor="wicket-player-out"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Batter Out
              </label>
              <select
                id="wicket-player-out"
                value={playerOut}
                onChange={(e) => setPlayerOut(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
              >
                {innings.currentStriker && (
                  <option value={innings.currentStriker}>{strikerName} (Striker)</option>
                )}
                {innings.currentNonStriker && (
                  <option value={innings.currentNonStriker}>
                    {nonStrikerName} (Non-Striker)
                  </option>
                )}
              </select>
            </div>
          )}

          {(wicketKind === "caught" || wicketKind === "run_out" || wicketKind === "stumped") && (
            <div>
              <label
                htmlFor="wicket-fielder"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Fielder <span className="font-normal text-[#94A3B8]">(optional)</span>
              </label>
              <select
                id="wicket-fielder"
                value={fielder}
                onChange={(e) => setFielder(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
              >
                <option value="">Not specified</option>
                {bowlingPlayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {wicketKind === "run_out" && (
            <div>
              <label
                htmlFor="wicket-runs"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Runs Completed Before Dismissal
              </label>
              <input
                id="wicket-runs"
                type="number"
                min={0}
                max={4}
                value={wicketRuns}
                onChange={(e) => setWicketRuns(Math.max(0, Number(e.target.value) || 0))}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] tabular-nums focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          )}
        </div>
      </Modal>
    </section>
  );
}
