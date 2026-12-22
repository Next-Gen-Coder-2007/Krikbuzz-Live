import type { MatchFormat, MatchStatus } from "./types.ts";

interface MatchStatusBadgeProps {
  status: MatchStatus;
}

const STATUS_STYLES: Record<
  MatchStatus,
  { label: string; wrapper: string; dot: string }
> = {
  upcoming: {
    label: "Upcoming",
    wrapper: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]",
    dot: "bg-[#3B82F6]",
  },
  live: {
    label: "Live",
    wrapper: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
    dot: "bg-[#10B981] animate-pulse",
  },
  completed: {
    label: "Completed",
    wrapper: "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]",
    dot: "bg-[#64748B]",
  },
};

export default function MatchStatusBadge({ status }: MatchStatusBadgeProps) {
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

export function MatchFormatBadge({ format }: { format: MatchFormat }) {
  return (
    <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-extrabold tracking-wider text-[#111827] tabular-nums">
      {format}
    </span>
  );
}
