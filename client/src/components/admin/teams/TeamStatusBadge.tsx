import type { TeamStatus } from "./types.ts";

interface TeamStatusBadgeProps {
  status: TeamStatus;
}

const STATUS_STYLES: Record<
  TeamStatus,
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
};

export default function TeamStatusBadge({ status }: TeamStatusBadgeProps) {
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
