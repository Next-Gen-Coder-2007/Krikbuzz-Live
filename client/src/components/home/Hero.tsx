import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Activity } from "lucide-react";

const DELIVERIES = [
  { id: 1, val: "1", cls: "bg-[#1F2937] text-white" },
  { id: 2, val: "4", cls: "bg-[#10B981] text-[#111827]" },
  { id: 3, val: "0", cls: "bg-[#1F2937] text-[#9CA3AF]" },
  { id: 4, val: "6", cls: "bg-[#F59E0B] text-[#111827]" },
  { id: 5, val: "2", cls: "bg-[#1F2937] text-white" },
  { id: 6, val: "W", cls: "bg-[#EF4444] text-white" },
];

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

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-10 pt-28 pb-14 md:pt-32 md:pb-20 lg:pt-26 lg:pb-24 flex flex-col items-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="w-full max-w-5xl"
        >
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-center">
            <div
              className="hidden md:flex flex-col justify-center bg-[#2563EB] text-white pl-12 pr-7 lg:pl-16 lg:pr-9 py-5 min-w-[205px] lg:min-w-[245px] -mr-2 z-0 border-y-2 border-l-2 border-white/25"
              style={{
                clipPath: "polygon(0 0, 100% 0, 100% 100%, 16% 100%)",
              }}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#DBEAFE]">
                  India · Batting
                </span>
              </div>
              <p className="text-3xl lg:text-4xl font-extrabold tracking-tight tabular-nums leading-none">
                164/4
              </p>
              <p className="mt-1.5 text-xs font-semibold text-[#DBEAFE] tabular-nums">
                16.4 ov · CRR 9.84
              </p>
            </div>

            <div className="relative z-10 w-full md:w-[390px] lg:w-[440px] shrink-0 rounded-lg bg-[#0F172A] border-2 border-white/25 overflow-hidden">
              <div className="h-1.5 w-full flex">
                <span className="flex-1 bg-[#3B82F6]" />
                <span className="flex-1 bg-[#10B981]" />
                <span className="w-1/4 bg-[#F59E0B]" />
              </div>

              <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#E5E7EB]">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                  3rd T20I · IND vs AUS
                </span>
                <span className="rounded-full bg-[#F59E0B] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#111827]">
                  Demo Data
                </span>
              </div>

              <div className="grid grid-cols-2 divide-x divide-white/10 md:hidden border-b border-white/10">
                <div className="px-4 py-3 bg-[#2563EB]/25">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#93C5FD]">
                    IND · 16.4 ov
                  </p>
                  <p className="text-2xl font-extrabold tabular-nums">164/4</p>
                </div>
                <div className="px-4 py-3 bg-[#F59E0B]/15 text-right">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#FCD34D]">
                    AUS · 20.0 ov
                  </p>
                  <p className="text-2xl font-extrabold tabular-nums">182/6</p>
                </div>
              </div>

              <div className="px-5 py-4 text-center">
                <p className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                  India need{" "}
                  <span className="text-[#F59E0B] tabular-nums">19 runs</span>{" "}
                  in{" "}
                  <span className="text-[#10B981] tabular-nums">20 balls</span>
                </p>
                <p className="mt-0.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#94A3B8] tabular-nums">
                  Required Rate 5.70 · Current 9.84
                </p>

                <div className="mt-3.5">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.12em] text-[#CBD5E1] mb-1.5 tabular-nums">
                    <span>IND 89%</span>
                    <span>AUS 11%</span>
                  </div>
                  <div className="h-2 w-full rounded-sm bg-[#F59E0B] overflow-hidden flex">
                    <div className="h-full w-[89%] bg-[#3B82F6]" />
                  </div>
                </div>
              </div>

              <div className="px-5 pb-4 pt-3 border-t border-white/10 bg-[#0B1220]">
                <div className="flex items-center justify-between mb-2">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                    <Activity className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={2} />
                    Recent · Over 16
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Ball-by-Ball
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {DELIVERIES.map((d) => (
                    <span
                      key={d.id}
                      className={`h-9 rounded-md flex items-center justify-center text-sm font-extrabold tabular-nums ${d.cls}`}
                    >
                      {d.val}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div
              className="hidden md:flex flex-col justify-center items-end bg-[#F59E0B] text-[#111827] pr-12 pl-7 lg:pr-16 lg:pl-9 py-5 min-w-[205px] lg:min-w-[245px] -ml-2 z-0 border-y-2 border-r-2 border-white/25"
              style={{
                clipPath: "polygon(0 0, 100% 0, 84% 100%, 0 100%)",
              }}
            >
              <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#78350F] mb-1">
                Australia · 1st Inn
              </span>
              <p className="text-3xl lg:text-4xl font-extrabold tracking-tight tabular-nums leading-none">
                182/6
              </p>
              <p className="mt-1.5 text-xs font-bold text-[#78350F] tabular-nums">
                20.0 ov · Target 183
              </p>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12, ease: "easeOut" }}
          className="mt-10 md:mt-12 text-center max-w-3xl flex flex-col items-center gap-5"
        >
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold leading-[0.98] tracking-[-0.04em] text-white">
            EVERY BALL. EVERY{" "}
            <span className="text-[#3B82F6]">MOMENT.</span> EVERY FAN.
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
