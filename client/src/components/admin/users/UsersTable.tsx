import { useMemo, useState } from "react";
import { Eye, Pencil, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import UserRoleBadge from "./UserRoleBadge.tsx";
import { USER_ROLES, type ManagedUser, type UserRole } from "./types.ts";

interface UsersTableProps {
  users: ManagedUser[];
  currentUserId: string;
  onAddUser: () => void;
  onViewUser: (user: ManagedUser) => void;
  onEditUser: (user: ManagedUser) => void;
  onDeleteUser: (user: ManagedUser) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export default function UsersTable({
  users,
  currentUserId,
  onAddUser,
  onViewUser,
  onEditUser,
  onDeleteUser,
}: UsersTableProps) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "all">("all");

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((user) => {
      if (roleFilter !== "all" && user.role !== roleFilter) return false;
      if (!query) return true;
      return (
        user.name.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query)
      );
    });
  }, [users, search, roleFilter]);

  const hasFilters = search.trim() !== "" || roleFilter !== "all";

  const resetFilters = () => {
    setSearch("");
    setRoleFilter("all");
  };

  return (
    <section
      aria-label="Users directory"
      className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
    >
      <div className="border-b border-[#E2E8F0] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              strokeWidth={2}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email..."
              aria-label="Search users"
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-9 text-sm text-[#111827] placeholder:text-[#94A3B8] transition-colors focus:border-[#3B82F6] focus:bg-white focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as UserRole | "all")}
              aria-label="Filter by role"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] transition-colors focus:border-[#3B82F6] focus:outline-none cursor-pointer"
            >
              <option value="all">All Roles</option>
              {USER_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs font-medium text-[#64748B]">
          <p className="tabular-nums">
            Showing <span className="font-bold text-[#111827]">{filteredUsers.length}</span> of{" "}
            <span className="font-bold text-[#111827]">{users.length}</span> users
          </p>
          {hasFilters && (
            <span className="rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
              Filtered
            </span>
          )}
        </div>
      </div>

      {filteredUsers.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                <th scope="col" className="px-5 py-3.5">
                  User
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Email
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Role
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Joined
                </th>
                <th scope="col" className="px-5 py-3.5 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-sm">
              {filteredUsers.map((user) => {
                const isSelf = user.id === currentUserId;
                return (
                  <tr key={user.id} className="transition-colors hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-xs font-extrabold ${
                            user.role === "admin"
                              ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                              : "border-[#E2E8F0] bg-[#F1F5F9] text-[#334155]"
                          }`}
                        >
                          {getInitials(user.name)}
                        </span>
                        <div className="min-w-0 flex items-center gap-2">
                          <p className="truncate font-bold text-[#111827]">{user.name}</p>
                          {isSelf && (
                            <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#047857]">
                              You
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 font-medium text-[#334155]">{user.email}</td>

                    <td className="px-4 py-3.5">
                      <UserRoleBadge role={user.role} />
                    </td>

                    <td className="px-4 py-3.5 font-medium text-[#64748B] tabular-nums">
                      {user.createdAt.slice(0, 10)}
                    </td>

                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onViewUser(user)}
                          aria-label={`View ${user.name}`}
                          title="View details"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] cursor-pointer"
                        >
                          <Eye className="h-4 w-4" strokeWidth={2} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditUser(user)}
                          aria-label={`Edit ${user.name}`}
                          title="Edit user"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" strokeWidth={2} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteUser(user)}
                          disabled={isSelf}
                          aria-label={isSelf ? "Cannot delete your own account" : `Delete ${user.name}`}
                          title={isSelf ? "You cannot delete your own account" : "Delete user"}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:opacity-40 disabled:hover:border-[#E2E8F0] disabled:hover:bg-white disabled:hover:text-[#475569] disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={2} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
            <Search className="h-5 w-5" strokeWidth={2} />
          </div>
          <h3 className="mt-4 text-base font-extrabold text-[#111827]">
            {users.length === 0 ? "No users yet" : "No matching users found"}
          </h3>
          <p className="mt-1 max-w-sm text-sm text-[#64748B]">
            {hasFilters
              ? "Try adjusting your search query or clearing the role filter."
              : "Create a new user account to get started."}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F8FAFC] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={2} />
                Clear filters
              </button>
            )}
            <button
              type="button"
              onClick={onAddUser}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2.25} />
              Add User
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
