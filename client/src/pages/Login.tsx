import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Eye, EyeOff, ArrowLeft, ShieldCheck, User as UserIcon } from "lucide-react";
import { useMessage } from "../context/MessageContext.tsx";
import { api, getApiErrorMessage } from "../api/client.ts";
import { setClientTokenCookie } from "../utils/authCookie.ts";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [demoLoadingRole, setDemoLoadingRole] = useState<"fan" | "admin" | null>(null);
  const [showAdminKeyPrompt, setShowAdminKeyPrompt] = useState(false);
  const [adminDemoKey, setAdminDemoKey] = useState("");
  const navigate = useNavigate();
  const { showError, showSuccess, showInfo } = useMessage();

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim() || !email.includes("@")) {
      showError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      showError("Password must be at least 6 characters.");
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post<{ token: string; user: { name: string } }>("/auth/login", {
        email: email.trim(),
        password,
      });
      setClientTokenCookie(data.token);
      showSuccess(`Welcome back, ${data.user.name}!`);
      navigate("/dashboard");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to sign in."));
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (role: "fan" | "admin", adminKey?: string) => {
    if (demoLoadingRole) return;
    if (role === "admin" && !showAdminKeyPrompt) {
      setShowAdminKeyPrompt(true);
      return;
    }
    setDemoLoadingRole(role);
    try {
      const { data } = await api.post<{
        token: string;
        user: { name: string; role: "fan" | "admin" };
      }>("/auth/demo", role === "admin" ? { role, adminKey: adminKey?.trim() || undefined } : { role });
      setClientTokenCookie(data.token);
      setShowAdminKeyPrompt(false);
      setAdminDemoKey("");
      showSuccess(`Signed in as ${data.user.name}!`);
      navigate(data.user.role === "admin" ? "/admin" : "/dashboard");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to sign in to demo account."));
    } finally {
      setDemoLoadingRole(null);
    }
  };

  return (
    <main className="min-h-screen lg:h-screen lg:overflow-hidden w-full bg-[#F3F4F6] grid grid-cols-1 lg:grid-cols-2">
      <div className="relative hidden lg:flex flex-col justify-between bg-[#F0F6FF] border-r border-[#E5E7EB] overflow-hidden h-full min-h-0 p-7 xl:p-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(17,24,39,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(17,24,39,0.05) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-20 h-64 w-64 rounded-3xl bg-[#3B82F6]/15 rotate-12" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-3xl bg-[#10B981]/15 -rotate-6" />
        <div aria-hidden="true" className="pointer-events-none absolute top-1/2 -right-8 h-28 w-14 rounded-l-xl bg-[#F59E0B]" />
        <div className="relative z-10 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-xl bg-white border border-[#E5E7EB] px-4 py-2 text-sm font-semibold text-[#111827] shadow-sm hover:bg-[#111827] hover:text-white hover:border-[#111827] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2.5} />
            Back to Home
          </Link>
        </div>
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="relative z-10 min-h-0 flex-1 py-4 flex items-center justify-center"
        >
          <img
            src="/login-hero.png"
            alt="Krikbuzz Live cricket celebration"
            className="max-h-full max-w-[460px] w-full h-auto object-contain select-none drop-shadow-[0_20px_32px_rgba(17,24,39,0.18)]"
          />
        </motion.div>
        <div className="relative z-10 flex items-end justify-between gap-6">
          <div>
            <h2 className="text-2xl xl:text-3xl font-extrabold tracking-tight text-[#111827] leading-tight">
              Every ball. Every cheer.
            </h2>
            <p className="mt-1.5 text-sm text-[#4B5563] max-w-sm">
              Predict upcoming overs, climb live leaderboards, and chat with fans in real time.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 pb-1" aria-hidden="true">
            <span className="h-2 w-8 rounded-full bg-[#3B82F6]" />
            <span className="h-2 w-4 rounded-full bg-[#10B981]" />
            <span className="h-2 w-4 rounded-full bg-[#F59E0B]" />
          </div>
        </div>
      </div>
      <div className="relative flex flex-col items-center justify-center px-4 py-10 sm:px-8 lg:px-12 lg:py-6 bg-white lg:overflow-y-auto">
        <Link
          to="/"
          className="lg:hidden self-start mb-6 inline-flex items-center gap-2 rounded-md border border-[#E5E7EB] px-3.5 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Home
        </Link>
        <div
          className="lg:hidden w-full max-w-md mb-12 rounded-2xl border border-[#E5E7EB] bg-[#F0F6FF] px-6 py-5 flex items-center justify-center overflow-hidden shadow-sm"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(17,24,39,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(17,24,39,0.05) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
        >
          <img
            src="/login-hero.png"
            alt="Krikbuzz Live cricket celebration"
            className="h-44 w-auto object-contain drop-shadow-[0_10px_18px_rgba(17,24,39,0.16)]"
          />
        </div>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="relative w-full max-w-md"
        >
          <div className="relative rounded-2xl border border-[#E5E7EB] bg-white px-6 sm:px-8 pt-14 pb-6 shadow-[0_20px_50px_-12px_rgba(17,24,39,0.12)]">
            <div className="absolute -top-11 left-1/2 -translate-x-1/2 flex items-center justify-center">
              <div className="h-22 w-22 rounded-full border border-[#E5E7EB] bg-white shadow-lg overflow-hidden flex items-center justify-center p-1">
                <img
                  src="/logo.png"
                  alt="Krikbuzz Live logo"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
            <div className="text-center mb-5">
              <h1 className="text-3xl font-extrabold tracking-tight text-[#111827]">
                Login
              </h1>
              <p className="mt-1 text-sm text-[#4B5563]">
                Sign in to Krikbuzz Live to join match rooms &amp; predictions.
              </p>
            </div>
            <div className="space-y-2">
              <p className="text-center text-[11px] font-bold uppercase tracking-[0.14em] text-[#6B7280]">
                Quick Demo Access
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={demoLoadingRole !== null || loading}
                  onClick={() => void handleDemoLogin("fan")}
                  className="min-h-11 w-full rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2.5 text-sm font-bold text-[#1D4ED8] inline-flex items-center justify-center gap-2 hover:bg-[#DBEAFE] transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <UserIcon className="h-4 w-4" strokeWidth={2.25} />
                  {demoLoadingRole === "fan" ? "Signing in..." : "Fan Demo"}
                </button>
                <button
                  type="button"
                  disabled={demoLoadingRole !== null || loading}
                  onClick={() => void handleDemoLogin("admin")}
                  className="min-h-11 w-full rounded-xl border border-[#111827] bg-[#111827] px-3 py-2.5 text-sm font-bold text-white inline-flex items-center justify-center gap-2 hover:bg-[#1F2937] transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" strokeWidth={2.25} />
                  {demoLoadingRole === "admin" ? "Signing in..." : "Admin Demo"}
                </button>
              </div>
              {showAdminKeyPrompt && (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 space-y-2">
                  <label htmlFor="admin-demo-key" className="block text-[11px] font-bold uppercase tracking-wider text-[#374151]">
                    Evaluator Admin Access Key
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="admin-demo-key"
                      type="password"
                      value={adminDemoKey}
                      onChange={(e) => setAdminDemoKey(e.target.value)}
                      placeholder="Enter access key"
                      className="min-h-9 flex-1 rounded-lg border border-[#D1D5DB] bg-white px-3 text-xs text-[#111827] outline-none focus:border-[#111827]"
                    />
                    <button
                      type="button"
                      disabled={demoLoadingRole !== null}
                      onClick={() => void handleDemoLogin("admin", adminDemoKey)}
                      className="min-h-9 rounded-lg bg-[#111827] px-3 text-xs font-bold text-white hover:bg-[#1F2937] disabled:opacity-60 cursor-pointer"
                    >
                      Continue
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="my-4 flex items-center gap-3">
              <span className="h-px flex-1 bg-[#E5E7EB]" />
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#6B7280]">
                or
              </span>
              <span className="h-px flex-1 bg-[#E5E7EB]" />
            </div>
            <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-semibold text-[#111827] mb-1"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="min-h-11 w-full rounded-xl bg-[#F3F4F6] border border-transparent px-4 py-2.5 text-sm text-[#111827] placeholder:text-[#6B7280] outline-none transition-colors focus:bg-white focus:border-[#3B82F6]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="login-password"
                    className="text-sm font-semibold text-[#111827]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      showInfo("Password reset flow will connect to the backend API.")
                    }
                    className="text-xs font-semibold text-[#3B82F6] hover:text-[#1D4ED8] cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="min-h-11 w-full rounded-xl bg-[#F3F4F6] border border-transparent pl-4 pr-11 py-2.5 text-sm text-[#111827] placeholder:text-[#6B7280] outline-none transition-colors focus:bg-white focus:border-[#3B82F6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-md flex items-center justify-center text-[#6B7280] hover:text-[#111827] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={2} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={2} />
                    )}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-11 w-full rounded-xl bg-[#3B82F6] text-white text-sm sm:text-base font-semibold tracking-tight shadow-sm hover:bg-[#2563EB] hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:scale-100"
              >
                {loading ? "Signing in..." : "Login"}
              </button>
            </form>
            <p className="mt-5 text-center text-xs font-medium text-[#4B5563]">
              Don&apos;t have an account?{" "}
              <Link
                to="/register"
                className="font-bold text-[#111827] underline underline-offset-4 hover:text-[#3B82F6]"
              >
                Register
              </Link>
            </p>
          </div>
        </motion.div>
      </div>
    </main>
  );
}
