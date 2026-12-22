export type PlayerGender = "men" | "women";

export type PlayerRole = "batter" | "bowler" | "all_rounder" | "wicket_keeper";

export type BattingStyle = "right_hand" | "left_hand" | "none";

export type BowlingStyle =
  | "fast"
  | "medium"
  | "off_spin"
  | "leg_spin"
  | "left_arm_orthodox"
  | "chinaman"
  | "none";

export type PlayerStatus = "active" | "inactive" | "retired" | "suspended";

export interface PlayerTeamRef {
  id: string;
  name: string;
  shortName: string;
  primaryColor?: string;
  logo?: string;
}

export interface Player {
  id: string;
  fullName: string;
  displayName: string;
  slug: string;
  dateOfBirth?: string;
  nationality: string;
  countryCode: string;
  state?: string;
  city?: string;
  gender: PlayerGender;
  profileImage?: string;
  role: PlayerRole;
  battingStyle: BattingStyle;
  bowlingStyle: BowlingStyle;
  height?: number;
  biography?: string;
  status: PlayerStatus;
  team?: PlayerTeamRef;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerWritePayload {
  fullName: string;
  displayName: string;
  slug: string;
  dateOfBirth: string | null;
  nationality: string;
  countryCode: string;
  state: string;
  city: string;
  gender: PlayerGender;
  profileImage: string;
  role: PlayerRole;
  battingStyle: BattingStyle;
  bowlingStyle: BowlingStyle;
  height: number | null;
  biography: string;
  status: PlayerStatus;
  team: string | null;
}

export interface PlayerFormValues {
  fullName: string;
  displayName: string;
  slug: string;
  dateOfBirth: string;
  nationality: string;
  countryCode: string;
  state: string;
  city: string;
  gender: PlayerGender;
  profileImage: string;
  role: PlayerRole;
  battingStyle: BattingStyle;
  bowlingStyle: BowlingStyle;
  height: string;
  biography: string;
  status: PlayerStatus;
  team: string;
}

export type PlayerFormErrors = Partial<Record<keyof PlayerFormValues, string>>;

export const PLAYER_GENDERS: { value: PlayerGender; label: string }[] = [
  { value: "men", label: "Men" },
  { value: "women", label: "Women" },
];

export const PLAYER_ROLES: { value: PlayerRole; label: string }[] = [
  { value: "batter", label: "Batter" },
  { value: "bowler", label: "Bowler" },
  { value: "all_rounder", label: "All-Rounder" },
  { value: "wicket_keeper", label: "Wicket-Keeper" },
];

export const BATTING_STYLES: { value: BattingStyle; label: string }[] = [
  { value: "right_hand", label: "Right-Hand" },
  { value: "left_hand", label: "Left-Hand" },
];

export const BOWLING_STYLES: { value: BowlingStyle; label: string }[] = [
  { value: "none", label: "None" },
  { value: "fast", label: "Fast" },
  { value: "medium", label: "Medium" },
  { value: "off_spin", label: "Off Spin" },
  { value: "leg_spin", label: "Leg Spin" },
  { value: "left_arm_orthodox", label: "Left-Arm Orthodox" },
  { value: "chinaman", label: "Chinaman" },
];

export const PLAYER_STATUSES: { value: PlayerStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "retired", label: "Retired" },
  { value: "suspended", label: "Suspended" },
];

export const PLAYER_ROLE_LABELS: Record<PlayerRole, string> = {
  batter: "Batter",
  bowler: "Bowler",
  all_rounder: "All-Rounder",
  wicket_keeper: "Wicket-Keeper",
};

export const BATTING_STYLE_LABELS: Record<BattingStyle, string> = {
  right_hand: "Right-Hand",
  left_hand: "Left-Hand",
  none: "None",
};

export const BOWLING_STYLE_LABELS: Record<BowlingStyle, string> = {
  none: "None",
  fast: "Fast",
  medium: "Medium",
  off_spin: "Off Spin",
  leg_spin: "Leg Spin",
  left_arm_orthodox: "Left-Arm Orthodox",
  chinaman: "Chinaman",
};

export const PLAYER_GENDER_LABELS: Record<PlayerGender, string> = {
  men: "Men",
  women: "Women",
};
