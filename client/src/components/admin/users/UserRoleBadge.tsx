import { ShieldCheck, User } from "lucide-react";
import type { UserRole } from "./types.ts";

interface UserRoleBadgeProps {
  role: UserRole;
}

export default function UserRoleBadge({ role }: UserRoleBadgeProps) {
  if (role === "admin") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-bold text-[#1D4ED8] whitespace-nowrap">
        <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.25} />
        Admin
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CBD5E1] bg-[#F1F5F9] px-2.5 py-0.5 text-xs font-bold text-[#475569] whitespace-nowrap">
      <User className="h-3.5 w-3.5" strokeWidth={2.25} />
      Fan
    </span>
  );
}
