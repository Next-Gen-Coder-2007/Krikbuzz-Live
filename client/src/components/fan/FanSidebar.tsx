import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  LogOut,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  ShieldCheck,
  Sparkles,
  Target,
  User as UserIcon,
  X,
} from "lucide-react";

export type FanNavTab =
  | "commentary"
  | "predictions"
  | "chat"
  | "ask"
  | "profile";

export const FAN_NAV_ITEMS: { id: FanNavTab; label: string; icon: typeof Play }[] = [
  { id: "commentary", label: "Live Matches", icon: Play },
  { id: "predictions", label: "Predictions", icon: Target },
  { id: "chat", label: "Fan Chat", icon: MessageCircle },
  { id: "ask", label: "Ask the Match", icon: Sparkles },
  { id: "profile", label: "Profile", icon: UserIcon },
];

interface FanSidebarProps {
  activeTab: FanNavTab;
  onSelectTab: (tab: FanNavTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  isAdmin: boolean;
  loggingOut: boolean;
  onLogout: () => void;
  userName?: string;
}

function SidebarContent({
  activeTab,
  onSelectTab,
  collapsed,
  isMobile,
  onToggleCollapse,
  onCloseMobile,
  isAdmin,
  loggingOut,
  onLogout,
  userName,
}: {
  activeTab: FanNavTab;
  onSelectTab: (tab: FanNavTab) => void;
  collapsed: boolean;
  isMobile: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  isAdmin: boolean;
  loggingOut: boolean;
  onLogout: () => void;
  userName?: string | undefined;
}) {
  const showLabels = isMobile || !collapsed;
  const [tooltip, setTooltip] = useState<{ label: string; top: number; left: number } | null>(null);

  const handleMouseEnter = (e: React.SyntheticEvent<HTMLElement>, label: string) => {
    if (showLabels) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  };

  const handleMouseLeave = () => {
    setTooltip(null);
  };

  return (
    <div className="flex h-full flex-col border-r border-[#E2E8F0] bg-white">
      <div
        className={`relative flex h-16 shrink-0 items-center border-b border-[#E2E8F0] px-3 ${
          showLabels ? "justify-between" : "justify-center"
        }`}
      >
        <Link
          to="/"
          onClick={isMobile ? onCloseMobile : undefined}
          className="inline-flex items-center gap-2.5 overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
        >
          <img
            src="/logo.png"
            alt="Krikbuzz Live logo"
            className="h-9 w-9 shrink-0 rounded-md object-contain"
          />
          {showLabels && (
            <div className="min-w-0 leading-tight">
              <p className="truncate text-base font-extrabold tracking-tight text-[#111827]">
                Krikbuzz<span className="text-[#3B82F6]">.</span>Live
              </p>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#64748B]">
                Fan Centre
              </p>
            </div>
          )}
        </Link>

        {!isMobile && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={
              showLabels
                ? "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] transition-colors cursor-pointer"
                : "absolute -right-3.5 top-1/2 z-40 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-[#475569] shadow-sm hover:bg-[#F1F5F9] hover:text-[#111827] transition-colors cursor-pointer"
            }
          >
            {collapsed ? (
              <PanelLeftOpen className="h-3.5 w-3.5" strokeWidth={2} />
            ) : (
              <PanelLeftClose className="h-4 w-4" strokeWidth={2} />
            )}
          </button>
        )}

        {isMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#475569] hover:bg-[#F1F5F9] hover:text-[#111827] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        )}
      </div>

      <nav
        aria-label="Fan navigation"
        className="flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden px-2.5 py-3"
      >
        {FAN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                if (isMobile) onCloseMobile();
              }}
              onMouseEnter={(e) => handleMouseEnter(e, item.label)}
              onMouseLeave={handleMouseLeave}
              onFocus={(e) => handleMouseEnter(e, item.label)}
              onBlur={handleMouseLeave}
              className={[
                "group relative flex w-full items-center rounded-lg text-sm font-semibold transition-all duration-150 cursor-pointer",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]",
                showLabels ? "gap-3 px-3 py-2.5" : "justify-center px-2 py-2.5",
                isActive
                  ? "bg-[#EFF6FF] text-[#1D4ED8]"
                  : "text-[#475569] hover:bg-[#F1F5F9] hover:text-[#111827]",
              ].join(" ")}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-[#2563EB]"
                />
              )}
              <Icon
                className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                  isActive
                    ? "text-[#2563EB]"
                    : "text-[#64748B] group-hover:text-[#111827]"
                }`}
                strokeWidth={2}
              />
              {showLabels && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="shrink-0 space-y-1 border-t border-[#E2E8F0] p-2.5">
        {isAdmin && (
          <Link
            to="/admin"
            onClick={isMobile ? onCloseMobile : undefined}
            onMouseEnter={(e) => handleMouseEnter(e, "Admin Console")}
            onMouseLeave={handleMouseLeave}
            onFocus={(e) => handleMouseEnter(e, "Admin Console")}
            onBlur={handleMouseLeave}
            className={`group relative flex items-center rounded-lg py-2 text-sm font-semibold text-[#475569] hover:bg-[#F1F5F9] hover:text-[#111827] transition-colors ${
              showLabels ? "gap-3 px-3" : "justify-center px-2"
            }`}
          >
            <ShieldCheck
              className="h-[18px] w-[18px] shrink-0 text-[#64748B] group-hover:text-[#111827]"
              strokeWidth={2}
            />
            {showLabels && <span className="truncate">Admin Console</span>}
          </Link>
        )}

        <button
          type="button"
          onClick={onLogout}
          disabled={loggingOut}
          onMouseEnter={(e) => handleMouseEnter(e, "Logout")}
          onMouseLeave={handleMouseLeave}
          onFocus={(e) => handleMouseEnter(e, "Logout")}
          onBlur={handleMouseLeave}
          className={`group relative flex w-full items-center rounded-lg py-2 text-sm font-semibold text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer disabled:opacity-60 ${
            showLabels ? "gap-3 px-3" : "justify-center px-2"
          }`}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
          {showLabels && (
            <span className="truncate">
              {loggingOut ? "Logging out..." : userName ? `Logout (${userName})` : "Logout"}
            </span>
          )}
        </button>
      </div>

      {!showLabels && tooltip && (
        <div
          role="tooltip"
          style={{ top: tooltip.top, left: tooltip.left }}
          className="pointer-events-none fixed z-[100] -translate-y-1/2 whitespace-nowrap rounded-md bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-white shadow-lg"
        >
          {tooltip.label}
        </div>
      )}
    </div>
  );
}

export default function FanSidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  isAdmin,
  loggingOut,
  onLogout,
  userName,
}: FanSidebarProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCloseMobile]);

  return (
    <>
      <aside
        className={`hidden lg:block sticky top-0 z-30 h-screen shrink-0 transition-[width] duration-200 ${
          collapsed ? "w-[76px]" : "w-64"
        }`}
      >
        <SidebarContent
          activeTab={activeTab}
          onSelectTab={onSelectTab}
          collapsed={collapsed}
          isMobile={false}
          onToggleCollapse={onToggleCollapse}
          onCloseMobile={onCloseMobile}
          isAdmin={isAdmin}
          loggingOut={loggingOut}
          onLogout={onLogout}
          userName={userName}
        />
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onCloseMobile}
              aria-hidden="true"
              className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="relative z-10 h-full w-72 max-w-[85vw] shadow-xl"
            >
              <SidebarContent
                activeTab={activeTab}
                onSelectTab={onSelectTab}
                collapsed={false}
                isMobile={true}
                onToggleCollapse={onToggleCollapse}
                onCloseMobile={onCloseMobile}
                isAdmin={isAdmin}
                loggingOut={loggingOut}
                onLogout={onLogout}
                userName={userName}
              />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
