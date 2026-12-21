import { motion } from "framer-motion";
import {
  Activity,
  Target,
  MessageSquare,
  Sparkles,
  Bot,
  ShieldCheck,
} from "lucide-react";

const FEATURE_GRID = [
  {
    icon: Activity,
    title: "Live Scoreboard & Commentary",
    desc: "Sequence-numbered balls ensure every boundary, dot and wicket arrives instantly in exact order.",
  },
  {
    icon: Target,
    title: "Over Predictions & Leaderboard",
    desc: "Call 0–5, 6–10 or 11+ runs before each over. Earn 10 pts exact, 3 pts adjacent.",
  },
  {
    icon: MessageSquare,
    title: "Moderated Fan Chat",
    desc: "Dedicated WebSocket match rooms screened in real time against spam and toxicity.",
  },
  {
    icon: ShieldCheck,
    title: "Stats & Match Context",
    desc: "Ask AI about chase math, strike rates, phase splits and death-over bowling spells.",
  },
];

export default function Features() {
  return (
    <section
      id="features"
      className="bg-white py-16 md:py-24 scroll-mt-16 border-b border-[#E5E7EB]"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
        <div className="max-w-xl mb-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#3B82F6] mb-3">
            Platform & AI
          </p>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-[-0.03em] text-[#111827] leading-tight">
            One hub. Zero tab juggling.
          </h2>
        </div>

        {/* Architectural Shared-Border Grid + Embedded AI Assistant Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 rounded-lg border border-[#E5E7EB] overflow-hidden">
          {/* 2x2 Hairline Feature Matrix */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 border-b lg:border-b-0 lg:border-r border-[#E5E7EB]">
            {FEATURE_GRID.map((item, idx) => {
              const Icon = item.icon;
              const borderClass = [
                idx < 2 ? "sm:border-b border-[#E5E7EB]" : "",
                idx % 2 === 0 ? "sm:border-r border-[#E5E7EB]" : "",
              ].join(" ");
              return (
                <div
                  key={item.title}
                  className={`p-7 sm:p-8 flex flex-col justify-between gap-6 bg-white hover:bg-[#F9FAFB] transition-colors ${borderClass}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="h-10 w-10 rounded-md bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] flex items-center justify-center">
                      <Icon className="h-5 w-5" strokeWidth={2} />
                    </span>
                    <span className="text-xs font-bold text-[#9CA3AF] tabular-nums">
                      0{idx + 1}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold tracking-tight text-[#111827]">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#4B5563]">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Ask the Match AI Conversation */}
          <motion.div
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.4 }}
            className="lg:col-span-5 bg-[#111827] text-white p-7 sm:p-8 flex flex-col justify-between gap-6"
          >
            <div>
              <div className="flex items-center justify-between pb-5 border-b border-[#1F2937]">
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-md bg-[#3B82F6] text-white flex items-center justify-center">
                    <Bot className="h-5 w-5" strokeWidth={2} />
                  </span>
                  <div>
                    <h3 className="text-base font-extrabold leading-none">
                      Ask the Match AI
                    </h3>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#10B981] mt-1">
                      Sample Q&A
                    </p>
                  </div>
                </div>
                <Sparkles className="h-4 w-4 text-[#F59E0B]" strokeWidth={2} />
              </div>

              <div className="mt-5 space-y-3.5 text-sm leading-relaxed">
                <div className="flex justify-end">
                  <p className="rounded-md bg-[#3B82F6] text-white px-4 py-2.5 max-w-[88%] font-medium">
                    Who holds the edge in the chase right now?
                  </p>
                </div>
                <div className="flex justify-start">
                  <p className="rounded-md bg-[#1F2937] text-[#E5E7EB] border border-[#283141] px-4 py-3 max-w-[92%]">
                    India needs{" "}
                    <strong className="text-white tabular-nums">
                      19 off 20 balls
                    </strong>{" "}
                    (RRR 5.70) with Rohit Sharma set on 72*(44) and Hardik
                    Pandya striking at 175.0.
                  </p>
                </div>
              </div>
            </div>

            <p className="text-xs font-medium text-[#9CA3AF] pt-4 border-t border-[#1F2937]">
              AI commentary, grounded match answers &amp; automated chat
              moderation run alongside every live feed.
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
