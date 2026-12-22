import { Calendar, Hash, Mail, Pencil, ShieldCheck } from "lucide-react";
import Modal from "../../Modal.tsx";
import UserRoleBadge from "./UserRoleBadge.tsx";
import type { ManagedUser } from "./types.ts";

interface UserViewModalProps {
  user: ManagedUser | null;
  onClose: () => void;
  onEdit: (user: ManagedUser) => void;
}

export default function UserViewModal({ user, onClose, onEdit }: UserViewModalProps) {
  return (
    <Modal
      open={Boolean(user)}
      onClose={onClose}
      size="md"
      bodyClassName="p-0"
      title={user ? user.name : "User Details"}
      description={
        user && (
          <span className="inline-flex items-center gap-2 pt-0.5">
            <UserRoleBadge role={user.role} />
          </span>
        )
      }
      footer={
        user && (
          <>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(user);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Pencil className="h-4 w-4" strokeWidth={2} />
              Edit User
            </button>
          </>
        )
      }
    >
      {user && (
        <div className="divide-y divide-[#E2E8F0]">
          <div className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
            <Mail className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Email
              </p>
              <p className="truncate text-sm font-bold text-[#111827]">{user.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Access Level
              </p>
              <p className="text-sm font-bold text-[#111827]">
                {user.role === "admin" ? "Administrator (full console)" : "Fan (standard access)"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
            <Hash className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                User ID
              </p>
              <p className="truncate text-xs font-bold text-[#334155] tabular-nums">{user.id}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] sm:grid-cols-2 sm:divide-y-0">
            <div className="flex items-center gap-3 px-5 py-3.5 sm:border-r sm:px-6">
              <Calendar className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                  Joined
                </p>
                <p className="text-sm font-bold text-[#111827] tabular-nums">
                  {user.createdAt.slice(0, 10)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
              <Calendar className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                  Last Updated
                </p>
                <p className="text-sm font-bold text-[#111827] tabular-nums">
                  {user.updatedAt.slice(0, 10)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
