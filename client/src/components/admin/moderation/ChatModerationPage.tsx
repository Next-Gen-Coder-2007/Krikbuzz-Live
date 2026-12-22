import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  EyeOff,
  Flag,
  MessageSquareWarning,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import Loader from "../../Loader.tsx";
import Modal from "../../Modal.tsx";

type MessageStatus = "visible" | "flagged" | "hidden";
type FilterTab = "all" | MessageStatus;

interface ModerationMessage {
  id: string;
  match: { id: string; title: string; format: string } | null;
  userId: string;
  userName: string;
  userRole: "fan" | "admin";
  message: string;
  status: MessageStatus;
  flaggedReason: string | null;
  moderatedAt: string | null;
  createdAt: string;
}

interface ModerationResponse {
  messages: ModerationMessage[];
  counts: {
    total: number;
    visible: number;
    flagged: number;
    hidden: number;
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const STATUS_BADGE: Record<MessageStatus, string> = {
  visible: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
  flagged: "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]",
  hidden: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
};

export default function ChatModerationPage() {
  const [data, setData] = useState<ModerationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ModerationMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { showError, showSuccess } = useMessage();

  const fetchMessages = useCallback(
    async (nextTab: FilterTab, nextSearch: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ status: nextTab, limit: "30" });
        if (nextSearch.trim()) params.set("search", nextSearch.trim());
        const res = await api.get<ModerationResponse>(
          `/moderation/messages?${params.toString()}`,
        );
        setData(res.data);
      } catch (err) {
        showError(getApiErrorMessage(err, "Failed to load chat moderation messages."));
      } finally {
        setLoading(false);
      }
    },
    [showError],
  );

  useEffect(() => {
    void fetchMessages(tab, search);
  }, [tab, search, fetchMessages]);

  const handleUpdateStatus = async (msg: ModerationMessage, status: MessageStatus) => {
    setBusyId(msg.id);
    try {
      await api.patch(`/moderation/messages/${msg.id}`, {
        status,
        flaggedReason: status === "flagged" ? "Flagged by moderator" : null,
      });
      showSuccess(
        status === "visible"
          ? "Message approved and visible."
          : status === "flagged"
            ? "Message flagged for review."
            : "Message hidden from fans.",
      );
      await fetchMessages(tab, search);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to update message status."));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/moderation/messages/${deleteTarget.id}`);
      setDeleteTarget(null);
      showSuccess("Chat message permanently deleted.");
      await fetchMessages(tab, search);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to delete message."));
    } finally {
      setDeleting(false);
    }
  };

  const counts = data?.counts ?? { total: 0, visible: 0, flagged: 0, hidden: 0 };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
            Safety & Community
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Chat Moderation
          </h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Review, approve, flag, hide, or remove fan chat messages across live matches.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchMessages(tab, search)}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} strokeWidth={2} />
          Refresh
        </button>
      </header>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Total Messages", value: counts.total, color: "text-[#111827]" },
          { label: "Visible", value: counts.visible, color: "text-[#059669]" },
          { label: "Flagged", value: counts.flagged, color: "text-[#D97706]" },
          { label: "Hidden", value: counts.hidden, color: "text-[#DC2626]" },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
              {card.label}
            </p>
            <p className={`mt-2 text-3xl font-extrabold tabular-nums ${card.color}`}>
              {card.value}
            </p>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-1">
            {(["all", "flagged", "visible", "hidden"] as FilterTab[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTab(item)}
                className={`h-8 rounded-md px-3 text-xs font-bold capitalize transition-colors cursor-pointer ${
                  tab === item
                    ? "bg-[#111827] text-white"
                    : "text-[#475569] hover:bg-[#F1F5F9]"
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user or message..."
              className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 text-xs font-medium text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        </div>

        {loading && !data ? (
          <div className="flex justify-center py-16">
            <Loader size="md" text="Loading messages..." />
          </div>
        ) : !data || data.messages.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <MessageSquareWarning className="mx-auto h-8 w-8 text-[#94A3B8]" strokeWidth={1.75} />
            <h3 className="mt-3 text-sm font-extrabold text-[#111827]">No messages found</h3>
            <p className="mt-1 text-xs text-[#64748B]">
              {tab === "all" && !search
                ? "Fan chat messages will appear here for moderation as they are posted."
                : "No messages match the current filter."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-bold uppercase tracking-[0.1em] text-[#64748B]">
                  <th className="px-5 py-3">User</th>
                  <th className="px-3 py-3">Message</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Posted</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.messages.map((msg) => {
                  const busy = busyId === msg.id;
                  return (
                    <tr key={msg.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3 align-top">
                        <p className="font-bold text-[#111827]">{msg.userName}</p>
                        <p className="text-[11px] capitalize text-[#64748B]">{msg.userRole}</p>
                      </td>
                      <td className="max-w-sm px-3 py-3 align-top">
                        <p className="text-[#1E293B]">{msg.message}</p>
                        {msg.match && (
                          <p className="mt-1 text-[11px] font-medium text-[#64748B]">
                            Match: {msg.match.title}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${STATUS_BADGE[msg.status]}`}
                        >
                          {msg.status}
                        </span>
                      </td>
                      <td className="px-3 py-3 align-top font-medium text-[#64748B] tabular-nums">
                        {new Date(msg.createdAt).toLocaleString()}
                      </td>
                      <td className="px-5 py-3 align-top">
                        <div className="flex items-center justify-end gap-1.5">
                          {msg.status !== "visible" && (
                            <button
                              type="button"
                              disabled={busy}
                              title="Approve"
                              onClick={() => void handleUpdateStatus(msg, "visible")}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5] disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {msg.status !== "flagged" && (
                            <button
                              type="button"
                              disabled={busy}
                              title="Flag"
                              onClick={() => void handleUpdateStatus(msg, "flagged")}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#FCD34D] bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7] disabled:opacity-50 cursor-pointer"
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {msg.status !== "hidden" && (
                            <button
                              type="button"
                              disabled={busy}
                              title="Hide"
                              onClick={() => void handleUpdateStatus(msg, "hidden")}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-[#334155] hover:bg-[#E2E8F0] disabled:opacity-50 cursor-pointer"
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            title="Delete"
                            onClick={() => setDeleteTarget(msg)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        role="alertdialog"
        size="sm"
        eyebrow="Confirm Delete"
        title="Delete chat message?"
        description="This action permanently removes the message from the database."
        closeOnBackdrop={!deleting}
        closeOnEscape={!deleting}
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="inline-flex h-9 items-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#334155] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDelete()}
              className="inline-flex h-9 items-center rounded-lg bg-[#DC2626] px-4 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
            >
              {deleting ? "Deleting..." : "Delete"}
            </button>
          </div>
        }
      >
        {deleteTarget && (
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#334155]">
            <p className="font-bold text-[#111827]">{deleteTarget.userName}</p>
            <p className="mt-1">{deleteTarget.message}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
