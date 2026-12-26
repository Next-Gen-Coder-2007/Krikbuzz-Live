import { Bell, BellOff, Menu, RefreshCw, Search } from "lucide-react";
import { usePushNotifications } from "../../hooks/usePushNotifications.ts";
import { useMessage } from "../../context/MessageContext.tsx";

interface FanHeaderProps {
  liveCount: number;
  matchStatus?: "upcoming" | "live" | "completed";
  wsConnected: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  matchesLoading: boolean;
  onRefreshMatches: () => void;
  onOpenMobileMenu: () => void;
  userName: string;
  onOpenProfile: () => void;
}

export default function FanHeader({
  liveCount,
  matchStatus,
  wsConnected,
  searchQuery,
  onSearchChange,
  matchesLoading,
  onRefreshMatches,
  onOpenMobileMenu,
  userName,
  onOpenProfile,
}: FanHeaderProps) {
  const push = usePushNotifications();
  const { showSuccess, showError } = useMessage();

  const handleTogglePush = async () => {
    const res = await push.toggle();
    if (res.ok) showSuccess(res.message);
    else showError(res.message);
  };
  const pillStyle =
    matchStatus === "live" && wsConnected
      ? "bg-[#16A34A] text-white"
      : matchStatus === "live"
        ? "bg-[#F59E0B] text-white"
        : "bg-[#F1F5F9] text-[#475569]";

  const pillLabel =
    matchStatus === "completed"
      ? "Final"
      : matchStatus === "upcoming"
        ? "Upcoming"
        : matchStatus === "live"
          ? wsConnected
            ? "Live"
            : "Syncing"
          : "Fan Centre";

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#334155] hover:bg-[#F8FAFC] lg:hidden cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        <span className="hidden items-center gap-2 text-base font-extrabold tracking-tight text-[#111827] sm:inline-flex sm:text-lg">
          <span>Fan Centre</span>
          {liveCount > 0 && (
            <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#B91C1C] tabular-nums">
              {liveCount} live
            </span>
          )}
        </span>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <span className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold ${pillStyle}`}>
          <span className="h-2 w-2 rounded-full bg-current" />
          {pillLabel}
        </span>

        <div className="relative hidden sm:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search matches..."
            className="h-9 w-48 rounded-full border border-[#E2E8F0] bg-[#F1F5FB] pl-8 pr-3 text-xs font-medium text-[#111827] placeholder:text-[#64748B] focus:border-[#2563EB] focus:bg-white focus:outline-none md:w-60"
          />
        </div>

        {push.supported && (
          <button
            type="button"
            disabled={push.busy}
            onClick={() => void handleTogglePush()}
            aria-label={push.subscribed ? "Disable wicket push alerts" : "Enable wicket push alerts"}
            title={push.subscribed ? "Wicket alerts ON — click to disable" : "Enable wicket push alerts"}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
              push.subscribed
                ? "border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]"
                : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#EFF6FF] hover:text-[#2563EB]"
            }`}
          >
            {push.subscribed ? (
              <Bell className="h-4 w-4" strokeWidth={2.25} />
            ) : (
              <BellOff className="h-4 w-4" strokeWidth={2} />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onRefreshMatches}
          aria-label="Refresh matches"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#EFF6FF] hover:text-[#2563EB] cursor-pointer"
        >
          <RefreshCw
            className={`h-4 w-4 ${matchesLoading ? "animate-spin" : ""}`}
            strokeWidth={2}
          />
        </button>

        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Open profile"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1D4ED8] text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer"
        >
          {userName.charAt(0).toUpperCase()}
        </button>
      </div>
    </header>
  );
}
