export type TeamType = "international" | "franchise" | "domestic" | "club" | "other";

export type TeamGender = "men" | "women" | "mixed";

export type TeamStatus = "active" | "inactive";

export interface Team {
  id: string;
  name: string;
  shortName: string;
  slug: string;
  teamType: TeamType;
  gender: TeamGender;
  country: string;
  countryCode: string;
  state?: string;
  city?: string;
  logo?: string;
  description?: string;
  foundedYear?: number;
  homeGround?: string;
  primaryColor?: string;
  secondaryColor?: string;
  status: TeamStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TeamWritePayload {
  name: string;
  shortName: string;
  slug: string;
  teamType: TeamType;
  gender: TeamGender;
  country: string;
  countryCode: string;
  state: string;
  city: string;
  logo: string;
  description: string;
  foundedYear: number | null;
  homeGround: string;
  primaryColor: string;
  secondaryColor: string;
  status: TeamStatus;
}

export interface TeamFormValues {
  name: string;
  shortName: string;
  slug: string;
  teamType: TeamType;
  gender: TeamGender;
  country: string;
  countryCode: string;
  state: string;
  city: string;
  logo: string;
  description: string;
  foundedYear: string;
  homeGround: string;
  primaryColor: string;
  secondaryColor: string;
  status: TeamStatus;
}

export type TeamFormErrors = Partial<Record<keyof TeamFormValues, string>>;

export const TEAM_TYPES: { value: TeamType; label: string }[] = [
  { value: "international", label: "International" },
  { value: "franchise", label: "Franchise" },
  { value: "domestic", label: "Domestic" },
  { value: "club", label: "Club" },
  { value: "other", label: "Other" },
];

export const TEAM_GENDERS: { value: TeamGender; label: string }[] = [
  { value: "men", label: "Men" },
  { value: "women", label: "Women" },
  { value: "mixed", label: "Mixed" },
];

export const TEAM_STATUSES: { value: TeamStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

export const TEAM_COLOR_SWATCHES = [
  "#2563EB",
  "#0F766E",
  "#059669",
  "#D97706",
  "#DC2626",
  "#4F46E5",
  "#0284C7",
  "#111827",
];

export const TEAM_TYPE_LABELS: Record<TeamType, string> = {
  international: "International",
  franchise: "Franchise",
  domestic: "Domestic",
  club: "Club",
  other: "Other",
};

export const TEAM_GENDER_LABELS: Record<TeamGender, string> = {
  men: "Men",
  women: "Women",
  mixed: "Mixed",
};
