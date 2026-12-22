export const COMMENTARY_TYPES = [
  "BALL_COMMENTARY",
  "OVER_SUMMARY",
  "WICKET_ANNOUNCEMENT",
  "BOUNDARY_ANNOUNCEMENT",
  "PARTNERSHIP_UPDATE",
  "INNINGS_SUMMARY",
  "MATCH_SITUATION",
  "MATCH_RESULT",
] as const;

export type CommentaryType = (typeof COMMENTARY_TYPES)[number];

export const COMMENTARY_SOURCES = ["gemini", "fallback"] as const;
export type CommentarySource = (typeof COMMENTARY_SOURCES)[number];

export const COMMENTARY_STATUSES = ["pending", "published", "failed"] as const;
export type CommentaryStatus = (typeof COMMENTARY_STATUSES)[number];

export interface RecentEventSummary {
  over: number;
  ball: number;
  runs: number;
  isWicket: boolean;
  extraType: string;
}

export interface CommentaryEventContext {
  matchId: string;
  cycleId: string | null;
  format: "T20" | "ODI" | "TEST";
  venue: string;
  inningsNumber: number;
  over: number;
  ball: number;
  eventSequence: number;
  type: CommentaryType;
  battingTeam: string;
  bowlingTeam: string;
  striker: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  totalRunsOnBall: number;
  extraType: string;
  extraRuns: number;
  isBoundary: boolean;
  boundaryType: "none" | "four" | "six";
  isWicket: boolean;
  wicketKind?: string | undefined;
  playerOut?: string | undefined;
  fielder?: string | undefined;
  score: number;
  wickets: number;
  overs: string;
  maxOvers: number | null;
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  overCompleted: boolean;
  inningsCompleted: boolean;
  endReason?: string | null | undefined;
  recentBalls: RecentEventSummary[];
}

export interface FormattedCommentary {
  id: string;
  matchId: string;
  innings: number;
  over: number;
  ball: number;
  eventSequence: number;
  type: CommentaryType;
  commentary: string;
  generatedBy: CommentarySource;
  status: CommentaryStatus;
  model: string | null;
  createdAt: string;
}

export interface GeminiGenerationResult {
  commentary: string;
  model: string;
}
