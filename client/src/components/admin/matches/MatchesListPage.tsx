import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import Modal from "../../Modal.tsx";
import TeamLogo from "../teams/TeamLogo.tsx";
import MatchFormModal from "./MatchFormModal.tsx";
import MatchStatusBadge, { MatchFormatBadge } from "./MatchStatusBadge.tsx";
import {
  MATCH_FORMATS,
  MATCH_STATUSES,
  type Match,
  type MatchFormat,
  type MatchPagination,
  type MatchStatus,
  type MatchWritePayload,
} from "./types.ts";

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MatchesListPage() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [pagination, setPagination] = useState<MatchPagination>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<MatchStatus | "">("");
  const [formatFilter, setFormatFilter] = useState<MatchFormat | "">("");
  const [page, setPage] = useState(1);

  const [formState, setFormState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    match: Match | null;
  }>({ open: false, mode: "create", match: null });
  const [submitting, setSubmitting] = useState(false);

  const [deletingMatch, setDeletingMatch] = useState<Match | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { showError, showSuccess } = useMessage();

  const openCreateModal = () => {
    setFormState({ open: true, mode: "create", match: null });
  };

  const openEditModal = (match: Match) => {
    setFormState({ open: true, mode: "edit", match });
  };

  const closeFormModal = () => {
    if (submitting) return;
    setFormState((prev) => ({ ...prev, open: false }));
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchMatches = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const params: Record<string, string | number> = { page, limit: 10 };
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;
      if (formatFilter) params.format = formatFilter;

      const { data } = await api.get<{
        matches: Match[];
        pagination: MatchPagination;
      }>("/matches", { params });
      setMatches(data.matches);
      setPagination(data.pagination);
    } catch (err) {
      setFetchError(getApiErrorMessage(err, "Failed to load matches."));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, formatFilter]);

  useEffect(() => {
    void fetchMatches();
  }, [fetchMatches]);

  const handleSaveMatch = async (payload: MatchWritePayload, editingId?: string) => {
    setSubmitting(true);
    try {
      if (editingId) {
        const { data } = await api.patch<{ match: Match }>(`/matches/${editingId}`, payload);
        showSuccess(`Match "${data.match.title}" updated.`);
      } else {
        const { data } = await api.post<{ match: Match }>("/matches", payload);
        showSuccess(`Match "${data.match.title}" created.`);
      }
      setFormState((prev) => ({ ...prev, open: false }));
      void fetchMatches();
    } catch (err) {
      showError(
        getApiErrorMessage(
          err,
          editingId ? "Failed to update match." : "Failed to create match.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingMatch) return;
    setDeleting(true);
    try {
      await api.delete(`/matches/${deletingMatch.id}`);
      showSuccess(`Match "${deletingMatch.title}" deleted.`);
      setDeletingMatch(null);
      if (matches.length === 1 && page > 1) {
        setPage((p) => p - 1);
      } else {
        void fetchMatches();
      }
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to delete match."));
    } finally {
      setDeleting(false);
    }
  };

  const hasFilters = Boolean(search || statusFilter || formatFilter);

  const resetFilters = () => {
    setSearchInput("");
    setSearch("");
    setStatusFilter("");
    setFormatFilter("");
    setPage(1);
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Fixtures &amp; Lineups
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Matches Management
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#64748B]">
            Schedule matches, assign opposing teams, and manage Playing XI lineups.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          Create Match
        </button>
      </header>

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="border-b border-[#E2E8F0] p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-sm">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                strokeWidth={2}
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search title or venue..."
                aria-label="Search matches"
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-9 text-sm text-[#111827] placeholder:text-[#94A3B8] transition-colors focus:border-[#3B82F6] focus:bg-white focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#111827] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as MatchStatus | "");
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
              >
                <option value="">All Statuses</option>
                {MATCH_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>

              <select
                value={formatFilter}
                onChange={(e) => {
                  setFormatFilter(e.target.value as MatchFormat | "");
                  setPage(1);
                }}
                aria-label="Filter by format"
                className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none cursor-pointer"
              >
                <option value="">All Formats</option>
                {MATCH_FORMATS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>

              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm font-semibold text-[#475569] hover:bg-[#F1F5F9] hover:text-[#111827] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between text-xs font-medium text-[#64748B]">
            <p className="tabular-nums">
              Total: <span className="font-bold text-[#111827]">{pagination.total}</span>{" "}
              {pagination.total === 1 ? "match" : "matches"}
            </p>
            {hasFilters && (
              <span className="rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                Filtered
              </span>
            )}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader size="md" text="Loading matches..." />
          </div>
        ) : fetchError ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
              <AlertCircle className="h-5 w-5" strokeWidth={2} />
            </span>
            <h3 className="mt-4 text-base font-extrabold text-[#111827]">
              Could not load matches
            </h3>
            <p className="mt-1 max-w-sm text-sm text-[#7F1D1D]">{fetchError}</p>
            <button
              type="button"
              onClick={() => void fetchMatches()}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#111827] px-4 text-sm font-semibold text-white hover:bg-[#1F2937] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={2} />
              Retry
            </button>
          </div>
        ) : matches.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <h3 className="text-base font-extrabold text-[#111827]">
              {hasFilters ? "No matching matches found" : "No matches scheduled yet"}
            </h3>
            <p className="mt-1 max-w-sm text-sm text-[#64748B]">
              {hasFilters
                ? "Try clearing the search or filter options."
                : "Create your first match and select the Playing XI for both teams."}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" strokeWidth={2} />
                  Clear filters
                </button>
              )}
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
                Create Match
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    <th scope="col" className="px-5 py-3.5">
                      Match
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Format
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Venue &amp; Time
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-center">
                      Playing XI
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {matches.map((match) => {
                    const [teamA, teamB] = match.teams;
                    const xiA =
                      match.playingXI.find((e) => e.team === teamA?.id)?.players.length ?? 0;
                    const xiB =
                      match.playingXI.find((e) => e.team === teamB?.id)?.players.length ?? 0;

                    return (
                      <tr key={match.id} className="transition-colors hover:bg-[#F8FAFC]">
                        <td className="px-5 py-3.5">
                          <Link
                            to={`/admin/matches/${match.id}`}
                            className="block font-bold text-[#111827] hover:text-[#2563EB]"
                          >
                            {match.title}
                          </Link>
                          {teamA && teamB && (
                            <div className="mt-1.5 flex items-center gap-2 text-xs font-bold text-[#475569]">
                              <TeamLogo
                                name={teamA.name}
                                shortName={teamA.shortName}
                                accentColor={teamA.primaryColor || "#2563EB"}
                                logoUrl={teamA.logo}
                                size="sm"
                              />
                              <span>{teamA.shortName}</span>
                              <span className="text-[10px] font-extrabold text-[#94A3B8]">VS</span>
                              <TeamLogo
                                name={teamB.name}
                                shortName={teamB.shortName}
                                accentColor={teamB.primaryColor || "#111827"}
                                logoUrl={teamB.logo}
                                size="sm"
                              />
                              <span>{teamB.shortName}</span>
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <MatchFormatBadge format={match.format} />
                        </td>

                        <td className="px-4 py-3.5">
                          <p className="font-medium text-[#334155]">{match.venue}</p>
                          <p className="text-xs text-[#64748B] tabular-nums">
                            {formatDateTime(match.startTime)}
                          </p>
                        </td>

                        <td className="px-4 py-3.5 text-center">
                          <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-extrabold text-[#111827] tabular-nums">
                            {xiA} / {xiB}
                          </span>
                        </td>

                        <td className="px-4 py-3.5">
                          <MatchStatusBadge status={match.status} />
                        </td>

                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <Link
                              to={`/admin/matches/${match.id}`}
                              aria-label={`View ${match.title}`}
                              title="View match"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                            >
                              <Eye className="h-4 w-4" strokeWidth={2} />
                            </Link>
                            <button
                              type="button"
                              onClick={() => openEditModal(match)}
                              aria-label={`Edit ${match.title}`}
                              title="Edit match"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" strokeWidth={2} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingMatch(match)}
                              aria-label={`Delete ${match.title}`}
                              title="Delete match"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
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

            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
                <p className="text-xs font-medium text-[#64748B] tabular-nums">
                  Page <span className="font-bold text-[#111827]">{pagination.page}</span> of{" "}
                  <span className="font-bold text-[#111827]">{pagination.totalPages}</span>
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2} />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <MatchFormModal
        open={formState.open}
        mode={formState.mode}
        initialMatch={formState.match}
        submitting={submitting}
        onClose={closeFormModal}
        onSubmit={(payload, editingId) => void handleSaveMatch(payload, editingId)}
      />

      <Modal
        open={Boolean(deletingMatch)}
        onClose={() => {
          if (!deleting) setDeletingMatch(null);
        }}
        size="sm"
        role="alertdialog"
        closeOnBackdrop={!deleting}
        closeOnEscape={!deleting}
        icon={
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
            <AlertTriangle className="h-5 w-5" strokeWidth={2} />
          </span>
        }
        title={deletingMatch ? `Delete match?` : "Delete match?"}
        description={
          deletingMatch && (
            <>
              This will permanently remove{" "}
              <strong className="text-[#111827]">{deletingMatch.title}</strong> from the database.
              This action cannot be undone.
            </>
          )
        }
        footer={
          deletingMatch && (
            <>
              <button
                type="button"
                onClick={() => setDeletingMatch(null)}
                disabled={deleting}
                className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] hover:bg-[#F1F5F9] disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" strokeWidth={2} />
                {deleting ? "Deleting..." : "Delete Match"}
              </button>
            </>
          )
        }
      />
    </div>
  );
}
