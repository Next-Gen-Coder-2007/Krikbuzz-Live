import type { LiveBall, MatchResult } from "../components/admin/live/types.ts";

export type VoiceEventType =
  | "wicket"
  | "match_result"
  | "six"
  | "four"
  | "innings_summary"
  | "over_summary"
  | "extra"
  | "ball";

export type VoiceSource = "instant" | "ai";

export interface VoiceCommentaryItem {
  id: string;
  text: string;
  priority: number;
  source: VoiceSource;
  eventType: VoiceEventType;
  sequence: number | null;
  createdAt: number;
  ttlMs: number;
  label?: string;
}

export const VOICE_PRIORITIES: Record<VoiceEventType, number> = {
  wicket: 100,
  match_result: 100,
  six: 80,
  four: 80,
  innings_summary: 75,
  over_summary: 65,
  extra: 25,
  ball: 20,
};

function pickVariant(variants: string[], seed: number): string {
  return variants[Math.abs(seed) % variants.length]!;
}

const DOT_LINES = [
  "No run. Good defensive delivery.",
  "Dot ball. Solid defence back down the pitch.",
  "Tight line, no run taken.",
  "Defended carefully into the infield.",
];

const ONE_RUN_LINES = [
  "They take a single.",
  "One run, rotating the strike nicely.",
  "Pushed into the gap for a quick single.",
];

const TWO_RUN_LINES = [
  "Driven well, they come back for two.",
  "Good running between the wickets for a couple.",
];

const THREE_RUN_LINES = [
  "Great placement, they pick up three runs.",
  "Chased down near the rope, three taken.",
];

const FOUR_LINES = [
  "That's four! Beautifully timed.",
  "Four runs! Cracked cleanly to the boundary.",
  "Superb shot, racing away for four.",
];

const SIX_LINES = [
  "Massive hit! That's gone for six!",
  "Six runs! Launched all the way over the boundary!",
  "What a strike! Cleared the rope for six!",
];

const WICKET_LINES = [
  "He's out! A crucial breakthrough!",
  "Wicket! The bowling side strikes!",
  "Gone! Big wicket falls right here!",
];

export function buildInstantBallCommentary(
  ball: LiveBall,
  playerName: (id: string | null) => string,
): VoiceCommentaryItem {
  const strikerId = typeof ball.striker === "string" ? ball.striker : ball.striker.id ?? ball.striker._id ?? null;
  const striker = playerName(strikerId);
  const seed = ball.sequence + ball.over * 7 + ball.ballInOver;
  const overLabel = `${ball.over}.${ball.ballInOver}`;
  const now = Date.now();

  let eventType: VoiceEventType = "ball";
  let text = "";
  let ttlMs = 8_000;

  if (ball.wicket.isWicket) {
    eventType = "wicket";
    const kind = ball.wicket.kind ? ball.wicket.kind.replace(/_/g, " ") : "out";
    const outId =
      typeof ball.wicket.playerOut === "string"
        ? ball.wicket.playerOut
        : ball.wicket.playerOut?.id ?? ball.wicket.playerOut?._id ?? strikerId;
    const outName = playerName(outId);
    const base = pickVariant(WICKET_LINES, seed);
    text = outName && outName !== "—" ? `${base} ${outName} is ${kind}.` : `${base} Dismissed ${kind}.`;
    ttlMs = 25_000;
  } else if (ball.boundaryType === "six") {
    eventType = "six";
    text = pickVariant(SIX_LINES, seed);
    ttlMs = 18_000;
  } else if (ball.boundaryType === "four") {
    eventType = "four";
    text = pickVariant(FOUR_LINES, seed);
    ttlMs = 16_000;
  } else if (ball.extras.type === "wide") {
    eventType = "extra";
    text =
      ball.extras.total > 1
        ? `Wide ball, ${ball.extras.total} extra runs.`
        : "Wide ball. An extra run.";
    ttlMs = 7_000;
  } else if (ball.extras.type === "no_ball") {
    eventType = "extra";
    text =
      ball.runsOffBat > 0
        ? `No ball! Plus ${ball.runsOffBat} off the bat.`
        : "No ball. Extra run and a free hit coming up.";
    ttlMs = 9_000;
  } else if (ball.extras.type === "bye") {
    eventType = "extra";
    text = `${ball.extras.bye} bye${ball.extras.bye === 1 ? "" : "s"} taken.`;
    ttlMs = 7_000;
  } else if (ball.extras.type === "leg_bye") {
    eventType = "extra";
    text = `${ball.extras.legBye} leg bye${ball.extras.legBye === 1 ? "" : "s"}.`;
    ttlMs = 7_000;
  } else if (ball.runsOffBat === 0) {
    eventType = "ball";
    text = pickVariant(DOT_LINES, seed);
    ttlMs = 5_000;
  } else if (ball.runsOffBat === 1) {
    eventType = "ball";
    text = pickVariant(ONE_RUN_LINES, seed);
    ttlMs = 6_000;
  } else if (ball.runsOffBat === 2) {
    eventType = "ball";
    text = pickVariant(TWO_RUN_LINES, seed);
    ttlMs = 6_000;
  } else if (ball.runsOffBat === 3) {
    eventType = "ball";
    text = pickVariant(THREE_RUN_LINES, seed);
    ttlMs = 7_000;
  } else {
    eventType = "ball";
    text = `${ball.runsOffBat} runs taken${striker && striker !== "—" ? ` by ${striker}` : ""}.`;
    ttlMs = 7_000;
  }

  if (ball.overCompleted) {
    text = `${text} End of over ${ball.over + 1}.`;
    if (VOICE_PRIORITIES.over_summary > VOICE_PRIORITIES[eventType]) {
      eventType = "over_summary";
    }
    ttlMs = Math.max(ttlMs, 14_000);
  }

  return {
    id: `instant-${ball.matchId}-${ball.sequence}`,
    text,
    priority: VOICE_PRIORITIES[eventType],
    source: "instant",
    eventType,
    sequence: ball.sequence,
    createdAt: now,
    ttlMs,
    label: `Over ${overLabel}`,
  };
}

export function buildMatchResultCommentary(
  matchId: string,
  result: MatchResult,
): VoiceCommentaryItem {
  return {
    id: `result-${matchId}`,
    text: result.summary
      ? `That's the match! ${result.summary}.`
      : "That's the end of the match!",
    priority: VOICE_PRIORITIES.match_result,
    source: "instant",
    eventType: "match_result",
    sequence: null,
    createdAt: Date.now(),
    ttlMs: 60_000,
    label: "Final Result",
  };
}
