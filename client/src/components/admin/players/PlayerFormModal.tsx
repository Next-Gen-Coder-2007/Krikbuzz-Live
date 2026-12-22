import { useEffect, useId, useState, type FormEvent } from "react";
import { api } from "../../../api/client.ts";
import { COUNTRIES, getCountryCodeByName } from "../../../data/countries.ts";
import ImageUpload from "../../ImageUpload.tsx";
import Modal from "../../Modal.tsx";
import PlayerAvatar from "./PlayerAvatar.tsx";
import {
  BATTING_STYLES,
  BOWLING_STYLES,
  PLAYER_GENDERS,
  PLAYER_ROLES,
  PLAYER_STATUSES,
  type BattingStyle,
  type BowlingStyle,
  type Player,
  type PlayerFormErrors,
  type PlayerFormValues,
  type PlayerGender,
  type PlayerRole,
  type PlayerStatus,
  type PlayerWritePayload,
} from "./types.ts";

interface PlayerFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialPlayer?: Player | null;
  existingPlayers: Player[];
  submitting?: boolean;
  onClose: () => void;
  onSave: (values: PlayerWritePayload, editingId?: string) => void;
}

const MIN_DOB_ISO = "1900-01-01";
const MAX_DOB_ISO = (() => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 5);
  return d.toISOString().slice(0, 10);
})();

const DEFAULT_VALUES: PlayerFormValues = {
  fullName: "",
  displayName: "",
  slug: "",
  dateOfBirth: "",
  nationality: "",
  countryCode: "",
  state: "",
  city: "",
  gender: "men",
  profileImage: "",
  role: "batter",
  battingStyle: "right_hand",
  bowlingStyle: "none",
  height: "",
  biography: "",
  status: "active",
  team: "",
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function playerToFormValues(player: Player): PlayerFormValues {
  return {
    fullName: player.fullName,
    displayName: player.displayName,
    slug: player.slug,
    dateOfBirth: player.dateOfBirth ?? "",
    nationality: player.nationality,
    countryCode: player.countryCode,
    state: player.state ?? "",
    city: player.city ?? "",
    gender: player.gender,
    profileImage: player.profileImage ?? "",
    role: player.role,
    battingStyle: player.battingStyle,
    bowlingStyle: player.bowlingStyle,
    height: player.height !== undefined ? String(player.height) : "",
    biography: player.biography ?? "",
    status: player.status,
    team: player.team?.id ?? "",
  };
}

export default function PlayerFormModal({
  open,
  mode,
  initialPlayer,
  existingPlayers,
  submitting = false,
  onClose,
  onSave,
}: PlayerFormModalProps) {
  const formId = useId();
  const [values, setValues] = useState<PlayerFormValues>(DEFAULT_VALUES);
  const [errors, setErrors] = useState<PlayerFormErrors>({});
  const [slugTouched, setSlugTouched] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [teamOptions, setTeamOptions] = useState<
    { id: string; name: string; shortName: string }[]
  >([]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    api
      .get<{ teams: { id: string; name: string; shortName: string }[] }>("/teams")
      .then(({ data }) => {
        if (active) setTeamOptions(data.teams);
      })
      .catch(() => {
        if (active) setTeamOptions([]);
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setValues(
      mode === "edit" && initialPlayer ? playerToFormValues(initialPlayer) : DEFAULT_VALUES,
    );
    setSlugTouched(mode === "edit");
    setErrors({});
    setUploadingImage(false);
  }, [open, mode, initialPlayer]);

  const setField = <K extends keyof PlayerFormValues>(key: K, value: PlayerFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleFullNameChange = (nextName: string) => {
    setValues((prev) => ({
      ...prev,
      fullName: nextName,
      ...(slugTouched ? {} : { slug: slugify(nextName) }),
    }));
    if (errors.fullName || errors.slug) {
      setErrors((prev) => ({ ...prev, fullName: undefined, slug: undefined }));
    }
  };

  const handleNationalityChange = (nextCountry: string) => {
    const autoCode = getCountryCodeByName(nextCountry);
    setValues((prev) => ({
      ...prev,
      nationality: nextCountry,
      countryCode: autoCode,
    }));
    if (errors.nationality || errors.countryCode) {
      setErrors((prev) => ({ ...prev, nationality: undefined, countryCode: undefined }));
    }
  };

  const validate = (): PlayerFormErrors => {
    const next: PlayerFormErrors = {};
    const fullName = values.fullName.trim();
    const displayName = values.displayName.trim();
    const slug = (values.slug.trim() || slugify(fullName)).toLowerCase();
    const nationality = values.nationality.trim();
    const countryCode = values.countryCode.trim().toUpperCase();
    const heightRaw = values.height.trim();

    if (!fullName) {
      next.fullName = "Full name is required.";
    } else if (fullName.length < 2) {
      next.fullName = "Full name must be at least 2 characters.";
    } else if (fullName.length > 100) {
      next.fullName = "Full name must be 100 characters or fewer.";
    }

    if (!displayName) {
      next.displayName = "Display name is required.";
    } else if (displayName.length < 2) {
      next.displayName = "Display name must be at least 2 characters.";
    } else if (displayName.length > 60) {
      next.displayName = "Display name must be 60 characters or fewer.";
    }

    if (!slug) {
      next.slug = "Slug is required.";
    } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      next.slug = "Use lowercase letters, numbers, and hyphens only.";
    } else {
      const dupSlug = existingPlayers.some(
        (p) => p.slug === slug && (mode !== "edit" || p.id !== initialPlayer?.id),
      );
      if (dupSlug) {
        next.slug = `Slug "${slug}" is already in use.`;
      }
    }

    if (!nationality) {
      next.nationality = "Please select a nationality.";
    }

    if (!countryCode || !/^[A-Z]{2,3}$/.test(countryCode)) {
      next.countryCode = "Country code is generated when you pick a nationality.";
    }

    if (values.dateOfBirth) {
      const ms = Date.parse(values.dateOfBirth);
      if (Number.isNaN(ms)) {
        next.dateOfBirth = "Enter a valid date.";
      } else if (values.dateOfBirth < MIN_DOB_ISO || values.dateOfBirth > MAX_DOB_ISO) {
        next.dateOfBirth = "Player must be at least 5 years old (1900 to 5 years ago).";
      }
    }

    if (
      (values.role === "batter" ||
        values.role === "wicket_keeper" ||
        values.role === "all_rounder") &&
      values.battingStyle === "none"
    ) {
      next.battingStyle = "Select a batting style for this role.";
    }

    if (
      (values.role === "bowler" || values.role === "all_rounder") &&
      values.bowlingStyle === "none"
    ) {
      next.bowlingStyle = "Select a bowling style for bowlers and all-rounders.";
    }

    if (heightRaw) {
      const height = Number(heightRaw);
      if (Number.isNaN(height) || height < 100 || height > 250) {
        next.height = "Height must be between 100 and 250 cm.";
      }
    }

    return next;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (uploadingImage) return;

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const isPureBowler = values.role === "bowler";
    const isNonBowler = values.role === "batter" || values.role === "wicket_keeper";
    const heightRaw = values.height.trim();
    const payload: PlayerWritePayload = {
      fullName: values.fullName.trim(),
      displayName: values.displayName.trim(),
      slug: (values.slug.trim() || slugify(values.fullName)).toLowerCase(),
      dateOfBirth: values.dateOfBirth.trim() || null,
      nationality: values.nationality.trim(),
      countryCode: values.countryCode.trim().toUpperCase(),
      state: values.state.trim(),
      city: values.city.trim(),
      gender: values.gender,
      profileImage: values.profileImage.trim(),
      role: values.role,
      battingStyle: isPureBowler ? "none" : values.battingStyle,
      bowlingStyle: isNonBowler ? "none" : values.bowlingStyle,
      height: heightRaw ? Number(heightRaw) : null,
      biography: values.biography.trim(),
      status: values.status,
      team: values.team || null,
    };

    onSave(payload, mode === "edit" ? initialPlayer?.id : undefined);
  };

  const busy = submitting || uploadingImage;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      eyebrow={mode === "create" ? "New Entry" : "Update Player"}
      title={
        mode === "create" ? "Add New Player" : `Edit ${initialPlayer?.displayName ?? "Player"}`
      }
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            disabled={busy}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
          >
            {uploadingImage
              ? "Uploading photo..."
              : submitting
                ? mode === "create"
                  ? "Creating..."
                  : "Saving..."
                : mode === "create"
                  ? "Create Player"
                  : "Save Changes"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="flex items-center gap-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
          <PlayerAvatar
            name={values.displayName || values.fullName || "Player"}
            imageUrl={values.profileImage}
            size="lg"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
              Live Preview
            </p>
            <p className="truncate text-base font-extrabold text-[#111827]">
              {values.displayName.trim() || values.fullName.trim() || "Player Name"}
            </p>
            <p className="truncate text-xs font-medium text-[#64748B]">
              {values.nationality.trim() || "Select nationality"}
              {values.countryCode ? ` (${values.countryCode})` : ""}
            </p>
          </div>
        </div>

        <ImageUpload
          label="Profile Image"
          value={values.profileImage}
          onChange={(url) => setField("profileImage", url)}
          onUploadingChange={setUploadingImage}
          error={errors.profileImage}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="player-full-name"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Full Name <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="player-full-name"
              type="text"
              value={values.fullName}
              onChange={(e) => handleFullNameChange(e.target.value)}
              placeholder="e.g. Virat Kohli"
              aria-invalid={Boolean(errors.fullName)}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none ${
                errors.fullName
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.fullName && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.fullName}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="player-display-name"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Display Name <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="player-display-name"
              type="text"
              value={values.displayName}
              onChange={(e) => setField("displayName", e.target.value)}
              placeholder="e.g. V. Kohli"
              aria-invalid={Boolean(errors.displayName)}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none ${
                errors.displayName
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.displayName && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.displayName}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="player-slug"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Slug <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="player-slug"
              type="text"
              value={values.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setField("slug", e.target.value.toLowerCase());
              }}
              placeholder="e.g. virat-kohli"
              aria-invalid={Boolean(errors.slug)}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none ${
                errors.slug
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.slug && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.slug}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="player-nationality"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Nationality <span className="text-[#DC2626]">*</span>
            </label>
            <select
              id="player-nationality"
              value={values.nationality}
              onChange={(e) => handleNationalityChange(e.target.value)}
              aria-invalid={Boolean(errors.nationality)}
              className={`h-10 w-full rounded-lg border px-3 text-sm font-medium text-[#111827] focus:outline-none cursor-pointer ${
                errors.nationality
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            >
              <option value="">Select a country...</option>
              {COUNTRIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            {errors.nationality && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.nationality}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="player-country-code"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Country Code <span className="font-normal text-[#94A3B8]">(auto)</span>
            </label>
            <input
              id="player-country-code"
              type="text"
              readOnly
              value={values.countryCode}
              placeholder="Auto-generated"
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm font-bold uppercase tracking-wider text-[#334155] placeholder:font-normal placeholder:tracking-normal placeholder:text-[#94A3B8] focus:outline-none"
            />
            {errors.countryCode && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.countryCode}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="player-state"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              State / Province <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <input
              id="player-state"
              type="text"
              value={values.state}
              onChange={(e) => setField("state", e.target.value)}
              placeholder="e.g. Delhi"
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="player-city"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              City <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <input
              id="player-city"
              type="text"
              value={values.city}
              onChange={(e) => setField("city", e.target.value)}
              placeholder="e.g. New Delhi"
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="player-role"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Role
            </label>
            <select
              id="player-role"
              value={values.role}
              onChange={(e) => {
                const nextRole = e.target.value as PlayerRole;
                const isPureBowler = nextRole === "bowler";
                const isNonBowler = nextRole === "batter" || nextRole === "wicket_keeper";
                setValues((prev) => ({
                  ...prev,
                  role: nextRole,
                  battingStyle: isPureBowler
                    ? "none"
                    : prev.battingStyle === "none"
                      ? "right_hand"
                      : prev.battingStyle,
                  bowlingStyle: isNonBowler
                    ? "none"
                    : prev.bowlingStyle === "none"
                      ? "fast"
                      : prev.bowlingStyle,
                }));
                if (errors.battingStyle || errors.bowlingStyle) {
                  setErrors((prev) => ({
                    ...prev,
                    battingStyle: undefined,
                    bowlingStyle: undefined,
                  }));
                }
              }}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {PLAYER_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="player-gender"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Gender
            </label>
            <select
              id="player-gender"
              value={values.gender}
              onChange={(e) => setField("gender", e.target.value as PlayerGender)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {PLAYER_GENDERS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          {values.role !== "bowler" && (
            <div>
              <label
                htmlFor="player-batting-style"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Batting Style <span className="text-[#DC2626]">*</span>
              </label>
              <select
                id="player-batting-style"
                value={values.battingStyle}
                onChange={(e) => setField("battingStyle", e.target.value as BattingStyle)}
                aria-invalid={Boolean(errors.battingStyle)}
                className={`h-10 w-full rounded-lg border px-3 text-sm font-medium text-[#111827] focus:outline-none cursor-pointer ${
                  errors.battingStyle
                    ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                    : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
                }`}
              >
                {BATTING_STYLES.filter((b) => b.value !== "none").map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
              {errors.battingStyle && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.battingStyle}</p>
              )}
            </div>
          )}

          {(values.role === "bowler" || values.role === "all_rounder") && (
            <div>
              <label
                htmlFor="player-bowling-style"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
              >
                Bowling Style <span className="text-[#DC2626]">*</span>
              </label>
              <select
                id="player-bowling-style"
                value={values.bowlingStyle}
                onChange={(e) => setField("bowlingStyle", e.target.value as BowlingStyle)}
                aria-invalid={Boolean(errors.bowlingStyle)}
                className={`h-10 w-full rounded-lg border px-3 text-sm font-medium text-[#111827] focus:outline-none cursor-pointer ${
                  errors.bowlingStyle
                    ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                    : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
                }`}
              >
                {BOWLING_STYLES.filter((b) => b.value !== "none").map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
              {errors.bowlingStyle && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.bowlingStyle}</p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="player-dob"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Date of Birth <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <input
              id="player-dob"
              type="date"
              min={MIN_DOB_ISO}
              max={MAX_DOB_ISO}
              value={values.dateOfBirth}
              onChange={(e) => setField("dateOfBirth", e.target.value)}
              aria-invalid={Boolean(errors.dateOfBirth)}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] tabular-nums focus:outline-none ${
                errors.dateOfBirth
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.dateOfBirth && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.dateOfBirth}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="player-height"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Height (cm) <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <input
              id="player-height"
              type="number"
              min={100}
              max={250}
              step="0.1"
              value={values.height}
              onChange={(e) => setField("height", e.target.value)}
              placeholder="e.g. 175"
              aria-invalid={Boolean(errors.height)}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] tabular-nums placeholder:text-[#94A3B8] focus:outline-none ${
                errors.height
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.height && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.height}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="player-team"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Team <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <select
              id="player-team"
              value={values.team}
              onChange={(e) => setField("team", e.target.value)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="">No team assigned</option>
              {teamOptions.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name} ({team.shortName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="player-status"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Status
            </label>
            <select
              id="player-status"
              value={values.status}
              onChange={(e) => setField("status", e.target.value as PlayerStatus)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {PLAYER_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="player-bio"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Biography <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <textarea
              id="player-bio"
              rows={3}
              maxLength={1000}
              value={values.biography}
              onChange={(e) => setField("biography", e.target.value)}
              placeholder="Short bio about this player..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
