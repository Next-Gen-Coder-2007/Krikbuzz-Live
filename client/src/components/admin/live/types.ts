export type ExtraType = "none" | "wide" | "no_ball" | "bye" | "leg_bye" | "penalty";

export type WicketKind =
  | "bowled"
  | "caught"
  | "lbw"
  | "run_out"
  | "stumped"
  | "hit_wicket"
  | "retired_out"
  | "timed_out"
  | "obstructing_field";

export interface LiveInningsExtras {
  wide: number;
  noBall: number;
  bye: number;
  legBye: number;
  penalty: number;
  total: number;
}

export interface LiveInnings {
  id: string;
  matchId: string;
  inningsNumber: number;
  battingTeam: string | { _id: string; name: string; shortName: string; logo?: string; primaryColor?: string };
  bowlingTeam: string | { _id: string; name: string; shortName: string; logo?: string; primaryColor?: string };
  maxOvers: number | null;
  target: number | null;
  status: "in_progress" | "completed";
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  oversDecimal: number;
  runRate: number;
  requiredRunRate: number | null;
  extras: LiveInningsExtras;
  currentStriker: string | null;
  currentNonStriker: string | null;
  currentBowler: string | null;
  lastOverBowler: string | null;
  needsNewBatter: boolean;
  needsNewBowler: boolean;
  endReason: string | null;
  lastBallSequence: number;
  version: number;
}

export interface PlayerMini {
  _id?: string;
  id?: string;
  displayName?: string;
  fullName?: string;
  role?: string;
}

export interface LiveBall {
  id: string;
  matchId: string;
  inningsId: string;
  inningsNumber: number;
  sequence: number;
  over: number;
  ballInOver: number;
  isLegalDelivery: boolean;
  striker: string | PlayerMini;
  nonStriker: string | PlayerMini;
  bowler: string | PlayerMini;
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
  boundaryType: "none" | "four" | "six";
  wicket: {
    isWicket: boolean;
    kind?: WicketKind;
    playerOut?: string | PlayerMini;
    fielder?: string | PlayerMini;
  };
  isBowlerWicket: boolean;
  strikeRotated: boolean;
  overCompleted: boolean;
  inningsCompleted: boolean;
  commentary?: string;
  createdAt: string;
}

export interface BattingScorecardRow {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string;
}

export interface BowlingScorecardRow {
  playerId: string;
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  runs: number;
  overs: string;
  playerOut: string;
  kind: string;
}

export interface ScorecardInnings extends LiveInnings {
  batting: BattingScorecardRow[];
  bowling: BowlingScorecardRow[];
  fallOfWickets: FallOfWicket[];
}

export interface MatchResult {
  winnerTeamId: string | null;
  winnerName: string | null;
  winnerShortName: string | null;
  margin: string;
  summary: string;
  isTie: boolean;
  completedAt: string;
}

export interface MatchScorecard {
  match: {
    id: string;
    title: string;
    format: "T20" | "ODI" | "TEST";
    venue: string;
    startTime: string;
    status: "upcoming" | "live" | "completed";
    result?: MatchResult | null;
    teams: {
      _id: string;
      name: string;
      shortName: string;
      logo?: string;
      primaryColor?: string;
    }[];
  };
  innings: ScorecardInnings[];
}

export const WICKET_KIND_OPTIONS: { value: WicketKind; label: string }[] = [
  { value: "bowled", label: "Bowled" },
  { value: "caught", label: "Caught" },
  { value: "lbw", label: "LBW" },
  { value: "run_out", label: "Run Out" },
  { value: "stumped", label: "Stumped" },
  { value: "hit_wicket", label: "Hit Wicket" },
  { value: "retired_out", label: "Retired Out" },
  { value: "obstructing_field", label: "Obstructing Field" },
];

export function resolveId(val: string | { _id?: string; id?: string } | null | undefined): string {
  if (!val) return "";
  if (typeof val === "string") return val;
  return val._id ?? val.id ?? "";
}

export function getBallBadgeText(ball: LiveBall): string {
  if (ball.wicket?.isWicket) return "W";
  if (ball.extras.type === "wide") return ball.extras.wide > 1 ? `${ball.extras.wide}Wd` : "Wd";
  if (ball.extras.type === "no_ball") {
    return ball.totalRuns > 1 ? `${ball.totalRuns}Nb` : "Nb";
  }
  if (ball.extras.type === "bye") return `${ball.extras.bye}B`;
  if (ball.extras.type === "leg_bye") return `${ball.extras.legBye}Lb`;
  if (ball.extras.type === "penalty") return `${ball.extras.penalty}P`;
  return String(ball.runsOffBat);
}

export type CommentaryType =
  | "BALL_COMMENTARY"
  | "OVER_SUMMARY"
  | "WICKET_ANNOUNCEMENT"
  | "BOUNDARY_ANNOUNCEMENT"
  | "PARTNERSHIP_UPDATE"
  | "INNINGS_SUMMARY"
  | "MATCH_SITUATION"
  | "MATCH_RESULT";

export interface CommentaryItem {
  id: string;
  matchId: string;
  innings: number;
  over: number;
  ball: number;
  eventSequence: number;
  type: CommentaryType;
  commentary: string;
  generatedBy: "gemini" | "fallback";
  status: "pending" | "published" | "failed";
  model: string | null;
  createdAt: string;
}
