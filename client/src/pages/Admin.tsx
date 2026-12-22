import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, LogOut, ShieldCheck } from "lucide-react";
import { api, getApiErrorMessage } from "../api/client.ts";
import { useMessage } from "../context/MessageContext.tsx";
import Loader from "../components/Loader.tsx";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
}

export default function Admin() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const warnedRef = useRef(false);
  const navigate = useNavigate();
  const { showError, showSuccess, showWarning } = useMessage();

  useEffect(() => {
    let active = true;
    const verifyAdmin = async () => {
      try {
        const [{ data }] = await Promise.all([
          api.get<{ user: AuthUser }>("/auth/me"),
          api.get("/admin"),
        ]);
        if (active) setUser(data.user);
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
      showSuccess("Logged out successfully.");
      navigate("/login", { replace: true });
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to logout."));
    } finally {
      setLoggingOut(false);
    }
  };

  if (loading) {
    return <Loader fullScreen size="lg" text="Loading..." />;
  }

  if (!user) return null;

  return (
    <main className="min-h-screen w-full bg-[#F8FAFC] flex flex-col items-center justify-center gap-6 px-4">
      <span className="inline-flex items-center gap-2 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] px-3.5 py-1.5 text-xs font-bold uppercase tracking-widest text-[#1D4ED8]">
        <ShieldCheck className="h-4 w-4" strokeWidth={2} />
        Admin Panel
      </span>
      <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#111827] text-center">
        {user.name}
      </h1>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/dashboard"
          className="min-h-11 px-5 rounded-xl bg-white border border-[#E5E7EB] text-[#111827] text-sm font-semibold inline-flex items-center gap-2 hover:border-[#111827] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Dashboard
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="min-h-11 px-6 rounded-xl bg-[#111827] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#3B82F6] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <LogOut className="h-4 w-4" strokeWidth={2} />
          {loggingOut ? "Logging out..." : "Logout"}
        </button>
      </div>
    </main>
  );
}
