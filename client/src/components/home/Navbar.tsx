import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Menu, X, LayoutDashboard } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { api } from "../../api/client.ts";

const NAV_LINKS = [
  { label: "Match Centre", href: "#match-centre" },
  { label: "Features", href: "#features" },
  { label: "Predictions", href: "#match-centre" },
  { label: "How It Works", href: "#how-it-works" },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get("/auth/me")
      .then(() => {
        if (active) setIsAuthenticated(true);
      })
      .catch(() => {
        if (active) setIsAuthenticated(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScroll = () => {
      setScrolled(window.scrollY > 40);
    };
    onScroll();
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <header
      className={[
        "fixed top-0 inset-x-0 z-50 w-full transition-all duration-300",
        scrolled
          ? "bg-white/90 backdrop-blur-lg border-b border-[#E5E7EB] shadow-sm"
          : "bg-white/10 backdrop-blur-md border-b border-white/15",
      ].join(" ")}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-10">
        <a
          href="#home"
          className={[
            "inline-flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]/40",
            scrolled ? "text-[#111827]" : "text-white",
          ].join(" ")}
        >
          <img
            src="/logo.png"
            alt="Krikbuzz Live logo"
            className="h-11 w-11 rounded-md object-contain"
          />
          <span className="text-lg font-extrabold tracking-tight">
            Krikbuzz<span className="text-[#3B82F6]">.</span>Live
          </span>
        </a>

        <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
          {NAV_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className={[
                "px-3 py-1.5 rounded-md text-sm font-semibold transition-colors",
                scrolled
                  ? "text-[#374151] hover:text-[#111827] hover:bg-[#F3F4F6]"
                  : "text-white/90 hover:text-white hover:bg-white/15",
              ].join(" ")}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-2">
          {isAuthenticated ? (
            <Link
              to="/dashboard"
              className="h-9 px-4 rounded-md bg-[#3B82F6] text-white text-sm font-semibold hover:bg-[#2563EB] transition-colors inline-flex items-center justify-center gap-2"
            >
              <LayoutDashboard className="h-4 w-4" strokeWidth={2} />
              Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className={[
                  "h-9 px-4 rounded-md text-sm font-semibold transition-colors inline-flex items-center justify-center border",
                  scrolled
                    ? "text-[#111827] border-[#E5E7EB] hover:border-[#111827]"
                    : "text-white border-white/30 bg-white/10 hover:bg-white/20",
                ].join(" ")}
              >
                Login
              </Link>
              <Link
                to="/register"
                className="h-9 px-4 rounded-md bg-[#3B82F6] text-white text-sm font-semibold hover:bg-[#2563EB] transition-colors inline-flex items-center justify-center"
              >
                Register
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          className={[
            "inline-flex md:hidden h-10 w-10 items-center justify-center rounded-md border cursor-pointer transition-colors",
            scrolled
              ? "border-[#E5E7EB] text-[#111827] hover:bg-[#F3F4F6]"
              : "border-white/30 text-white bg-white/10 hover:bg-white/20",
          ].join(" ")}
        >
          {open ? <X className="h-5 w-5" strokeWidth={2} /> : <Menu className="h-5 w-5" strokeWidth={2} />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden md:hidden bg-[#0F172A]/95 backdrop-blur-lg text-white border-t border-white/10"
            aria-label="Mobile navigation"
          >
            <div className="px-4 py-4 flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="min-h-11 px-3 rounded-md flex items-center text-sm font-semibold text-[#E5E7EB] hover:bg-white/10 hover:text-white"
                >
                  {link.label}
                </a>
              ))}
              <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-2 gap-2.5">
                {isAuthenticated ? (
                  <Link
                    to="/dashboard"
                    onClick={() => setOpen(false)}
                    className="col-span-2 min-h-11 rounded-md bg-[#3B82F6] text-sm font-semibold text-white hover:bg-[#2563EB] inline-flex items-center justify-center gap-2"
                  >
                    <LayoutDashboard className="h-4 w-4" strokeWidth={2} />
                    Dashboard
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/login"
                      onClick={() => setOpen(false)}
                      className="min-h-11 rounded-md border border-white/25 text-sm font-semibold text-white hover:bg-white/10 inline-flex items-center justify-center"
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
                  </>
                )}
              </div>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
