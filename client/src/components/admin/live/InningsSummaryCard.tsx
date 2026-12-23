import { useEffect, useState } from "react";
import { Sparkles, CheckCircle2, RefreshCw } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";

interface InningsSummaryData {
  matchId: string;
  inningsNumber: number;
  battingTeam: string;
  status: string;
  summary: string;
  highlights: [string, string, string];
  generatedBy: "gemini" | "fallback";
}

interface InningsSummaryCardProps {
  matchId: string;
  inningsNumber: number;
}

export default function InningsSummaryCard({
  matchId,
  inningsNumber,
}: InningsSummaryCardProps) {
  const [data, setData] = useState<InningsSummaryData | null>(null);
  const [loading, setLoading] = useState(false);
  const { showError } = useMessage();

  useEffect(() => {
    setData(null);
  }, [matchId, inningsNumber]);

  const loadSummary = async () => {
    setLoading(true);
    try {
      const res = await api.get<InningsSummaryData>(
        `/matches/${matchId}/innings/${inningsNumber}/summary`,
      );
      setData(res.data);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to generate innings summary."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="AI Innings Summary"
      className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]">
            <Sparkles className="h-4 w-4" strokeWidth={2.25} />
          </span>
          <div>
            <h3 className="text-sm font-extrabold tracking-tight text-[#111827]">
              AI Innings Summary · Innings {inningsNumber}
            </h3>
            <p className="text-[11px] font-medium text-[#64748B]">
              Grounded summary with 3 key highlights from verified match data
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadSummary()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#111827] px-3.5 text-xs font-bold text-white hover:bg-[#1F2937] disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Generating..." : data ? "Refresh Summary" : "Generate AI Summary"}
        </button>
      </div>

      {data && (
        <div className="p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-semibold leading-relaxed text-[#111827]">
              {data.summary}
            </p>
            <span className="shrink-0 rounded border border-[#DDD6FE] bg-[#F5F3FF] px-2 py-0.5 text-[10px] font-bold text-[#6D28D9]">
              {data.generatedBy === "gemini" ? "Gemini AI" : "Verified Data"}
            </span>
          </div>

          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {data.highlights.map((highlight, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs font-medium text-[#1E293B]"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]" strokeWidth={2.5} />
                <span>{highlight}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
