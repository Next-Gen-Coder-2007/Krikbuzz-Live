import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

const NAV_LINKS = [
  { label: "Match Centre", href: "#match-centre" },
  { label: "Features", href: "#features" },
  { label: "Predictions", href: "#match-centre" },
  { label: "How It Works", href: "#how-it-works" },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="sticky top-0 z-50 w-full bg-white border-b border-[#E5E7EB]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-10">
        {/* Brand */}
        <a
          href="#home"
          className="inline-flex items-center gap-2.5 text-[#111827] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]/40 rounded-md"
        >
          <img
            src="/logo.png"
            alt="Krikbuzz Live logo"
            className="h-10 w-10 rounded-md object-contain"
          />
          <span className="text-lg font-extrabold tracking-tight">
            Krikbuzz<span className="text-[#3B82F6]">.</span>Live
          </span>
        </a>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
          {NAV_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="px-3 py-1.5 rounded-md text-sm font-semibold text-[#374151] hover:text-[#111827] hover:bg-[#F3F4F6] transition-colors"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Auth Actions (UI Only) */}
        <div className="hidden md:flex items-center gap-2">
          <Link
            to="/login"
            className="h-9 px-4 rounded-md text-sm font-semibold text-[#111827] border border-[#E5E7EB] hover:border-[#111827] transition-colors inline-flex items-center justify-center"
          >
            Login
          </Link>
          <Link
            to="/register"
            className="h-9 px-4 rounded-md bg-[#111827] text-white text-sm font-semibold hover:bg-[#3B82F6] transition-colors inline-flex items-center justify-center"
          >
            Register
          </Link>
        </div>

        {/* Mobile Trigger */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          className="inline-flex md:hidden h-10 w-10 items-center justify-center rounded-md border border-[#E5E7EB] text-[#111827] hover:bg-[#F3F4F6] cursor-pointer"
        >
          {open ? <X className="h-5 w-5" strokeWidth={2} /> : <Menu className="h-5 w-5" strokeWidth={2} />}
        </button>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {open && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden md:hidden bg-[#111827] text-white border-t border-[#1F2937]"
            aria-label="Mobile navigation"
          >
            <div className="px-4 py-4 flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="min-h-11 px-3 rounded-md flex items-center text-sm font-semibold text-[#E5E7EB] hover:bg-[#1F2937] hover:text-white"
                >
                  {link.label}
                </a>
              ))}
              <div className="mt-3 pt-3 border-t border-[#1F2937] grid grid-cols-2 gap-2.5">
                <Link
                  to="/login"
                  onClick={() => setOpen(false)}
                  className="min-h-11 rounded-md border border-[#374151] text-sm font-semibold text-white hover:bg-[#1F2937] inline-flex items-center justify-center"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  onClick={() => setOpen(false)}
                  className="min-h-11 rounded-md bg-[#3B82F6] text-sm font-semibold text-white hover:bg-[#2563EB] inline-flex items-center justify-center"
                >
                  Register
                </Link>
              </div>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
