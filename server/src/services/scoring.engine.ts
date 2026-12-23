import type { BoundaryType, ExtraType, WicketKind } from "../models/ball.model.js";
import type { InningsEndReason } from "../models/innings.model.js";

export class ScoringRuleError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ScoringRuleError";
    this.statusCode = statusCode;
  }
}

export interface ScoringStateSnapshot {
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  maxOvers: number | null;
  target: number | null;
  currentStriker: string;
  currentNonStriker: string;
  currentBowler: string;
  extras: {
    wide: number;
    noBall: number;
    bye: number;
    legBye: number;
    penalty: number;
    total: number;
  };
}

export interface DeliveryInput {
  runsOffBat?: number | undefined;
  extraType?: ExtraType | undefined;
  extraRuns?: number | undefined;
  wicket?:
    | {
        kind: WicketKind;
        playerOut?: string | undefined;
        fielder?: string | undefined;
      }
    | undefined;
  commentary?: string | undefined;
  clientEventId?: string | undefined;
}

export interface ComputedDeliveryOutcome {
  over: number;
  ballInOver: number;
  isLegalDelivery: boolean;
  runsOffBat: number;
  extras: {
    type: ExtraType;
    wide: number;
    noBall: number;
    bye: number;
    legBye: number;
    penalty: number;
    total: number;
  };
  totalRuns: number;
  bowlerRunsConceded: number;
  isBoundary: boolean;
  boundaryType: BoundaryType;
  isWicket: boolean;
  wicketKind?: WicketKind | undefined;
  playerOut?: string | undefined;
  fielder?: string | undefined;
  isBowlerWicket: boolean;
  strikeRotated: boolean;
  overCompleted: boolean;
  inningsCompleted: boolean;
  endReason: InningsEndReason | null;
  nextTotalRuns: number;
  nextWickets: number;
  nextLegalBalls: number;
  nextExtras: {
    wide: number;
    noBall: number;
    bye: number;
    legBye: number;
    penalty: number;
    total: number;
  };
  nextStriker: string | null;
  nextNonStriker: string | null;
  needsNewBatter: boolean;
  needsNewBowler: boolean;
  nextBowler: string | null;
  lastOverBowler: string | null;
}

const NON_BOWLER_WICKET_KINDS = new Set<WicketKind>([
  "run_out",
  "retired_out",
  "timed_out",
  "obstructing_field",
]);

const WIDE_ALLOWED_WICKET_KINDS = new Set<WicketKind>([
  "stumped",
  "run_out",
  "hit_wicket",
  "obstructing_field",
]);

const NO_BALL_ALLOWED_WICKET_KINDS = new Set<WicketKind>([
  "run_out",
  "obstructing_field",
]);

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${completedOvers}.${balls}`;
}

export function calculateOversDecimal(legalBalls: number): number {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safe / 6);
  const balls = safe % 6;
  return Number(`${completedOvers}.${balls}`);
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calculateRequiredRunRate(
  target: number | null,
  totalRuns: number,
  maxOvers: number | null,
  legalBalls: number,
): number | null {
  if (target === null || maxOvers === null) return null;
  const runsNeeded = target - totalRuns;
  if (runsNeeded <= 0) return 0;
  const remainingBalls = maxOvers * 6 - legalBalls;
  if (remainingBalls <= 0) return null;
  return Number(((runsNeeded * 6) / remainingBalls).toFixed(2));
}

export function isBowlerCreditedWicket(kind: WicketKind): boolean {
  return !NON_BOWLER_WICKET_KINDS.has(kind);
}

export function getDefaultMaxOversForFormat(format: "T20" | "ODI" | "TEST"): number | null {
  if (format === "T20") return 20;
  if (format === "ODI") return 50;
  return null;
}

export function getMaxOversPerBowler(
  format: "T20" | "ODI" | "TEST",
  maxOvers: number | null,
): number | null {
  if (format === "TEST" || maxOvers === null) return null;
  if (format === "T20") return maxOvers <= 20 ? Math.max(1, Math.ceil(maxOvers / 5)) : 4;
  if (format === "ODI") return maxOvers <= 50 ? Math.max(1, Math.ceil(maxOvers / 5)) : 10;
  return Math.max(1, Math.ceil(maxOvers / 5));
}

export function computeDeliveryOutcome(
  state: ScoringStateSnapshot,
  input: DeliveryInput,
): ComputedDeliveryOutcome {
  const runsOffBat = input.runsOffBat ?? 0;
  const extraType: ExtraType = input.extraType ?? "none";
  const extraRuns = input.extraRuns ?? 0;

  if (!Number.isInteger(runsOffBat) || runsOffBat < 0 || runsOffBat > 6) {
    throw new ScoringRuleError("runsOffBat must be an integer between 0 and 6.");
  }

  if (!Number.isInteger(extraRuns) || extraRuns < 0 || extraRuns > 6) {
    throw new ScoringRuleError("extraRuns must be an integer between 0 and 6.");
  }

  // Validate runs vs extraType combinations
  let wide = 0;
  let noBall = 0;
  let bye = 0;
  let legBye = 0;
  let penalty = 0;
  let isLegalDelivery = true;
  let runsCrossedForStrike = 0;

  switch (extraType) {
    case "none": {
      if (extraRuns !== 0) {
        throw new ScoringRuleError("extraRuns must be 0 when extraType is 'none'.");
      }
      isLegalDelivery = true;
      runsCrossedForStrike = runsOffBat;
      break;
    }
    case "wide": {
      if (runsOffBat > 0) {
        throw new ScoringRuleError("Batter cannot score runs off the bat on a wide delivery.");
      }
      wide = 1 + extraRuns;
      isLegalDelivery = false;
      runsCrossedForStrike = extraRuns;
      break;
    }
    case "no_ball": {
      noBall = 1;
      // Optional additional runs taken as byes/leg-byes off a no-ball
      if (extraRuns > 0 && runsOffBat > 0) {
        throw new ScoringRuleError(
          "On a no-ball, specify either runsOffBat or extraRuns (not both).",
        );
      }
      if (extraRuns > 0) {
        bye = extraRuns;
      }
      isLegalDelivery = false;
      runsCrossedForStrike = runsOffBat + extraRuns;
      break;
    }
    case "bye": {
      if (runsOffBat > 0) {
        throw new ScoringRuleError("runsOffBat must be 0 on a bye delivery.");
      }
      if (extraRuns < 1) {
        throw new ScoringRuleError("Bye deliveries must include at least 1 extra run.");
      }
      bye = extraRuns;
      isLegalDelivery = true;
      runsCrossedForStrike = extraRuns;
      break;
    }
    case "leg_bye": {
      if (runsOffBat > 0) {
        throw new ScoringRuleError("runsOffBat must be 0 on a leg-bye delivery.");
      }
      if (extraRuns < 1) {
        throw new ScoringRuleError("Leg-bye deliveries must include at least 1 extra run.");
      }
      legBye = extraRuns;
      isLegalDelivery = true;
      runsCrossedForStrike = extraRuns;
      break;
    }
    case "penalty": {
      if (runsOffBat > 0) {
        throw new ScoringRuleError("runsOffBat must be 0 for penalty runs.");
      }
      if (extraRuns < 1) {
        throw new ScoringRuleError("Penalty deliveries must include at least 1 run.");
      }
      penalty = extraRuns;
      isLegalDelivery = false;
      runsCrossedForStrike = 0;
      break;
    }
  }

  // Validate wicket rules
  const isWicket = Boolean(input.wicket);
  let wicketKind: WicketKind | undefined;
  let playerOut: string | undefined;
  let fielder: string | undefined;
  let isBowlerWicket = false;

  if (input.wicket) {
    wicketKind = input.wicket.kind;

    if (extraType === "wide" && !WIDE_ALLOWED_WICKET_KINDS.has(wicketKind)) {
      throw new ScoringRuleError(
        `A batter cannot be dismissed '${wicketKind}' off a wide delivery.`,
      );
    }

    if (extraType === "no_ball" && !NO_BALL_ALLOWED_WICKET_KINDS.has(wicketKind)) {
      throw new ScoringRuleError(
        `A batter cannot be dismissed '${wicketKind}' off a no-ball.`,
      );
    }

    playerOut = input.wicket.playerOut ?? state.currentStriker;
    if (playerOut !== state.currentStriker && playerOut !== state.currentNonStriker) {
      throw new ScoringRuleError(
        "Dismissed player must be either the current striker or non-striker.",
      );
    }

    if (wicketKind !== "run_out" && wicketKind !== "retired_out" && playerOut !== state.currentStriker) {
      throw new ScoringRuleError(
        `Only the striker can be dismissed '${wicketKind}'.`,
      );
    }

    fielder = input.wicket.fielder;
    isBowlerWicket = isBowlerCreditedWicket(wicketKind);
  }

  // Team runs, extras, bowler-conceded runs, boundaries
  const extrasTotal = wide + noBall + bye + legBye + penalty;
  const totalRuns = runsOffBat + extrasTotal;
  const bowlerRunsConceded = runsOffBat + wide + noBall;

  let boundaryType: BoundaryType = "none";
  if (runsOffBat === 4) boundaryType = "four";
  else if (runsOffBat === 6) boundaryType = "six";
  const isBoundary = boundaryType !== "none";

  // Over / ball position BEFORE incrementing legalBalls
  const over = Math.floor(state.legalBalls / 6);
  const ballInOver = (state.legalBalls % 6) + 1;

  const nextLegalBalls = state.legalBalls + (isLegalDelivery ? 1 : 0);
  const nextTotalRuns = state.totalRuns + totalRuns;
  const nextWickets = state.wickets + (isWicket ? 1 : 0);

  const nextExtras = {
    wide: state.extras.wide + wide,
    noBall: state.extras.noBall + noBall,
    bye: state.extras.bye + bye,
    legBye: state.extras.legBye + legBye,
    penalty: state.extras.penalty + penalty,
    total: state.extras.total + extrasTotal,
  };

  // Over completion (only legal deliveries can complete an over)
  const overCompleted = isLegalDelivery && nextLegalBalls % 6 === 0;

  // Innings completion checks
  let endReason: InningsEndReason | null = null;
  if (state.target !== null && nextTotalRuns >= state.target) {
    endReason = "target_reached";
  } else if (nextWickets >= 10) {
    endReason = "all_out";
  } else if (state.maxOvers !== null && nextLegalBalls >= state.maxOvers * 6) {
    endReason = "overs_completed";
  }
  const inningsCompleted = endReason !== null;

  // Strike rotation: odd runs crossed XOR end-of-over swap
  const oddRunsCrossed = runsCrossedForStrike % 2 === 1;
  const strikeRotated = oddRunsCrossed !== overCompleted;

  let nextStriker: string | null = state.currentStriker;
  let nextNonStriker: string | null = state.currentNonStriker;

  if (strikeRotated) {
    nextStriker = state.currentNonStriker;
    nextNonStriker = state.currentStriker;
  }

  // Clear dismissed batter slot (keeping surviving batter at their rotated end)
  if (isWicket && playerOut) {
    if (nextStriker === playerOut) nextStriker = null;
    if (nextNonStriker === playerOut) nextNonStriker = null;
  }

  const needsNewBatter = !inningsCompleted && isWicket;
  const needsNewBowler = !inningsCompleted && overCompleted;

  return {
    over,
    ballInOver,
    isLegalDelivery,
    runsOffBat,
    extras: {
      type: extraType,
      wide,
      noBall,
      bye,
      legBye,
      penalty,
      total: extrasTotal,
    },
    totalRuns,
    bowlerRunsConceded,
    isBoundary,
    boundaryType,
    isWicket,
    ...(wicketKind ? { wicketKind } : {}),
    ...(playerOut ? { playerOut } : {}),
    ...(fielder ? { fielder } : {}),
    isBowlerWicket,
    strikeRotated,
    overCompleted,
    inningsCompleted,
    endReason,
    nextTotalRuns,
    nextWickets,
    nextLegalBalls,
    nextExtras,
    nextStriker,
    nextNonStriker,
    needsNewBatter,
    needsNewBowler,
    nextBowler: overCompleted ? null : state.currentBowler,
    lastOverBowler: overCompleted ? state.currentBowler : null,
  };
}

export interface MatchResultTeamInfo {
  id: string;
  name: string;
  shortName: string;
}

export interface MatchResultInningsSummary {
  inningsNumber: number;
  battingTeamId: string;
  totalRuns: number;
  wickets: number;
  endReason?: string | null;
}

export interface ComputedMatchResult {
  winnerTeamId: string | null;
  winnerName: string | null;
  winnerShortName: string | null;
  margin: string;
  summary: string;
  isTie: boolean;
}

export function computeMatchResult(
  format: "T20" | "ODI" | "TEST",
  teams: MatchResultTeamInfo[],
  inningsList: MatchResultInningsSummary[],
): ComputedMatchResult {
  const findTeam = (id: string) => teams.find((t) => t.id === id);

  if (format !== "TEST") {
    const first = inningsList.find((i) => i.inningsNumber === 1);
    const second = inningsList.find((i) => i.inningsNumber === 2);
    if (!first || !second) {
      return {
        winnerTeamId: null,
        winnerName: null,
        winnerShortName: null,
        margin: "Incomplete",
        summary: "Match completed without both innings.",
        isTie: false,
      };
    }

    const team1 = findTeam(first.battingTeamId);
    const team2 = findTeam(second.battingTeamId);

    if (second.totalRuns > first.totalRuns) {
      const wicketsLeft = Math.max(1, 10 - second.wickets);
      const margin = `${wicketsLeft} wicket${wicketsLeft === 1 ? "" : "s"}`;
      const name = team2?.name ?? "Chasing Team";
      return {
        winnerTeamId: second.battingTeamId,
        winnerName: name,
        winnerShortName: team2?.shortName ?? name.slice(0, 3).toUpperCase(),
        margin,
        summary: `${name} won by ${margin}`,
        isTie: false,
      };
    }

    if (first.totalRuns > second.totalRuns) {
      const runsDiff = first.totalRuns - second.totalRuns;
      const margin = `${runsDiff} run${runsDiff === 1 ? "" : "s"}`;
      const name = team1?.name ?? "Defending Team";
      return {
        winnerTeamId: first.battingTeamId,
        winnerName: name,
        winnerShortName: team1?.shortName ?? name.slice(0, 3).toUpperCase(),
        margin,
        summary: `${name} won by ${margin}`,
        isTie: false,
      };
    }

    return {
      winnerTeamId: null,
      winnerName: null,
      winnerShortName: null,
      margin: "Tie",
      summary: "Match tied",
      isTie: true,
    };
  }

  // TEST format: compare cumulative runs across innings
  const [teamA, teamB] = teams;
  if (!teamA || !teamB) {
    return {
      winnerTeamId: null,
      winnerName: null,
      winnerShortName: null,
      margin: "Draw",
      summary: "Match ended in a draw",
      isTie: true,
    };
  }
  const runsA = inningsList
    .filter((i) => i.battingTeamId === teamA.id)
    .reduce((sum, i) => sum + i.totalRuns, 0);
  const runsB = inningsList
    .filter((i) => i.battingTeamId === teamB.id)
    .reduce((sum, i) => sum + i.totalRuns, 0);

  if (runsA > runsB) {
    const diff = runsA - runsB;
    const margin = `${diff} run${diff === 1 ? "" : "s"}`;
    return {
      winnerTeamId: teamA.id,
      winnerName: teamA.name,
      winnerShortName: teamA.shortName,
      margin,
      summary: `${teamA.name} won by ${margin}`,
      isTie: false,
    };
  }
  if (runsB > runsA) {
    const diff = runsB - runsA;
    const margin = `${diff} run${diff === 1 ? "" : "s"}`;
    return {
      winnerTeamId: teamB.id,
      winnerName: teamB.name,
      winnerShortName: teamB.shortName,
      margin,
      summary: `${teamB.name} won by ${margin}`,
      isTie: false,
    };
  }
  return {
    winnerTeamId: null,
    winnerName: null,
    winnerShortName: null,
    margin: "Draw",
    summary: "Match ended in a draw",
    isTie: true,
  };
}
