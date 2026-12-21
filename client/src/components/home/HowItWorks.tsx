const STEPS = [
  { num: "01", title: "Join", desc: "Create your fan profile once auth launches." },
  { num: "02", title: "Follow Live", desc: "Track scores and ordered ball-by-ball updates." },
  { num: "03", title: "Predict", desc: "Pick 0–5, 6–10 or 11+ runs before each over." },
  { num: "04", title: "Compete & Ask AI", desc: "Climb the board and query live match stats." },
];

export default function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="bg-[#F3F4F6] py-16 md:py-24 scroll-mt-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10 space-y-12">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#111827] mb-3">
              How It Works
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] text-[#111827]">
              Four steps from toss to top rank.
            </h2>
          </div>
          <p className="max-w-sm text-sm text-[#4B5563]">
            Bringing live cricket, fan predictions, moderated chat and AI
            together in one fast platform.
          </p>
        </div>

        {/* Hairline 4-Step Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 rounded-lg border border-[#D1D5DB] bg-white overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-[#E5E7EB]">
          {STEPS.map((s) => (
            <div key={s.num} className="p-6 sm:p-7 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-2xl font-extrabold tracking-tighter text-[#3B82F6] tabular-nums">
                  {s.num}
                </span>
                <span className="h-1 w-8 bg-[#F59E0B]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[#111827]">
                  {s.title}
                </h3>
                <p className="mt-1.5 text-sm text-[#4B5563] leading-relaxed">
                  {s.desc}
                </p>
              </div>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
