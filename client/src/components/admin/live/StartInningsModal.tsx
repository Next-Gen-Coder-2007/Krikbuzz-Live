import { useEffect, useId, useState, type FormEvent } from "react";
import { Play } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import Modal from "../../Modal.tsx";
import type { Match, MatchPlayerRef } from "../matches/types.ts";
import type { LiveInnings } from "./types.ts";

interface StartInningsModalProps {
  open: boolean;
  match: Match | null;
  inningsNumber: number;
  defaultBattingTeamId?: string | undefined;
  onClose: () => void;
  onStarted: (innings: LiveInnings) => void;
}

export default function StartInningsModal({
  open,
  match,
  inningsNumber,
  defaultBattingTeamId,
  onClose,
  onStarted,
}: StartInningsModalProps) {
  const formId = useId();
  const [battingTeamId, setBattingTeamId] = useState("");
  const [strikerId, setStrikerId] = useState("");
  const [nonStrikerId, setNonStrikerId] = useState("");
  const [bowlerId, setBowlerId] = useState("");
  const [maxOvers, setMaxOvers] = useState("");
  const [battingPlayers, setBattingPlayers] = useState<MatchPlayerRef[]>([]);
  const [bowlingPlayers, setBowlingPlayers] = useState<MatchPlayerRef[]>([]);
  const [loadingSquads, setLoadingSquads] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { showError, showSuccess } = useMessage();

  const teamA = match?.teams[0];
  const teamB = match?.teams[1];
  const bowlingTeamId =
    battingTeamId && teamA && teamB
      ? battingTeamId === teamA.id
        ? teamB.id
        : teamA.id
      : "";

  useEffect(() => {
    if (!open || !match) return;
    const initialBatting = defaultBattingTeamId || match.teams[0]?.id || "";
    setBattingTeamId(initialBatting);
    setMaxOvers(
      match.format === "T20" ? "20" : match.format === "ODI" ? "50" : "",
    );
    setStrikerId("");
    setNonStrikerId("");
    setBowlerId("");
  }, [open, match, defaultBattingTeamId]);

  useEffect(() => {
    if (!open || !match || !battingTeamId || !bowlingTeamId) return;

    const xiBat = match.playingXI.find((e) => e.team === battingTeamId)?.players ?? [];
    const xiBowl = match.playingXI.find((e) => e.team === bowlingTeamId)?.players ?? [];

    let active = true;
    const load = async () => {
      setLoadingSquads(true);
      try {
        const [batList, bowlList] = await Promise.all([
          xiBat.length > 0
            ? Promise.resolve(xiBat)
            : api
                .get<{ players: MatchPlayerRef[] }>(`/players?team=${battingTeamId}`)
                .then((r) => r.data.players),
          xiBowl.length > 0
            ? Promise.resolve(xiBowl)
            : api
                .get<{ players: MatchPlayerRef[] }>(`/players?team=${bowlingTeamId}`)
                .then((r) => r.data.players),
        ]);
        if (!active) return;
        setBattingPlayers(batList);
        setBowlingPlayers(bowlList);
        setStrikerId(batList[0]?.id ?? "");
        setNonStrikerId(batList[1]?.id ?? "");
        setBowlerId(bowlList[bowlList.length - 1]?.id ?? bowlList[0]?.id ?? "");
      } catch (err) {
        if (active) showError(getApiErrorMessage(err, "Failed to load team players."));
      } finally {
        if (active) setLoadingSquads(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [open, match, battingTeamId, bowlingTeamId, showError]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!match) return;
    if (!battingTeamId || !bowlingTeamId || !strikerId || !nonStrikerId || !bowlerId) {
      showError("Select batting team, opening batters, and opening bowler.");
      return;
    }
    if (strikerId === nonStrikerId) {
      showError("Striker and non-striker must be different players.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        inningsNumber,
        battingTeam: battingTeamId,
        bowlingTeam: bowlingTeamId,
        striker: strikerId,
        nonStriker: nonStrikerId,
        bowler: bowlerId,
      };
      if (maxOvers.trim()) {
        const parsedOvers = Number(maxOvers.trim());
        if (!Number.isInteger(parsedOvers) || parsedOvers < 1) {
          showError("Max overs must be a positive whole number.");
          setSubmitting(false);
          return;
        }
        payload.maxOvers = parsedOvers;
      }

      const { data } = await api.post<{ innings: LiveInnings }>(
        `/matches/${match.id}/innings`,
        payload,
      );
      showSuccess(`Innings ${inningsNumber} started!`);
      onStarted(data.innings);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to start innings."));
    } finally {
      setSubmitting(false);
    }
  };

  const bowlingTeam = match?.teams.find((t) => t.id === bowlingTeamId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      eyebrow={`Innings ${inningsNumber}`}
      title={inningsNumber === 1 ? "Start Match" : `Start Innings ${inningsNumber}`}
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
            disabled={submitting || loadingSquads}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#10B981] px-5 text-sm font-semibold text-white hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
          >
            <Play className="h-4 w-4" strokeWidth={2.5} />
            {submitting ? "Starting..." : "Start Innings"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="start-batting-team"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Batting Team
            </label>
            <select
              id="start-batting-team"
              value={battingTeamId}
              onChange={(e) => setBattingTeamId(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {match?.teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name} ({team.shortName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]">
              Bowling Team
            </label>
            <div className="flex h-10 items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm font-semibold text-[#475569]">
              {bowlingTeam ? `${bowlingTeam.name} (${bowlingTeam.shortName})` : "—"}
            </div>
          </div>
        </div>

        {loadingSquads ? (
          <div className="flex justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] py-8">
            <Loader size="sm" text="Loading squads..." />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="start-striker"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Opening Striker
              </label>
              <select
                id="start-striker"
                value={strikerId}
                onChange={(e) => setStrikerId(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
              >
                <option value="">Select striker...</option>
                {battingPlayers.map((p) => (
                  <option key={p.id} value={p.id} disabled={p.id === nonStrikerId}>
                    {p.displayName} ({p.role.replace("_", " ")})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="start-non-striker"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Opening Non-Striker
              </label>
              <select
                id="start-non-striker"
                value={nonStrikerId}
                onChange={(e) => setNonStrikerId(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
              >
                <option value="">Select non-striker...</option>
                {battingPlayers.map((p) => (
                  <option key={p.id} value={p.id} disabled={p.id === strikerId}>
                    {p.displayName} ({p.role.replace("_", " ")})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="start-bowler"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Opening Bowler
              </label>
              <select
                id="start-bowler"
                value={bowlerId}
                onChange={(e) => setBowlerId(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
              >
                <option value="">Select bowler...</option>
                {bowlingPlayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName} ({p.role.replace("_", " ")})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="start-max-overs"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Overs Limit <span className="font-normal text-[#94A3B8]">(blank = unlimited)</span>
              </label>
              <input
                id="start-max-overs"
                type="number"
                min={1}
                value={maxOvers}
                onChange={(e) => setMaxOvers(e.target.value)}
                placeholder="e.g. 20"
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] tabular-nums focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
