import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Activity } from "lucide-react";

const DELIVERIES = [
  { id: 1, val: "1", cls: "bg-white/10 text-white border border-white/15" },
  { id: 2, val: "4", cls: "bg-[#059669] text-white border border-[#34D399]/50" },
  { id: 3, val: "0", cls: "bg-white/5 text-[#94A3B8] border border-white/10" },
  { id: 4, val: "6", cls: "bg-[#D97706] text-white border border-[#FBBF24]/50" },
  { id: 5, val: "2", cls: "bg-white/10 text-white border border-white/15" },
  { id: 6, val: "W", cls: "bg-[#DC2626] text-white border border-[#F87171]/50" },
];

function IndiaFlag({ className = "h-4 w-6 rounded-[2px] shrink-0" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 24"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="8" fill="#FF9933" />
      <rect y="8" width="36" height="8" fill="#FFFFFF" />
      <rect y="16" width="36" height="8" fill="#138808" />
      <circle cx="18" cy="12" r="2.8" fill="none" stroke="#000080" strokeWidth="0.9" />
      <circle cx="18" cy="12" r="0.6" fill="#000080" />
    </svg>
  );
}

function AustraliaFlag({ className = "h-4 w-6 rounded-[2px] shrink-0" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 24"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="24" fill="#00008B" />
      <path d="M0 0h18v12H0z" fill="#012169" />
      <path d="M0 0l18 12M18 0L0 12" stroke="#FFFFFF" strokeWidth="2.4" />
      <path d="M0 0l18 12M18 0L0 12" stroke="#C8102E" strokeWidth="1.2" />
      <path d="M9 0v12M0 6h18" stroke="#FFFFFF" strokeWidth="4" />
      <path d="M9 0v12M0 6h18" stroke="#C8102E" strokeWidth="2.2" />
      <circle cx="9" cy="18" r="2.1" fill="#FFFFFF" />
      <circle cx="27" cy="6" r="1.2" fill="#FFFFFF" />
      <circle cx="31" cy="10" r="1.2" fill="#FFFFFF" />
      <circle cx="24" cy="11" r="1.2" fill="#FFFFFF" />
      <circle cx="28" cy="16" r="1.5" fill="#FFFFFF" />
      <circle cx="30" cy="19.5" r="0.9" fill="#FFFFFF" />
    </svg>
  );
}

export default function Hero() {
  return (
    <section
      id="home"
      className="relative overflow-hidden bg-[#070D1B] text-white border-b border-[#1F2937]"
    >
      <img
        src="/hero-stadium.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-black/45"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/60 to-transparent"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-10 pt-24 pb-12 md:pt-26 md:pb-16 flex flex-col items-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="w-full max-w-5xl"
        >
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-center">
            <div
              className="relative overflow-hidden hidden md:flex flex-col justify-center bg-[#0D1117] text-white pl-10 pr-6 lg:pl-12 lg:pr-7 py-3.5 min-w-[195px] lg:min-w-[225px] -mr-2 z-0 border-y border-l border-white/25"
              style={{
                clipPath: "polygon(0 0, 100% 0, 100% 100%, 14% 100%)",
              }}
            >
              <IndiaFlag className="pointer-events-none absolute inset-0 h-full w-full" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "linear-gradient(105deg, rgba(13,17,23,0.08) 0%, rgba(13,17,23,0.28) 40%, rgba(13,17,23,0.9) 78%, rgba(13,17,23,0.97) 100%)",
                }}
              />
              <div className="relative z-10 text-right">
                <div className="inline-flex items-center justify-end gap-1.5 mb-0.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E2E8F0] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    India
                  </span>
                </div>
                <p className="text-2xl lg:text-3xl font-extrabold tracking-tight tabular-nums leading-none text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                  164/4
                </p>
                <p className="mt-1 text-[11px] font-semibold text-[#94A3B8] tabular-nums">
                  16.4 ov · 9.84
                </p>
              </div>
            </div>

            <div className="relative z-10 w-full md:w-[330px] lg:w-[360px] shrink-0 rounded-xl bg-[#0D1117]/95 backdrop-blur-md border border-white/25 overflow-hidden shadow-[0_20px_50px_-14px_rgba(0,0,0,0.75)]">
              <div className="h-[3px] w-full bg-gradient-to-r from-[#38BDF8] via-white/80 to-[#FBBF24]" />

              <div className="px-4 py-2 border-b border-white/10 flex items-center justify-between gap-2 bg-white/[0.02]">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#E2E8F0]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />
                  3rd T20I · Final
                </span>
                <span className="rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#FCD34D]">
                  Demo
                </span>
              </div>

              <div className="grid grid-cols-2 divide-x divide-white/15 md:hidden border-b border-white/10">
                <div className="relative overflow-hidden px-3.5 py-2.5 bg-[#0D1117]">
                  <IndiaFlag className="pointer-events-none absolute inset-0 h-full w-full" />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(120deg, rgba(13,17,23,0.14) 0%, rgba(13,17,23,0.82) 68%)",
                    }}
                  />
                  <div className="relative z-10 text-right">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#E2E8F0] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                      IND · 16.4
                    </p>
                    <p className="text-xl font-extrabold tabular-nums text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                      164/4
                    </p>
                  </div>
                </div>
                <div className="relative overflow-hidden px-3.5 py-2.5 bg-[#0D1117]">
                  <AustraliaFlag className="pointer-events-none absolute inset-0 h-full w-full" />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(240deg, rgba(13,17,23,0.14) 0%, rgba(13,17,23,0.82) 68%)",
                    }}
                  />
                  <div className="relative z-10 text-left">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#FCD34D] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                      AUS · 20.0
                    </p>
                    <p className="text-xl font-extrabold tabular-nums text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                      182/6
                    </p>
                  </div>
                </div>
              </div>

              <div className="relative px-4 pt-3 pb-3">
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
                  <div className="rounded-lg bg-white/[0.04] border border-white/10 py-2 px-2 text-center">
                    <p className="text-2xl font-extrabold tracking-tight tabular-nums text-white leading-none">
                      19
                    </p>
                    <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                      Runs Need
                    </p>
                  </div>

                  <span className="h-8 w-8 rounded-full bg-[#161B22] text-white text-[9px] font-black tracking-[0.12em] flex items-center justify-center border border-white/25">
                    VS
                  </span>

                  <div className="rounded-lg bg-white/[0.04] border border-white/10 py-2 px-2 text-center">
                    <p className="text-2xl font-extrabold tracking-tight tabular-nums text-white leading-none">
                      20
                    </p>
                    <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                      Balls Left
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.12em] mb-1 tabular-nums">
                    <span className="text-[#7DD3FC]">IND 89%</span>
                    <span className="text-[#64748B]">RRR 5.70</span>
                    <span className="text-[#FCD34D]">11% AUS</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 flex overflow-hidden">
                    <div className="h-full w-[89%] bg-[#38BDF8]" />
                    <div className="h-full w-[11%] bg-[#FBBF24]" />
                  </div>
                </div>
              </div>

              <div className="px-4 pb-3 pt-2.5 border-t border-white/10 bg-[#080B10]">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                    <Activity className="h-3 w-3 text-[#34D399]" strokeWidth={2} />
                    Over 16
                  </span>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[#CBD5E1] tabular-nums">
                    13R · 1W
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {DELIVERIES.map((d) => (
                    <span
                      key={d.id}
                      className={`h-7 rounded-full flex items-center justify-center text-xs font-extrabold tabular-nums transition-transform duration-150 hover:scale-110 ${d.cls}`}
                    >
                      {d.val}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div
              className="relative overflow-hidden hidden md:flex flex-col justify-center items-start bg-[#0D1117] text-white pr-10 pl-6 lg:pr-12 lg:pl-7 py-3.5 min-w-[195px] lg:min-w-[225px] -ml-2 z-0 border-y border-r border-white/25"
              style={{
                clipPath: "polygon(0 0, 100% 0, 86% 100%, 0 100%)",
              }}
            >
              <AustraliaFlag className="pointer-events-none absolute inset-0 h-full w-full" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "linear-gradient(255deg, rgba(13,17,23,0.08) 0%, rgba(13,17,23,0.28) 40%, rgba(13,17,23,0.9) 78%, rgba(13,17,23,0.97) 100%)",
                }}
              />
              <div className="relative z-10 text-left">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#FCD34D] block mb-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  Australia
                </span>
                <p className="text-2xl lg:text-3xl font-extrabold tracking-tight tabular-nums leading-none text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                  182/6
                </p>
                <p className="mt-1 text-[11px] font-semibold text-[#94A3B8] tabular-nums">
                  20.0 ov · Tgt 183
                </p>
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12, ease: "easeOut" }}
          className="mt-6 md:mt-7 text-center max-w-3xl flex flex-col items-center gap-4"
        >
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold leading-[0.98] tracking-[-0.04em] text-white">
            EVERY BALL. EVERY{" "}
            <span className="text-[#60A5FA]">MOMENT.</span> EVERY FAN.
          </h1>

          <p className="max-w-xl text-base sm:text-lg leading-relaxed text-[#E2E8F0]">
            Follow every delivery live, predict upcoming overs, climb the
            leaderboard, and ask AI anything about the match.
          </p>

          <div className="flex flex-col sm:flex-row w-full sm:w-auto items-center justify-center gap-3 pt-1">
            <Link
              to="/register"
              className="min-h-12 w-full sm:w-auto px-8 rounded-md bg-[#3B82F6] text-white text-sm sm:text-base font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#2563EB] hover:scale-[1.02] active:scale-[0.98] transition-all"
            >
              Register Free
              <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
            </Link>
            <Link
              to="/login"
              className="min-h-12 w-full sm:w-auto px-8 rounded-md bg-transparent text-white border-2 border-white text-sm sm:text-base font-semibold inline-flex items-center justify-center hover:bg-white hover:text-[#111827] transition-all"
            >
              Login
            </Link>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
