export type MatchFormat = "T20" | "ODI" | "TEST";

export type MatchStatus = "upcoming" | "live" | "completed";

export interface MatchTeamRef {
  id: string;
  name: string;
  shortName: string;
  country: string;
  countryCode: string;
  status: "active" | "inactive";
  logo?: string;
  primaryColor?: string;
}

export interface MatchPlayerRef {
  id: string;
  fullName: string;
  displayName: string;
  role: "batter" | "bowler" | "all_rounder" | "wicket_keeper";
  battingStyle: "right_hand" | "left_hand" | "none";
  bowlingStyle: string;
  profileImage?: string;
  teamId?: string;
}

export interface MatchPlayingXIEntry {
  team: string;
  players: MatchPlayerRef[];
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

export interface Match {
  id: string;
  title: string;
  teams: MatchTeamRef[];
  playingXI: MatchPlayingXIEntry[];
  format: MatchFormat;
  venue: string;
  startTime: string;
  status: MatchStatus;
  result?: MatchResult | null;
  createdBy: {
    id: string;
    name?: string;
    email?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface MatchPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface MatchWritePayload {
  title: string;
  teams: [string, string];
  playingXI: { team: string; players: string[] }[];
  format: MatchFormat;
  venue: string;
  startTime: string;
  status: MatchStatus;
}

export const MATCH_FORMATS: { value: MatchFormat; label: string }[] = [
  { value: "T20", label: "T20" },
  { value: "ODI", label: "ODI" },
  { value: "TEST", label: "TEST" },
];

export const MATCH_STATUSES: { value: MatchStatus; label: string }[] = [
  { value: "upcoming", label: "Upcoming" },
  { value: "live", label: "Live" },
  { value: "completed", label: "Completed" },
];

export const ROLE_SHORT_LABELS: Record<MatchPlayerRef["role"], string> = {
  batter: "BAT",
  bowler: "BOWL",
  all_rounder: "ALL",
  wicket_keeper: "WK",
};
