import type { PlayerStatus } from "./types.ts";

interface PlayerStatusBadgeProps {
  status: PlayerStatus;
}

const STATUS_STYLES: Record<
  PlayerStatus,
  { label: string; wrapper: string; dot: string }
> = {
  active: {
    label: "Active",
    wrapper: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
    dot: "bg-[#10B981]",
  },
  inactive: {
    label: "Inactive",
    wrapper: "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]",
    dot: "bg-[#64748B]",
  },
  retired: {
    label: "Retired",
    wrapper: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]",
    dot: "bg-[#3B82F6]",
  },
  suspended: {
    label: "Suspended",
    wrapper: "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]",
    dot: "bg-[#F59E0B]",
  },
};

export default function PlayerStatusBadge({ status }: PlayerStatusBadgeProps) {
  const style = STATUS_STYLES[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${style.wrapper}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}
