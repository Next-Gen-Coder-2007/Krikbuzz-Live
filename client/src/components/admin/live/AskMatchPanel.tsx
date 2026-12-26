import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { api, getApiErrorMessage } from "../../../api/client.ts";
import { useMessage } from "../../../context/MessageContext.tsx";

interface AskResult {
  question: string;
  intent: string;
  answer: string;
  facts: Record<string, unknown> | null;
  generatedBy: "gemini" | "fallback";
}

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  generatedBy?: "gemini" | "fallback";
  facts?: Record<string, unknown> | null;
  time: string;
}

interface AskMatchPanelProps {
  matchId: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const SUGGESTED_QUESTIONS = [
  "Who is the top scorer?",
  "Who took the most wickets?",
  "What is the current run rate?",
  "How many runs are needed to win?",
  "How many wickets have fallen?",
  "What happened in the last over?",
];

function formatFactLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function formatFactValue(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "number") return Number.isInteger(val) ? String(val) : val.toFixed(2);
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (typeof val === "string") return val;
  if (Array.isArray(val)) return `${val.length} items`;
  return "See details";
}

function getFactTheme(key: string, value: unknown): {
  bar: string;
  text: string;
  bg: string;
  border: string;
} {
  const k = key.toLowerCase();
  if (k.includes("wicket")) {
    return { bar: "bg-[#DC2626]", text: "text-[#B91C1C]", bg: "bg-[#FEF2F2]", border: "border-[#FECACA]" };
  }
  if (k.includes("need") || k.includes("remain")) {
    return { bar: "bg-[#F59E0B]", text: "text-[#B45309]", bg: "bg-[#FFFBEB]", border: "border-[#FDE68A]" };
  }
  if (k.includes("required") && typeof value === "number" && value >= 10) {
    return { bar: "bg-[#DC2626]", text: "text-[#B91C1C]", bg: "bg-[#FEF2F2]", border: "border-[#FECACA]" };
  }
  if (k.includes("target") || k.includes("rate") || k.includes("runrate")) {
    return { bar: "bg-[#2563EB]", text: "text-[#1D4ED8]", bg: "bg-[#EFF6FF]", border: "border-[#BFDBFE]" };
  }
  if (k.includes("score") || k.includes("run")) {
    return { bar: "bg-[#059669]", text: "text-[#047857]", bg: "bg-[#ECFDF5]", border: "border-[#A7F3D0]" };
  }
  if (k.includes("ball") || k.includes("over")) {
    return { bar: "bg-[#7C3AED]", text: "text-[#6D28D9]", bg: "bg-[#F5F3FF]", border: "border-[#DDD6FE]" };
  }
  return { bar: "bg-[#111827]", text: "text-[#111827]", bg: "bg-[#F8FAFC]", border: "border-[#E2E8F0]" };
}

function FactsVisual({ facts }: { facts: Record<string, unknown> }) {
  const entries = Object.entries(facts).filter(
    ([, v]) => v !== null && v !== undefined && typeof v !== "object",
  );
  const nestedRows = Object.entries(facts).filter(
    ([, v]) => v !== null && typeof v === "object" && !Array.isArray(v),
  );

  const target = typeof facts.target === "number" ? facts.target : null;
  const currentScore =
    typeof facts.currentScore === "number"
      ? facts.currentScore
      : typeof facts.runs === "number"
        ? facts.runs
        : null;
  const chasePct =
    target && target > 0 && currentScore !== null
      ? Math.min(100, Math.round((currentScore / target) * 100))
      : null;

  if (entries.length === 0 && nestedRows.length === 0) return null;

  return (
    <div className="mt-3 space-y-2.5">
      {/* Visual Chase Progress Bar when target + currentScore are present */}
      {chasePct !== null && target !== null && currentScore !== null && (
        <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-3">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-[#1E3A8A] tabular-nums">
            <span>Chase Progress</span>
            <span>
              {currentScore} / {target} runs ({chasePct}%)
            </span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white">
            <div
              style={{ width: `${chasePct}%` }}
              className="h-full rounded-full bg-[#2563EB] transition-[width] duration-300"
            />
          </div>
        </div>
      )}

      {/* Color-Coded Metric Cards */}
      {entries.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {entries.slice(0, 8).map(([key, value]) => {
            const theme = getFactTheme(key, value);
            return (
              <div
                key={key}
                className={`overflow-hidden rounded-lg border ${theme.border} ${theme.bg}`}
              >
                <div className={`h-1 w-full ${theme.bar}`} />
                <div className="px-2.5 py-2">
                  <p className="truncate text-[9px] font-extrabold uppercase tracking-[0.1em] text-[#64748B]">
                    {formatFactLabel(key)}
                  </p>
                  <p className={`mt-0.5 truncate text-sm font-extrabold tabular-nums ${theme.text}`}>
                    {formatFactValue(value)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Spotlight Cards for Nested Player/Bowler Objects */}
      {nestedRows.map(([groupKey, obj]) => {
        const subEntries = Object.entries(obj as Record<string, unknown>).filter(
          ([, v]) => v !== null && v !== undefined && typeof v !== "object",
        );
        if (subEntries.length === 0) return null;
        return (
          <div
            key={groupKey}
            className="overflow-hidden rounded-lg border border-[#DDD6FE] bg-[#F5F3FF]"
          >
            <div className="h-1 w-full bg-[#6D28D9]" />
            <div className="p-2.5">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#6D28D9]">
                {formatFactLabel(groupKey)}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {subEntries.slice(0, 6).map(([k, v]) => (
                  <span
                    key={k}
                    className="inline-flex items-center gap-1 rounded border border-[#DDD6FE] bg-white px-2 py-0.5 text-[11px] font-bold text-[#111827] tabular-nums"
                  >
                    <span className="text-[#64748B]">{formatFactLabel(k)}:</span>
                    <span>{formatFactValue(v)}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [expandedFactsId, setExpandedFactsId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);

  const threadRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speechSupported = getSpeechRecognitionCtor() !== null;
  const { showError } = useMessage();

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeakingId(null);
    setLoadingAudioId(null);
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      stopAudio();
    };
  }, []);

  // Scroll ONLY the internal chat thread container — never the outer page/navbar!
  useEffect(() => {
    const el = threadRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, asking]);

  const submitQuestion = async (rawQ: string, autoSpeak = false) => {
    const trimmed = rawQ.trim();
    if (!trimmed || asking) return;
    stopAudio();

    const userMsg: ChatEntry = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
      time: nowLabel(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion("");
    setAsking(true);

    try {
      const { data } = await api.post<AskResult>(`/matches/${matchId}/ask`, {
        question: trimmed,
      });
      const aiMsg: ChatEntry = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: data.answer,
        generatedBy: data.generatedBy,
        facts: data.facts,
        time: nowLabel(),
      };
      setMessages((prev) => [...prev, aiMsg]);
      if (autoSpeak && data.answer) {
        void handleSpeakAnswer(aiMsg);
      }
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to answer match question."));
    } finally {
      setAsking(false);
    }
  };

  const handleToggleMic = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      showError("Voice input is not supported in this browser.");
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = "en-IN";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
        if (transcript) {
          void submitQuestion(transcript, true);
        }
      };
      rec.onerror = () => {
        setListening(false);
        showError("Could not capture voice input. Please try again.");
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      showError("Unable to start microphone.");
    }
  };

  const handleSpeakAnswer = async (entry: ChatEntry) => {
    if (speakingId === entry.id || loadingAudioId === entry.id) {
      stopAudio();
      return;
    }
    stopAudio();
    setLoadingAudioId(entry.id);
    try {
      const { data } = await api.post<Blob>(
        `/matches/${matchId}/ask/audio`,
        { answer: entry.text },
        { responseType: "blob" },
      );
      const url = URL.createObjectURL(data);
      audioUrlRef.current = url;
      const el = new Audio(url);
      audioRef.current = el;
      el.onended = () => stopAudio();
      el.onerror = () => {
        stopAudio();
        showError("Failed to play spoken answer.");
      };
      setLoadingAudioId(null);
      setSpeakingId(entry.id);
      await el.play();
    } catch (err) {
      stopAudio();
      showError(getApiErrorMessage(err, "Voice answer is currently unavailable."));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <section
      aria-label="Ask the Match AI"
      className="flex h-[calc(100vh-10.5rem)] min-h-[420px] max-h-[820px] flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
    >
      {/* Pinned Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#1E293B] bg-[#0B1120] px-4 py-2.5 text-white sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6D28D9] text-white">
            <Sparkles className="h-4 w-4" strokeWidth={2.25} />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-extrabold tracking-tight text-white">
              Ask the Match AI
            </h3>
            <p className="truncate text-[11px] font-medium text-[#94A3B8]">
              Live cricket assistant · verified match charts & stats
            </p>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              stopAudio();
              setMessages([]);
              setExpandedFactsId(null);
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-white/20 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
            Clear
          </button>
        )}
      </div>

      {/* Scrollable Chat Thread (only THIS scrolls!) */}
      <div
        ref={threadRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-[#F8FAFC] p-3.5 sm:p-4"
      >
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-3 text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#DDD6FE] bg-white text-[#6D28D9]">
              <Sparkles className="h-6 w-6" strokeWidth={2} />
            </span>
            <h4 className="mt-3 text-base font-extrabold text-[#111827]">
              Ask anything about this match
            </h4>
            <p className="mt-1 max-w-md text-xs font-medium text-[#64748B]">
              Type or tap the mic for instant visual answers with live chase bars, wicket stats, and spoken voice replies.
            </p>
            <div className="mt-4 flex max-w-2xl flex-wrap justify-center gap-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={asking}
                  onClick={() => void submitQuestion(q)}
                  className="rounded-full border border-[#E2E8F0] bg-white px-3.5 py-1.5 text-xs font-bold text-[#334155] transition-colors hover:border-[#6D28D9] hover:bg-[#F5F3FF] hover:text-[#6D28D9] disabled:opacity-50 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {messages.map((entry) =>
              entry.role === "user" ? (
                <div key={entry.id} className="flex justify-end">
                  <div className="max-w-[82%] sm:max-w-[68%]">
                    <div className="rounded-2xl rounded-br-sm bg-[#111827] px-4 py-2.5 text-sm font-medium text-white">
                      {entry.text}
                    </div>
                    <p className="mt-1 text-right text-[10px] font-semibold text-[#94A3B8] tabular-nums">
                      You · {entry.time}
                    </p>
                  </div>
                </div>
              ) : (
                <div key={entry.id} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]">
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={2.25} />
                  </span>
                  <div className="min-w-0 max-w-[90%] flex-1 sm:max-w-[80%]">
                    <div className="rounded-2xl rounded-tl-sm border border-[#E2E8F0] bg-white p-3.5">
                      <p className="text-sm font-semibold leading-relaxed text-[#111827]">
                        {entry.text}
                      </p>

                      {entry.facts && <FactsVisual facts={entry.facts} />}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                              entry.generatedBy === "gemini"
                                ? "bg-[#F5F3FF] text-[#6D28D9]"
                                : "bg-[#ECFDF5] text-[#047857]"
                            }`}
                          >
                            {entry.generatedBy === "gemini" ? "Gemini AI" : "Verified Data"}
                          </span>
                          <span className="text-[10px] font-semibold text-[#94A3B8] tabular-nums">
                            {entry.time}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {entry.facts && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedFactsId((prev) =>
                                  prev === entry.id ? null : entry.id,
                                )
                              }
                              className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B] hover:text-[#111827] cursor-pointer"
                            >
                              {expandedFactsId === entry.id ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                              Raw
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleSpeakAnswer(entry)}
                            aria-label={
                              speakingId === entry.id ? "Stop spoken answer" : "Listen to answer"
                            }
                            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[10px] font-bold transition-colors cursor-pointer ${
                              speakingId === entry.id
                                ? "border-[#DC2626] bg-[#FEE2E2] text-[#B91C1C]"
                                : "border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9] hover:bg-[#EDE9FE]"
                            }`}
                          >
                            {speakingId === entry.id ? (
                              <>
                                <Square className="h-2.5 w-2.5" strokeWidth={2.5} /> Stop
                              </>
                            ) : loadingAudioId === entry.id ? (
                              "Loading..."
                            ) : (
                              <>
                                <Volume2 className="h-3 w-3" strokeWidth={2.25} /> Listen
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {entry.facts && expandedFactsId === entry.id && (
                        <pre className="mt-2 max-h-48 overflow-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 font-mono text-[10px] text-[#334155]">
                          {JSON.stringify(entry.facts, null, 2)}
                        </pre>
                      )}
                    </div>
                  </div>
                </div>
              ),
            )}

            {asking && (
              <div className="flex items-start gap-2.5">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]">
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={2.25} />
                </span>
                <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-[#E2E8F0] bg-white px-4 py-3">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#6D28D9]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#6D28D9] [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#6D28D9] [animation-delay:240ms]" />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quick Follow-Up Chips */}
      {messages.length > 0 && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-[#E2E8F0] bg-white px-3.5 py-2 sm:px-4">
          {SUGGESTED_QUESTIONS.slice(0, 4).map((q) => (
            <button
              key={q}
              type="button"
              disabled={asking}
              onClick={() => void submitQuestion(q)}
              className="shrink-0 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-bold text-[#475569] transition-colors hover:border-[#6D28D9] hover:text-[#6D28D9] disabled:opacity-50 cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Pinned Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex shrink-0 items-center gap-2 border-t border-[#E2E8F0] bg-white p-3 sm:p-3.5"
      >
        {speechSupported && (
          <button
            type="button"
            onClick={handleToggleMic}
            aria-label={listening ? "Stop voice input" : "Ask with microphone"}
            title={listening ? "Listening... click to stop" : "Speak your question"}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              listening
                ? "border-[#DC2626] bg-[#DC2626] text-white"
                : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#6D28D9] hover:text-[#6D28D9]"
            }`}
          >
            {listening ? (
              <MicOff className="h-4 w-4" strokeWidth={2.25} />
            ) : (
              <Mic className="h-4 w-4" strokeWidth={2.25} />
            )}
          </button>
        )}
        <input
          type="text"
          value={question}
          maxLength={240}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? "Listening..." : "Ask a question about this match..."}
          className="h-10 min-w-0 flex-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 text-sm font-medium text-[#111827] placeholder:text-[#94A3B8] focus:border-[#6D28D9] focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={asking || question.trim().length < 2}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#6D28D9] px-3.5 text-xs font-bold text-white hover:bg-[#5B21B6] disabled:opacity-50 cursor-pointer sm:px-4"
        >
          <Send className="h-3.5 w-3.5" strokeWidth={2.25} />
          <span className="hidden sm:inline">{asking ? "Checking..." : "Ask"}</span>
        </button>
      </form>
    </section>
  );
}
