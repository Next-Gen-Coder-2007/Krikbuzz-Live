import { useEffect, useState } from "react";
import { resolveMediaUrl } from "../../../utils/mediaUrl.ts";

interface TeamLogoProps {
  name: string;
  shortName: string;
  accentColor: string;
  logoUrl?: string | undefined;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES: Record<NonNullable<TeamLogoProps["size"]>, string> = {
  sm: "h-9 w-9 text-[11px] rounded-md",
  md: "h-10 w-10 text-xs rounded-lg",
  lg: "h-14 w-14 text-base rounded-lg",
};

export default function TeamLogo({
  name,
  shortName,
  accentColor,
  logoUrl,
  size = "md",
}: TeamLogoProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [logoUrl]);

  const trimmedUrl = resolveMediaUrl(logoUrl);
  const label = (shortName.trim() || name.trim().slice(0, 3)).toUpperCase().slice(0, 4);

  if (trimmedUrl && !imgError) {
    return (
      <div
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-[#E2E8F0] bg-[#F8FAFC] ${SIZE_CLASSES[size]}`}
      >
        <img
          src={trimmedUrl}
          alt={`${name} logo`}
          onError={() => setImgError(true)}
          className="h-full w-full object-contain p-1"
        />
      </div>
    );
  }

  return (
    <span
      aria-label={`${name} badge`}
      style={{ backgroundColor: accentColor }}
      className={`inline-flex shrink-0 select-none items-center justify-center font-extrabold tracking-tight text-white tabular-nums ${SIZE_CLASSES[size]}`}
    >
      {label}
    </span>
  );
}
