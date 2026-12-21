import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Activity } from "lucide-react";

const DELIVERIES = [
  { id: 1, val: "1", cls: "bg-[#1F2937] text-white border-[#374151]" },
  { id: 2, val: "4", cls: "bg-[#10B981] text-[#111827] border-[#10B981]" },
  { id: 3, val: "0", cls: "bg-[#1F2937] text-[#9CA3AF] border-[#374151]" },
  { id: 4, val: "6", cls: "bg-[#F59E0B] text-[#111827] border-[#F59E0B]" },
  { id: 5, val: "2", cls: "bg-[#1F2937] text-white border-[#374151]" },
  { id: 6, val: "W", cls: "bg-[#EF4444] text-white border-[#EF4444]" },
];

export default function Hero() {
  return (
    <section
      id="home"
      className="relative bg-white border-b border-[#E5E7EB] overflow-hidden"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10 pt-8 pb-14 md:pt-10 md:pb-20 lg:pt-15 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left: Editorial Copy */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-7"
          >
            <h1 className="text-5xl sm:text-6xl xl:text-[5rem] font-extrabold leading-[0.95] tracking-[-0.045em] text-[#111827]">
              EVERY BALL.
              <br />
              EVERY <span className="text-[#3B82F6]">MOMENT.</span>
              <br />
              EVERY FAN.
            </h1>

            <p className="mt-6 max-w-lg text-base sm:text-lg leading-relaxed text-[#4B5563]">
              Live scores, ball-by-ball commentary, over predictions, fan chat,
              and AI match intelligence—built in one fast real-time hub.
            </p>

            {/* CTAs (UI Only) */}
            <div className="mt-8 flex flex-col sm:flex-row gap-3 sm:items-center">
              <button
                type="button"
                className="min-h-12 px-7 rounded-md bg-[#3B82F6] text-white text-sm sm:text-base font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#2563EB] hover:scale-[1.015] active:scale-[0.985] transition-all cursor-pointer"
              >
                Register Free
                <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
              </button>
              <Link
                to="/login"
                className="min-h-12 px-7 rounded-md bg-white text-[#111827] border-2 border-[#111827] text-sm sm:text-base font-semibold inline-flex items-center justify-center hover:bg-[#111827] hover:text-white transition-all"
              >
                Login
              </Link>
            </div>

            {/* Crisp Key Metric Strip */}
            <div className="mt-10 pt-6 border-t border-[#E5E7EB] grid grid-cols-3 gap-6 max-w-md">
              {[
                { val: "10 pts", label: "Exact Over Call" },
                { val: "WS Sync", label: "Ordered Feed" },
                { val: "AI Ready", label: "Stats & Mod" },
              ].map((stat) => (
                <div key={stat.label}>
                  <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827] tabular-nums">
                    {stat.val}
                  </p>
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6B7280] mt-0.5">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Right: Broadcast-Grade Live Scoreboard Preview */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            className="lg:col-span-5"
          >
            <div className="relative rounded-lg bg-[#111827] text-white border border-[#1F2937] overflow-hidden">
              {/* Top Signal Bar */}
              <div className="h-1.5 w-full flex">
                <span className="flex-1 bg-[#3B82F6]" />
                <span className="flex-1 bg-[#10B981]" />
                <span className="w-1/4 bg-[#F59E0B]" />
              </div>

              {/* Meta Header */}
              <div className="px-5 py-4 border-b border-[#1F2937] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E5E7EB]">
                    3rd T20I · Chase
                  </span>
                </div>
                <span className="rounded-full bg-[#F59E0B] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#111827]">
                  Demo Data
                </span>
              </div>

              {/* Team Rows */}
              <div className="divide-y divide-[#1F2937]">
                <div className="px-5 py-5 flex items-center justify-between bg-[#151C2C]">
                  <div className="flex items-center gap-3.5">
                    <span className="h-10 w-10 rounded-md bg-[#3B82F6] text-xs font-extrabold flex items-center justify-center tracking-wider">
                      IND
                    </span>
                    <div>
                      <p className="text-base font-bold text-white leading-none">
                        India
                      </p>
                      <p className="text-xs font-medium text-[#9CA3AF] mt-1 tabular-nums">
                        16.4 / 20.0 ov · Batting
                      </p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-3xl font-extrabold tracking-tight text-white leading-none">
                      164/4
                    </p>
                    <p className="text-xs font-bold text-[#10B981] mt-1">
                      CRR 9.84
                    </p>
                  </div>
                </div>

                <div className="px-5 py-4 flex items-center justify-between">
                  <div className="flex items-center gap-3.5">
                    <span className="h-10 w-10 rounded-md bg-[#F59E0B] text-[#111827] text-xs font-extrabold flex items-center justify-center tracking-wider">
                      AUS
                    </span>
                    <div>
                      <p className="text-base font-bold text-[#E5E7EB] leading-none">
                        Australia
                      </p>
                      <p className="text-xs font-medium text-[#6B7280] mt-1 tabular-nums">
                        20.0 ov · Target 183
                      </p>
                    </div>
                  </div>
                  <p className="text-2xl font-extrabold tracking-tight text-[#9CA3AF] tabular-nums">
                    182/6
                  </p>
                </div>
              </div>

              {/* Equation Strip */}
              <div className="px-5 py-3 bg-[#3B82F6] flex items-center justify-between text-xs font-bold">
                <span>India need 19 runs in 20 balls</span>
                <span className="tabular-nums uppercase tracking-wider text-[#DBEAFE]">
                  RRR 5.70
                </span>
              </div>

              {/* Win Progress Bar (Pure flat 2D) */}
              <div className="px-5 py-4 border-t border-[#1F2937]">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CA3AF] mb-2">
                  <span>IND 89% Run Chase</span>
                  <span>11% AUS</span>
                </div>
                <div className="h-2 w-full rounded-sm bg-[#F59E0B] overflow-hidden flex">
                  <div className="h-full w-[89%] bg-[#3B82F6]" />
                </div>
              </div>

              {/* Over Deliveries */}
              <div className="px-5 pb-5 pt-2">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CA3AF]">
                    <Activity className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={2} />
                    Last 6 Balls · Over 16
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {DELIVERIES.map((d) => (
                    <span
                      key={d.id}
                      className={`h-10 rounded-md border flex items-center justify-center text-sm font-extrabold tabular-nums ${d.cls}`}
                    >
                      {d.val}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
