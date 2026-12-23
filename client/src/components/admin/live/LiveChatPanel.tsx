import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, ShieldCheck } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";
import type { ChatMessageItem } from "./useMatchWebSocket.ts";

interface LiveChatPanelProps {
  matchId: string;
  messages: ChatMessageItem[];
  loading: boolean;
  currentUserId: string;
  onMessageAccepted: (msg: ChatMessageItem) => void;
}

export default function LiveChatPanel({
  matchId,
  messages,
  loading,
  currentUserId,
  onMessageAccepted,
}: LiveChatPanelProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [rejectionNotice, setRejectionNotice] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const { showError } = useMessage();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setRejectionNotice(null);
    try {
      const { data } = await api.post<{ message: ChatMessageItem }>(
        `/matches/${matchId}/chat`,
        { message: trimmed },
      );
      setDraft("");
      onMessageAccepted(data.message);
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to send message.");
      setRejectionNotice(msg);
      showError(msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Live fan chat"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]">
            <MessageCircle className="h-4 w-4" strokeWidth={2.25} />
          </span>
          <div>
            <h3 className="text-sm font-extrabold tracking-tight text-[#111827]">
              Live Fan Chat
            </h3>
            <p className="text-[11px] font-medium text-[#64748B]">
              AI-moderated · Max 5 messages per 10s
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[10px] font-bold text-[#047857]">
          <ShieldCheck className="h-3 w-3" strokeWidth={2.25} />
          Moderated
        </span>
      </div>

      <div className="flex flex-1 flex-col overflow-y-auto px-5 py-4 space-y-2.5">
        {loading ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-xs font-medium text-[#64748B]">Loading chat...</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <MessageCircle className="h-8 w-8 text-[#CBD5E1]" strokeWidth={1.75} />
            <p className="mt-2 text-sm font-bold text-[#334155]">No messages yet</p>
            <p className="mt-0.5 text-xs text-[#64748B]">Say hello to fellow fans below!</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = msg.userId === currentUserId;
            return (
              <div
                key={msg.id}
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  isMe
                    ? "border-[#BFDBFE] bg-[#EFF6FF]"
                    : "border-[#E2E8F0] bg-[#F8FAFC]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#111827]">
                    {msg.userName}
                    {msg.userRole === "admin" && (
                      <span className="ml-1.5 rounded bg-[#111827] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white">
                        Admin
                      </span>
                    )}
                    {isMe && <span className="ml-1 text-[#2563EB]">(You)</span>}
                  </span>
                  <span className="text-[10px] font-medium text-[#64748B] tabular-nums">
                    {new Date(msg.createdAt).toLocaleTimeString(undefined, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[#1E293B]">{msg.message}</p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="shrink-0 border-t border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2"
      >
        {rejectionNotice && (
          <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#B91C1C]">
            {rejectionNotice}
          </p>
        )}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            maxLength={400}
            onChange={(e) => {
              setDraft(e.target.value);
              if (rejectionNotice) setRejectionNotice(null);
            }}
            placeholder="Share your reaction to the match..."
            className="h-10 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-sm font-medium text-[#111827] placeholder:text-[#94A3B8] focus:border-[#3B82F6] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#111827] px-4 text-xs font-bold text-white hover:bg-[#1F2937] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" strokeWidth={2.25} />
            {sending ? "Checking..." : "Send"}
          </button>
        </div>
      </form>
    </section>
  );
}
