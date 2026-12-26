import { useEffect, useState } from "react";
import { resolveMediaUrl } from "../../../utils/mediaUrl.ts";

interface PlayerAvatarProps {
  name: string;
  imageUrl?: string | undefined;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps["size"]>, string> = {
  sm: "h-9 w-9 text-xs rounded-md",
  md: "h-10 w-10 text-xs rounded-lg",
  lg: "h-14 w-14 text-base rounded-lg",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PL";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export default function PlayerAvatar({
  name,
  imageUrl,
  size = "md",
}: PlayerAvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  const trimmed = resolveMediaUrl(imageUrl);

  if (trimmed && !imgError) {
    return (
      <div
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-[#E2E8F0] bg-[#F8FAFC] ${SIZE_CLASSES[size]}`}
      >
        <img
          src={trimmed}
          alt={`${name} profile`}
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <span
      aria-label={`${name} avatar`}
      className={`inline-flex shrink-0 select-none items-center justify-center border border-[#BFDBFE] bg-[#EFF6FF] font-extrabold tracking-tight text-[#1D4ED8] ${SIZE_CLASSES[size]}`}
    >
      {getInitials(name)}
    </span>
  );
}
