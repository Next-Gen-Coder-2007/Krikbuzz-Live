import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { Menu, ShieldCheck } from "lucide-react";
import { api, getApiErrorMessage } from "../../api/client.ts";
import { clearClientTokenCookie } from "../../utils/authCookie.ts";
import { useMessage } from "../../context/MessageContext.tsx";
import Loader from "../Loader.tsx";
import AdminSidebar from "./AdminSidebar.tsx";
import { ADMIN_NAV_ITEMS } from "./adminNav.ts";

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
}

interface AdminLayoutProps {
  children: (user: AdminUser) => ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const warnedRef = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { showError, showSuccess, showWarning } = useMessage();

  useEffect(() => {
    let active = true;
    const verifyAdmin = async () => {
      try {
        // /auth/me queries MongoDB live, avoiding a redundant parallel /api/admin call
        const { data } = await api.get<{ user: AdminUser }>("/auth/me");
        if (!active) return;
        if (data.user.role !== "admin") {
          if (!warnedRef.current) {
            warnedRef.current = true;
            showError("Admin access required.");
          }
          navigate("/dashboard", { replace: true });
          return;
        }
        setUser(data.user);
      } catch (err) {
        if (!active) return;
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (!warnedRef.current) {
          warnedRef.current = true;
          if (status === 403) {
            showError("Admin access required.");
          } else {
            showWarning("Please login first.");
          }
        }
        navigate(status === 403 ? "/dashboard" : "/login", { replace: true });
      } finally {
        if (active) setLoading(false);
      }
    };
    void verifyAdmin();
    return () => {
      active = false;
    };
  }, [navigate, showError, showWarning]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await api.post("/auth/logout");
      clearClientTokenCookie();
      showSuccess("Logged out successfully.");
      navigate("/login", { replace: true });
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to logout."));
    } finally {
      setLoggingOut(false);
    }
  };

  if (loading) {
    return <Loader fullScreen size="lg" text="Verifying admin access..." />;
  }

  if (!user) return null;

  const activeItem =
    ADMIN_NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) ?? ADMIN_NAV_ITEMS[0]!;

  return (
    <div className="min-h-screen w-full bg-[#F8FAFC] flex">
      <AdminSidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onLogout={handleLogout}
        loggingOut={loggingOut}
        userName={user.name}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex lg:hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#111827] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <Menu className="h-5 w-5" strokeWidth={2} />
            </button>
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#111827] truncate">
              {activeItem.label}
            </h1>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] px-3 py-1 text-xs font-bold text-[#1D4ED8] shrink-0">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.25} />
            <span className="hidden sm:inline">{user.name}</span>
            <span className="sm:hidden">Admin</span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children(user)}</main>
      </div>
    </div>
  );
}
