import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  Radio,
  Target,
  MessageSquare,
  Trophy,
  CheckCircle2,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";

type TabId = "scorecard" | "predictions" | "chat";

const TABS: { id: TabId; label: string; icon: typeof Radio }[] = [
  { id: "scorecard", label: "Live Scorecard", icon: Radio },
  { id: "predictions", label: "Predictions", icon: Target },
  { id: "chat", label: "Fan Chat", icon: MessageSquare },
];

const BATTERS = [
  { name: "R. Sharma *", role: "Opening Batter", r: 72, b: 44, f: 6, s: 4, sr: "163.6" },
  { name: "H. Pandya", role: "All-Rounder", r: 28, b: 16, f: 2, s: 2, sr: "175.0" },
];

const COMMENTARY = [
  { ov: "16.4", badge: "4", cls: "bg-[#10B981] text-[#064E3B]", title: "FOUR · Extra Cover", text: "Cummins to Sharma — punched cleanly off the back foot to the fence." },
  { ov: "16.3", badge: "1", cls: "bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]", title: "1 RUN · Mid-Wicket", text: "Cummins to Pandya — clipped gently to rotate the strike." },
  { ov: "16.2", badge: "6", cls: "bg-[#F59E0B] text-[#78350F]", title: "SIX · Long-On", text: "Cummins to Pandya — launched high into the second tier for a maximum." },
  { ov: "16.1", badge: "0", cls: "bg-[#F3F4F6] text-[#4B5563] border border-[#E5E7EB]", title: "DOT · Mid-Off", text: "Cummins to Pandya — hard length nipping in, defended solidly." },
];

const PICK_OPTIONS = [
  { id: "low", label: "0–5 runs", hint: "Tight / wicket over" },
  { id: "mid", label: "6–10 runs", hint: "Steady chase pace" },
  { id: "high", label: "11+ runs", hint: "Boundary blitz" },
];

const LEADERS = [
  { rank: 1, name: "Aarav Mehta", pts: 142, acc: "78%" },
  { rank: 2, name: "Priya Nair", pts: 129, acc: "72%" },
  { rank: 3, name: "Liam Carter", pts: 118, acc: "68%" },
  { rank: 4, name: "Rohan Verma", pts: 109, acc: "65%" },
];

const CHAT_FEED = [
  { user: "Vikram S.", tag: "Top Predictor", tagCls: "bg-[#FEF3C7] text-[#92400E]", time: "16.4", msg: "What a punch off the back foot from Rohit. Pure timing!" },
  { user: "Chloe M.", tag: "AUS", tagCls: "bg-[#EFF6FF] text-[#1D4ED8]", time: "16.3", msg: "One dot ball or wicket here completely flips the pressure." },
  { user: "Karan P.", tag: "4x Streak", tagCls: "bg-[#ECFDF5] text-[#065F46]", time: "16.2", msg: "Locked 11+ before Over 16 began. Huge call!" },
];

export default function MatchCentre() {
  const [activeTab, setActiveTab] = useState<TabId>("scorecard");
  const [pick, setPick] = useState("mid");

  return (
    <section
      id="match-centre"
      className="bg-[#F8FAFC] text-[#111827] py-16 md:py-24 scroll-mt-16 border-b border-[#E2E8F0]"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-9">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] px-3 py-1 mb-3">
              <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1D4ED8]">
                Product Preview (Sample Data)
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-[-0.03em] leading-tight text-[#111827]">
              Inside the Match Centre.
            </h2>
            <p className="mt-2 text-sm text-[#64748B]">
              Illustrative preview below —{" "}
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1 font-bold text-[#2563EB] hover:underline"
              >
                Open the live fan Match Centre
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              {" "}for real-time scores, AI commentary, predictions, chat, and Ask the Match.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Match centre preview tabs"
            className="inline-flex flex-wrap gap-1 rounded-xl bg-white p-1.5 border border-[#E2E8F0] shadow-sm self-start"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={[
                    "min-h-10 px-4 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-all cursor-pointer",
                    active
                      ? "bg-[#2563EB] text-white shadow-sm"
                      : "text-[#475569] hover:text-[#111827] hover:bg-[#F1F5F9]",
                  ].join(" ")}
                >
                  <Icon className="h-4 w-4" strokeWidth={2} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_18px_40px_-20px_rgba(15,23,42,0.12)] overflow-hidden min-h-[360px]">
          <div className="h-1 w-full bg-gradient-to-r from-[#3B82F6] via-[#10B981] to-[#F59E0B]" />
          <AnimatePresence mode="wait">
            {activeTab === "scorecard" && (
              <motion.div
                key="scorecard"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]"
              >
                <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-5 border-b border-[#F1F5F9]">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748B]">
                          Active Batting Pair
                        </p>
                        <div className="mt-1 flex items-baseline gap-2.5 tabular-nums">
                          <span className="text-2xl font-extrabold text-[#111827]">
                            IND 164/4
                          </span>
                          <span className="text-sm font-semibold text-[#64748B]">
                            16.4 / 20.0 ov
                          </span>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-2 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1.5 text-xs font-bold text-[#065F46] tabular-nums">
                        <TrendingUp className="h-3.5 w-3.5" strokeWidth={2.5} />
                        CRR 9.84 · RRR 5.70
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse tabular-nums">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                            <th className="py-2.5 pr-4">Batter</th>
                            <th className="py-2.5 px-2 text-right">R</th>
                            <th className="py-2.5 px-2 text-right">B</th>
                            <th className="py-2.5 px-2 text-right">4s</th>
                            <th className="py-2.5 px-2 text-right">6s</th>
                            <th className="py-2.5 pl-2 text-right">SR</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9] text-sm">
                          {BATTERS.map((b) => (
                            <tr key={b.name} className="hover:bg-[#F8FAFC] transition-colors">
                              <td className="py-3.5 pr-4 whitespace-nowrap">
                                <p className="font-bold text-[#111827]">{b.name}</p>
                                <p className="text-[11px] font-medium text-[#64748B]">
                                  {b.role}
                                </p>
                              </td>
                              <td className="py-3.5 px-2 text-right text-base font-extrabold text-[#111827]">
                                {b.r}
                              </td>
                              <td className="py-3.5 px-2 text-right text-[#475569]">{b.b}</td>
                              <td className="py-3.5 px-2 text-right text-[#475569]">{b.f}</td>
                              <td className="py-3.5 px-2 text-right text-[#475569]">{b.s}</td>
                              <td className="py-3.5 pl-2 text-right font-bold text-[#059669]">
                                {b.sr}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#D97706]">
                        Current Bowler · AUS
                      </p>
                      <p className="text-lg font-extrabold text-[#111827] mt-0.5">
                        P. Cummins
                      </p>
                    </div>
                    <div className="flex items-center gap-5 sm:gap-7 tabular-nums text-center">
                      {[
                        ["O", "3.4"],
                        ["R", "31"],
                        ["W", "2"],
                        ["ECON", "8.45"],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                            {k}
                          </p>
                          <p className="text-base font-extrabold text-[#111827]">{v}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 p-6 sm:p-8 bg-[#F8FAFC]/70">
                  <div className="flex items-center justify-between mb-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748B]">
                      Ball-by-Ball · Over 16
                    </p>
                    <span className="rounded-full bg-white border border-[#E2E8F0] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#475569]">
                      Ordered Feed
                    </span>
                  </div>
                  <div className="space-y-3">
                    {COMMENTARY.map((item) => (
                      <div
                        key={item.ov}
                        className="rounded-xl bg-white border border-[#E2E8F0] p-3.5 flex items-start gap-3"
                      >
                        <div className="flex flex-col items-center gap-1 shrink-0">
                          <span
                            className={`h-8 w-8 rounded-lg flex items-center justify-center text-xs font-extrabold tabular-nums ${item.cls}`}
                          >
                            {item.badge}
                          </span>
                          <span className="text-[10px] font-bold text-[#64748B] tabular-nums">
                            {item.ov}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-[#111827]">{item.title}</p>
                          <p className="mt-0.5 text-sm leading-relaxed text-[#475569]">
                            {item.text}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === "predictions" && (
              <motion.div
                key="predictions"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]"
              >
                <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#D97706]">
                          Over 17 · Try Picking
                        </p>
                        <h3 className="text-xl font-extrabold text-[#111827] mt-0.5">
                          Predict India&apos;s next over score
                        </h3>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
                        <span className="rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] px-2.5 py-1">
                          Exact +10
                        </span>
                        <span className="rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] px-2.5 py-1">
                          Adjacent +3
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {PICK_OPTIONS.map((opt) => {
                        const selected = pick === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPick(opt.id)}
                            aria-pressed={selected}
                            className={[
                              "rounded-xl p-5 text-left border-2 transition-all cursor-pointer",
                              selected
                                ? "bg-[#2563EB] border-[#2563EB] text-white shadow-md"
                                : "bg-[#F8FAFC] border-[#E2E8F0] text-[#111827] hover:border-[#2563EB] hover:bg-white",
                            ].join(" ")}
                          >
                            <div className="flex items-center justify-between mb-3">
                              <span
                                className={`text-[10px] font-bold uppercase tracking-widest ${
                                  selected ? "text-[#DBEAFE]" : "text-[#64748B]"
                                }`}
                              >
                                {opt.hint}
                              </span>
                              {selected && (
                                <CheckCircle2 className="h-4 w-4 text-white" strokeWidth={2.5} />
                              )}
                            </div>
                            <p className="text-2xl font-extrabold tabular-nums">{opt.label}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <p className="text-xs font-medium text-[#64748B]">
                    Demo preview selected:{" "}
                    <strong className="text-[#111827]">
                      {PICK_OPTIONS.find((p) => p.id === pick)?.label}
                    </strong>
                    . Login to lock live predictions during matches.
                  </p>
                </div>

                <div className="lg:col-span-5 p-6 sm:p-8 bg-[#F8FAFC]/70">
                  <div className="flex items-center gap-2 mb-4">
                    <Trophy className="h-4 w-4 text-[#D97706]" strokeWidth={2} />
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748B]">
                      Sample Leaderboard
                    </span>
                  </div>
                  <div className="space-y-2.5 tabular-nums">
                    {LEADERS.map((l) => (
                      <div
                        key={l.rank}
                        className={[
                          "rounded-xl px-4 py-3 border flex items-center justify-between gap-3",
                          l.rank === 1
                            ? "bg-[#FFFBEB] border-[#FDE68A]"
                            : "bg-white border-[#E2E8F0]",
                        ].join(" ")}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`h-7 w-7 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 ${
                              l.rank === 1
                                ? "bg-[#F59E0B] text-[#111827]"
                                : "bg-[#F1F5F9] text-[#334155]"
                            }`}
                          >
                            {l.rank}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#111827] truncate">{l.name}</p>
                            <p className="text-[11px] text-[#64748B]">Accuracy {l.acc}</p>
                          </div>
                        </div>
                        <span className="text-lg font-extrabold text-[#111827]">
                          {l.pts}{" "}
                          <span className="text-[10px] font-bold text-[#64748B] uppercase">
                            pts
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === "chat" && (
              <motion.div
                key="chat"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
              >
                <div className="lg:col-span-7 space-y-3">
                  {CHAT_FEED.map((c) => (
                    <div
                      key={c.user}
                      className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 flex items-start gap-3"
                    >
                      <span className="h-9 w-9 rounded-lg bg-[#2563EB] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                        {c.user.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#111827]">{c.user}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${c.tagCls}`}>
                            {c.tag}
                          </span>
                          <span className="ml-auto text-xs text-[#64748B] tabular-nums">
                            {c.time} ov
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-[#334155]">{c.msg}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="lg:col-span-5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-6">
                  <div className="h-10 w-10 rounded-lg bg-[#10B981] text-[#064E3B] flex items-center justify-center mb-4">
                    <ShieldCheck className="h-5 w-5" strokeWidth={2} />
                  </div>
                  <h3 className="text-lg font-extrabold text-[#064E3B]">
                    AI-Moderated Match Rooms
                  </h3>
                  <p className="mt-2 text-sm text-[#065F46] leading-relaxed">
                    Every room filters betting spam, abusive language and bot
                    floods automatically so real cricket discussion stays sharp.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
