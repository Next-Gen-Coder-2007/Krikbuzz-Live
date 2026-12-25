import { useEffect, useMemo, useRef, useState } from "react";
import { MessageSquareText, Sparkles, ChevronDown } from "lucide-react";
import type { CommentaryItem } from "./types.ts";

interface CommentaryPanelProps {
  items: CommentaryItem[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

function getTypeStyle(type: CommentaryItem["type"]) {
  switch (type) {
    case "WICKET_ANNOUNCEMENT":
      return {
        row: "border-[#FECACA] bg-[#FEF2F2]",
        badge: "bg-[#DC2626] text-white",
        label: "WICKET",
      };
    case "BOUNDARY_ANNOUNCEMENT":
      return {
        row: "border-[#BFDBFE] bg-[#EFF6FF]",
        badge: "bg-[#2563EB] text-white",
        label: "BOUNDARY",
      };
    case "OVER_SUMMARY":
      return {
        row: "border-[#CBD5E1] bg-[#F8FAFC]",
        badge: "bg-[#111827] text-white",
        label: "OVER",
      };
    case "INNINGS_SUMMARY":
    case "MATCH_RESULT":
      return {
        row: "border-[#A7F3D0] bg-[#ECFDF5]",
        badge: "bg-[#059669] text-white",
        label: type === "MATCH_RESULT" ? "RESULT" : "INNINGS",
      };
    default:
      return {
        row: "border-[#E2E8F0] bg-white",
        badge: "bg-[#E2E8F0] text-[#334155]",
        label: "BALL",
      };
  }
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function CommentaryPanel({
  items,
  loading,
  hasMore,
  loadingMore,
  onLoadMore,
}: CommentaryPanelProps) {
  const [autoScroll, setAutoScroll] = useState(false);
  const topRef = useRef<HTMLDivElement | null>(null);
  const prevTopIdRef = useRef<string | null>(null);

  useEffect(() => {
    const newestId = items[0]?.id ?? null;
    if (autoScroll && newestId && prevTopIdRef.current && newestId !== prevTopIdRef.current) {
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    prevTopIdRef.current = newestId;
  }, [items, autoScroll]);

  const groupedByOver = useMemo(() => {
    const groups: { over: number; innings: number; entries: CommentaryItem[] }[] = [];
    for (const item of items) {
      const last = groups[groups.length - 1];
      if (last && last.over === item.over && last.innings === item.innings) {
        last.entries.push(item);
      } else {
        groups.push({ over: item.over, innings: item.innings, entries: [item] });
      }
    }
    return groups;
  }, [items]);

  return (
    <section
      aria-label="Live AI commentary"
      className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]">
            <Sparkles className="h-4 w-4" strokeWidth={2.25} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold tracking-tight text-[#111827]">
              Live Commentary
            </h3>
            <p className="text-[11px] font-medium text-[#64748B]">
              AI-assisted ball-by-ball updates (never delays official scores)
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-bold text-[#475569] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={(e) => setAutoScroll(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB]"
          />
          Auto-follow latest
        </label>
      </div>

      <div className="max-h-[460px] overflow-y-auto p-4 space-y-4">
        <div ref={topRef} />

        {loading ? (
          <p className="py-10 text-center text-sm font-medium text-[#64748B]">
            Loading commentary...
          </p>
        ) : items.length === 0 ? (
          <div className="py-10 text-center">
            <MessageSquareText className="mx-auto h-7 w-7 text-[#94A3B8]" strokeWidth={1.75} />
            <p className="mt-2 text-sm font-bold text-[#334155]">No commentary yet</p>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Ball-by-ball commentary will appear here as deliveries are recorded.
            </p>
          </div>
        ) : (
          groupedByOver.map((group) => (
            <div key={`${group.innings}-${group.over}`} className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#64748B] tabular-nums">
                  Innings {group.innings} · Over {group.over + 1}
                </span>
                <span className="h-px flex-1 bg-[#E2E8F0]" />
              </div>

              {group.entries.map((entry, idx) => {
                const style = getTypeStyle(entry.type);
                const isLatest = items[0]?.id === entry.id;
                return (
                  <article
                    key={entry.id}
                    className={`rounded-lg border px-3.5 py-3 transition-colors ${style.row} ${
                      isLatest ? "ring-1 ring-[#2563EB]/30" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#111827] tabular-nums">
                          {entry.over}.{entry.ball}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide ${style.badge}`}
                        >
                          {style.label}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                            entry.generatedBy === "gemini"
                              ? "border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]"
                              : "border-[#CBD5E1] bg-white text-[#475569]"
                          }`}
                        >
                          {entry.generatedBy === "gemini" ? "Gemini AI" : "Template"}
                        </span>
                        {isLatest && idx === 0 && (
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#2563EB]">
                            Latest
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-medium text-[#64748B] tabular-nums">
                        {formatTime(entry.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#1E293B]">
                      {entry.commentary}
                    </p>
                  </article>
                );
              })}
            </div>
          ))
        )}

        {hasMore && !loading && (
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={onLoadMore}
              disabled={loadingMore}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-60 cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={2.25} />
              {loadingMore ? "Loading..." : "Load older commentary"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
