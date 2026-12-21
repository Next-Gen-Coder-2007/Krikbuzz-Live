const LINKS = [
  { label: "Home", href: "#home" },
  { label: "Match Centre", href: "#match-centre" },
  { label: "Features", href: "#features" },
  { label: "About", href: "#how-it-works" },
  { label: "Contact", href: "#how-it-works" },
  { label: "Privacy Policy", href: "#home" },
  { label: "Terms", href: "#home" },
];

export default function Footer() {
  return (
    <footer className="bg-[#111827] text-white border-t border-[#1F2937]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10 py-10">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-8 border-b border-[#1F2937]">
          <a href="#home" className="inline-flex items-center gap-2.5 text-white">
            <img
              src="/logo.png"
              alt="Krikbuzz Live logo"
              className="h-11 w-11 rounded-md object-contain"
            />
            <span className="text-lg font-extrabold tracking-tight">
              Krikbuzz<span className="text-[#3B82F6]">.</span>Live
            </span>
          </a>

          <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Footer navigation">
            {LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                className="text-xs sm:text-sm font-medium text-[#9CA3AF] hover:text-white transition-colors"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#6B7280]">
          <p>© {new Date().getFullYear()} Krikbuzz Live. All rights reserved.</p>
          <p>Displayed match scores and standings are illustrative demo data.</p>
        </div>
      </div>
    </footer>
  );
}
