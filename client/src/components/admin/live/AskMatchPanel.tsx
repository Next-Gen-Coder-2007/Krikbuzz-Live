import { useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, Send, Sparkles } from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";

interface AskResult {
  question: string;
  intent: string;
  answer: string;
  facts: Record<string, unknown> | null;
  generatedBy: "gemini" | "fallback";
}

interface AskMatchPanelProps {
  matchId: string;
}

const SUGGESTED_QUESTIONS = [
  "Who is the top scorer?",
  "Who took the most wickets?",
  "What is the current run rate?",
  "How many runs are needed to win?",
  "How many wickets have fallen?",
  "What happened in the last over?",
];

export default function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<AskResult | null>(null);
  const [showFacts, setShowFacts] = useState(false);
  const { showError } = useMessage();

  const submitQuestion = async (rawQ: string) => {
    const trimmed = rawQ.trim();
    if (!trimmed || asking) return;
    setAsking(true);
    setQuestion(trimmed);
    setShowFacts(false);
    try {
      const { data } = await api.post<AskResult>(`/matches/${matchId}/ask`, {
        question: trimmed,
      });
      setResult(data);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to answer match question."));
    } finally {
      setAsking(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <section
      aria-label="Ask the Match AI"
      className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]">
            <Sparkles className="h-4 w-4" strokeWidth={2.25} />
          </span>
          <div>
            <h3 className="text-sm font-extrabold tracking-tight text-[#111827]">
              Ask the Match
            </h3>
            <p className="text-[11px] font-medium text-[#64748B]">
              Answers grounded strictly in verified MongoDB scorecard & ball records
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={asking}
              onClick={() => void submitQuestion(q)}
              className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#334155] hover:border-[#6D28D9]/40 hover:bg-[#F5F3FF] hover:text-[#6D28D9] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={question}
            maxLength={240}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question about this match..."
            className="h-10 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-sm font-medium text-[#111827] placeholder:text-[#94A3B8] focus:border-[#6D28D9] focus:outline-none"
          />
          <button
            type="submit"
            disabled={asking || question.trim().length < 2}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#111827] px-4 text-xs font-bold text-white hover:bg-[#1F2937] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" strokeWidth={2.25} />
            {asking ? "Checking..." : "Ask"}
          </button>
        </form>

        {result && (
          <div className="rounded-xl border border-[#DDD6FE] bg-[#F5F3FF]/60 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-[#6D28D9]">
                Q: {result.question}
              </p>
              <span className="rounded border border-[#DDD6FE] bg-white px-2 py-0.5 text-[10px] font-bold text-[#6D28D9]">
                {result.generatedBy === "gemini" ? "Gemini AI (Grounded)" : "Verified Match Data"}
              </span>
            </div>
            <p className="text-sm font-semibold leading-relaxed text-[#111827]">
              {result.answer}
            </p>
            {result.facts && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowFacts((s) => !s)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#475569] hover:text-[#111827] cursor-pointer"
                >
                  {showFacts ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  {showFacts ? "Hide verified facts" : "Show verified facts"}
                </button>
                {showFacts && (
                  <pre className="mt-2 max-h-48 overflow-auto rounded-lg border border-[#E2E8F0] bg-white p-3 font-mono text-[11px] text-[#334155]">
                    {JSON.stringify(result.facts, null, 2)}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
