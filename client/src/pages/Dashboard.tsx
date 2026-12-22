import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogOut, ShieldCheck } from "lucide-react";
import { api, getApiErrorMessage } from "../api/client.ts";
import { useMessage } from "../context/MessageContext.tsx";
import Loader from "../components/Loader.tsx";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
}

export default function Dashboard() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const warnedRef = useRef(false);
  const navigate = useNavigate();
  const { showError, showSuccess, showWarning } = useMessage();

  useEffect(() => {
    let active = true;
    api
      .get<{ user: AuthUser }>("/auth/me")
      .then(({ data }) => {
        if (active) setUser(data.user);
      })
      .catch(() => {
        if (active) {
          if (!warnedRef.current) {
            warnedRef.current = true;
            showWarning("Please login first.");
          }
          navigate("/login", { replace: true });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [navigate, showWarning]);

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
    <main className="min-h-screen w-full bg-white flex flex-col items-center justify-center gap-6 px-4">
      <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#111827] text-center">
        {user.name}
      </h1>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {user.role === "admin" && (
          <Link
            to="/admin"
            className="min-h-11 px-6 rounded-xl bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#2563EB] transition-colors"
          >
            <ShieldCheck className="h-4 w-4" strokeWidth={2} />
            Admin
          </Link>
        )}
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
