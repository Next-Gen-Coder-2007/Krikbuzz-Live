import { useEffect, useId, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { COUNTRIES, getCountryCodeByName } from "../../../data/countries.ts";
import ImageUpload from "../../ImageUpload.tsx";
import Modal from "../../Modal.tsx";
import TeamLogo from "./TeamLogo.tsx";
import {
  TEAM_COLOR_SWATCHES,
  TEAM_GENDERS,
  TEAM_STATUSES,
  TEAM_TYPES,
  type Team,
  type TeamFormErrors,
  type TeamFormValues,
  type TeamGender,
  type TeamStatus,
  type TeamType,
  type TeamWritePayload,
} from "./types.ts";

interface TeamFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialTeam?: Team | null;
  existingTeams: Team[];
  submitting?: boolean;
  onClose: () => void;
  onSave: (values: TeamWritePayload, editingId?: string) => void;
}

const CURRENT_YEAR = new Date().getFullYear();

const DEFAULT_VALUES: TeamFormValues = {
  name: "",
  shortName: "",
  slug: "",
  teamType: "international",
  gender: "men",
  country: "",
  countryCode: "",
  state: "",
  city: "",
  logo: "",
  description: "",
  foundedYear: "",
  homeGround: "",
  primaryColor: "#2563EB",
  secondaryColor: "#111827",
  status: "active",
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function teamToFormValues(team: Team): TeamFormValues {
  return {
    name: team.name,
    shortName: team.shortName,
    slug: team.slug,
    teamType: team.teamType,
    gender: team.gender,
    country: team.country,
    countryCode: team.countryCode,
    state: team.state ?? "",
    city: team.city ?? "",
    logo: team.logo ?? "",
    description: team.description ?? "",
    foundedYear: team.foundedYear !== undefined ? String(team.foundedYear) : "",
    homeGround: team.homeGround ?? "",
    primaryColor: team.primaryColor ?? "#2563EB",
    secondaryColor: team.secondaryColor ?? "#111827",
    status: team.status,
  };
}

export default function TeamFormModal({
  open,
  mode,
  initialTeam,
  existingTeams,
  submitting = false,
  onClose,
  onSave,
}: TeamFormModalProps) {
  const formId = useId();
  const [values, setValues] = useState<TeamFormValues>(DEFAULT_VALUES);
  const [errors, setErrors] = useState<TeamFormErrors>({});
  const [slugTouched, setSlugTouched] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValues(mode === "edit" && initialTeam ? teamToFormValues(initialTeam) : DEFAULT_VALUES);
    setSlugTouched(mode === "edit");
    setErrors({});
    setUploadingLogo(false);
  }, [open, mode, initialTeam]);

  const setField = <K extends keyof TeamFormValues>(key: K, value: TeamFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleNameChange = (nextName: string) => {
    setValues((prev) => ({
      ...prev,
      name: nextName,
      ...(slugTouched ? {} : { slug: slugify(nextName) }),
    }));
    if (errors.name || errors.slug) {
      setErrors((prev) => ({ ...prev, name: undefined, slug: undefined }));
    }
  };

  const handleCountryChange = (nextCountry: string) => {
    const autoCode = getCountryCodeByName(nextCountry);
    setValues((prev) => ({
      ...prev,
      country: nextCountry,
      countryCode: autoCode,
    }));
    if (errors.country || errors.countryCode) {
      setErrors((prev) => ({ ...prev, country: undefined, countryCode: undefined }));
    }
  };

  const validate = (): TeamFormErrors => {
    const next: TeamFormErrors = {};
    const name = values.name.trim();
    const shortName = values.shortName.trim().toUpperCase();
    const slug = (values.slug.trim() || slugify(name)).toLowerCase();
    const country = values.country.trim();
    const countryCode = values.countryCode.trim().toUpperCase();
    const foundedRaw = values.foundedYear.trim();
    const primaryColor = values.primaryColor.trim();
    const secondaryColor = values.secondaryColor.trim();

    if (!name) {
      next.name = "Team name is required.";
    } else if (name.length < 2) {
      next.name = "Team name must be at least 2 characters.";
    } else if (name.length > 80) {
      next.name = "Team name must be 80 characters or fewer.";
    }

    if (!shortName) {
      next.shortName = "Short name is required.";
    } else if (!/^[A-Z0-9]{2,6}$/.test(shortName)) {
      next.shortName = "Use 2–6 letters or numbers (e.g. IND, CSK).";
    } else {
      const duplicate = existingTeams.some(
        (t) =>
          t.shortName.toUpperCase() === shortName &&
          (mode !== "edit" || t.id !== initialTeam?.id),
      );
      if (duplicate) {
        next.shortName = `Short name "${shortName}" is already in use.`;
      }
    }

    if (!slug) {
      next.slug = "Slug is required.";
    } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      next.slug = "Use lowercase letters, numbers, and hyphens only.";
    } else {
      const dupSlug = existingTeams.some(
        (t) => t.slug === slug && (mode !== "edit" || t.id !== initialTeam?.id),
      );
      if (dupSlug) {
        next.slug = `Slug "${slug}" is already in use.`;
      }
    }

    if (!country) {
      next.country = "Please select a country.";
    }

    if (!countryCode || !/^[A-Z]{2,3}$/.test(countryCode)) {
      next.countryCode = "Country code is generated when you pick a country.";
    }

    if (foundedRaw) {
      const year = Number(foundedRaw);
      if (!Number.isInteger(year) || year < 1800 || year > CURRENT_YEAR) {
        next.foundedYear = `Enter a valid year between 1800 and ${CURRENT_YEAR}.`;
      }
    }

    if (primaryColor && !/^#[0-9A-Fa-f]{6}$/.test(primaryColor)) {
      next.primaryColor = "Use a valid 6-digit hex color (e.g. #2563EB).";
    }

    if (secondaryColor && !/^#[0-9A-Fa-f]{6}$/.test(secondaryColor)) {
      next.secondaryColor = "Use a valid 6-digit hex color (e.g. #111827).";
    } else if (
      primaryColor &&
      secondaryColor &&
      primaryColor.toUpperCase() === secondaryColor.toUpperCase()
    ) {
      next.secondaryColor = "Secondary color must be different from primary color.";
    }

    return next;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (uploadingLogo) return;

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const isInternational = values.teamType === "international";
    const foundedRaw = values.foundedYear.trim();
    const payload: TeamWritePayload = {
      name: values.name.trim(),
      shortName: values.shortName.trim().toUpperCase(),
      slug: (values.slug.trim() || slugify(values.name)).toLowerCase(),
      teamType: values.teamType,
      gender: values.gender,
      country: values.country.trim(),
      countryCode: values.countryCode.trim().toUpperCase(),
      state: isInternational ? "" : values.state.trim(),
      city: isInternational ? "" : values.city.trim(),
      logo: values.logo.trim(),
      description: values.description.trim(),
      foundedYear: foundedRaw ? Number(foundedRaw) : null,
      homeGround: values.homeGround.trim(),
      primaryColor: values.primaryColor.trim().toUpperCase(),
      secondaryColor: values.secondaryColor.trim().toUpperCase(),
      status: values.status,
    };

    onSave(payload, mode === "edit" ? initialTeam?.id : undefined);
  };

  const busy = submitting || uploadingLogo;
  const primaryHex = /^#[0-9A-Fa-f]{6}$/.test(values.primaryColor.trim())
    ? values.primaryColor.trim()
    : "#2563EB";
  const secondaryHex = /^#[0-9A-Fa-f]{6}$/.test(values.secondaryColor.trim())
    ? values.secondaryColor.trim()
    : "#111827";

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      eyebrow={mode === "create" ? "New Entry" : "Update Team"}
      title={mode === "create" ? "Add New Team" : `Edit ${initialTeam?.name ?? "Team"}`}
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
            {uploadingLogo
              ? "Uploading logo..."
              : submitting
                ? mode === "create"
                  ? "Creating..."
                  : "Saving..."
                : mode === "create"
                  ? "Create Team"
                  : "Save Changes"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="flex items-center gap-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
          <TeamLogo
            name={values.name || "Team"}
            shortName={values.shortName || "TM"}
            accentColor={primaryHex}
            logoUrl={values.logo}
            size="lg"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
              Live Preview
            </p>
            <p className="truncate text-base font-extrabold text-[#111827]">
              {values.name.trim() || "Team Name"}
            </p>
            <p className="truncate text-xs font-medium text-[#64748B]">
              {(values.shortName.trim() || "CODE").toUpperCase()} ·{" "}
              {values.country.trim() || "Select country"}
              {values.countryCode ? ` (${values.countryCode})` : ""}
            </p>
          </div>
        </div>

        <ImageUpload
          label="Team Logo"
          value={values.logo}
          onChange={(url) => setField("logo", url)}
          onUploadingChange={setUploadingLogo}
          error={errors.logo}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="team-name"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Team Name <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="team-name"
              type="text"
              value={values.name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="e.g. India"
              aria-invalid={Boolean(errors.name)}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none ${
                errors.name
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.name && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.name}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="team-short-name"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Short Name <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="team-short-name"
              type="text"
              maxLength={6}
              value={values.shortName}
              onChange={(e) => setField("shortName", e.target.value.toUpperCase())}
              placeholder="e.g. IND"
              aria-invalid={Boolean(errors.shortName)}
              className={`h-10 w-full rounded-lg border px-3 text-sm font-bold uppercase tracking-wider text-[#111827] placeholder:font-normal placeholder:tracking-normal placeholder:text-[#94A3B8] focus:outline-none ${
                errors.shortName
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.shortName && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.shortName}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="team-slug"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Slug <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="team-slug"
              type="text"
              value={values.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setField("slug", e.target.value.toLowerCase());
              }}
              placeholder="e.g. india"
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
              htmlFor="team-type"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Team Type
            </label>
            <select
              id="team-type"
              value={values.teamType}
              onChange={(e) => {
                const nextType = e.target.value as TeamType;
                setValues((prev) => ({
                  ...prev,
                  teamType: nextType,
                  ...(nextType === "international" ? { state: "", city: "" } : {}),
                }));
              }}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {TEAM_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="team-gender"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Gender
            </label>
            <select
              id="team-gender"
              value={values.gender}
              onChange={(e) => setField("gender", e.target.value as TeamGender)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {TEAM_GENDERS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="team-country"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Country <span className="text-[#DC2626]">*</span>
            </label>
            <select
              id="team-country"
              value={values.country}
              onChange={(e) => handleCountryChange(e.target.value)}
              aria-invalid={Boolean(errors.country)}
              className={`h-10 w-full rounded-lg border px-3 text-sm font-medium text-[#111827] focus:outline-none cursor-pointer ${
                errors.country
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
            {errors.country && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.country}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="team-country-code"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Country Code <span className="font-normal text-[#94A3B8]">(auto)</span>
            </label>
            <input
              id="team-country-code"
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

          {values.teamType !== "international" && (
            <>
              <div>
                <label
                  htmlFor="team-state"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
                >
                  State / Province <span className="font-normal text-[#94A3B8]">(optional)</span>
                </label>
                <input
                  id="team-state"
                  type="text"
                  value={values.state}
                  onChange={(e) => setField("state", e.target.value)}
                  placeholder="e.g. Tamil Nadu"
                  className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="team-city"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
                >
                  City <span className="font-normal text-[#94A3B8]">(optional)</span>
                </label>
                <input
                  id="team-city"
                  type="text"
                  value={values.city}
                  onChange={(e) => setField("city", e.target.value)}
                  placeholder="e.g. Chennai"
                  className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="team-status"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Status
            </label>
            <select
              id="team-status"
              value={values.status}
              onChange={(e) => setField("status", e.target.value as TeamStatus)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              {TEAM_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="team-founded-year"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Founded Year <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <input
              id="team-founded-year"
              type="number"
              min={1800}
              max={CURRENT_YEAR}
              step={1}
              value={values.foundedYear}
              onChange={(e) => setField("foundedYear", e.target.value)}
              placeholder="e.g. 1932"
              aria-invalid={Boolean(errors.foundedYear)}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] tabular-nums placeholder:text-[#94A3B8] focus:outline-none ${
                errors.foundedYear
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            {errors.foundedYear && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.foundedYear}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="team-home-ground"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Home Ground <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <input
              id="team-home-ground"
              type="text"
              value={values.homeGround}
              onChange={(e) => setField("homeGround", e.target.value)}
              placeholder="e.g. Wankhede Stadium, Mumbai"
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="team-primary-color"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Primary Color
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={primaryHex}
                onChange={(e) => setField("primaryColor", e.target.value.toUpperCase())}
                aria-label="Pick primary color"
                className="h-10 w-12 shrink-0 rounded-lg border border-[#CBD5E1] bg-white p-1 cursor-pointer"
              />
              <input
                id="team-primary-color"
                type="text"
                value={values.primaryColor}
                onChange={(e) => setField("primaryColor", e.target.value)}
                placeholder="#2563EB"
                aria-invalid={Boolean(errors.primaryColor)}
                className={`h-10 w-full rounded-lg border px-3 text-sm font-bold uppercase text-[#111827] tabular-nums focus:outline-none ${
                  errors.primaryColor
                    ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                    : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
                }`}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TEAM_COLOR_SWATCHES.map((color) => {
                const selected = values.primaryColor.toUpperCase() === color.toUpperCase();
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setField("primaryColor", color)}
                    aria-label={`Select primary color ${color}`}
                    style={{ backgroundColor: color }}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded border-2 transition-transform cursor-pointer ${
                      selected ? "border-[#111827] scale-105" : "border-transparent hover:scale-105"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
            {errors.primaryColor && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.primaryColor}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="team-secondary-color"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Secondary Color
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={secondaryHex}
                onChange={(e) => setField("secondaryColor", e.target.value.toUpperCase())}
                aria-label="Pick secondary color"
                className="h-10 w-12 shrink-0 rounded-lg border border-[#CBD5E1] bg-white p-1 cursor-pointer"
              />
              <input
                id="team-secondary-color"
                type="text"
                value={values.secondaryColor}
                onChange={(e) => setField("secondaryColor", e.target.value)}
                placeholder="#111827"
                aria-invalid={Boolean(errors.secondaryColor)}
                className={`h-10 w-full rounded-lg border px-3 text-sm font-bold uppercase text-[#111827] tabular-nums focus:outline-none ${
                  errors.secondaryColor
                    ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                    : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
                }`}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TEAM_COLOR_SWATCHES.map((color) => {
                const selected = values.secondaryColor.toUpperCase() === color.toUpperCase();
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setField("secondaryColor", color)}
                    aria-label={`Select secondary color ${color}`}
                    style={{ backgroundColor: color }}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded border-2 transition-transform cursor-pointer ${
                      selected ? "border-[#111827] scale-105" : "border-transparent hover:scale-105"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
            {errors.secondaryColor && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.secondaryColor}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="team-description"
              className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
            >
              Description <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <textarea
              id="team-description"
              rows={3}
              maxLength={500}
              value={values.description}
              onChange={(e) => setField("description", e.target.value)}
              placeholder="Short summary about this team..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
