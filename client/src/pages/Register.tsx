import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Eye, EyeOff, ArrowLeft, Info } from "lucide-react";

function GoogleIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export default function Register() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setNotice(null);
    if (username.trim().length < 3) {
      setError("Username must be at least 3 characters.");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setError(null);
    setNotice("UI preview ready — backend registration will connect to this form next.");
  };

  const handleGoogleClick = () => {
    setError(null);
    setNotice("Not implemented yet.");
  };

  return (
    <main className="min-h-screen w-full bg-[#F3F4F6] grid grid-cols-1 lg:grid-cols-[55%_45%]">
      <div className="relative flex flex-col items-center justify-center px-4 py-10 sm:px-8 lg:px-10 bg-white border-r border-[#E5E7EB]">
        <Link
          to="/"
          className="hidden lg:inline-flex absolute top-7 left-7 z-20 items-center gap-2 rounded-xl bg-white border border-[#E5E7EB] px-4 py-2 text-sm font-semibold text-[#111827] shadow-sm hover:bg-[#111827] hover:text-white hover:border-[#111827] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2.5} />
          Back to Home
        </Link>
        <Link
          to="/"
          className="lg:hidden self-start mb-6 inline-flex items-center gap-2 rounded-md border border-[#E5E7EB] px-3.5 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F3F4F6] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Home
        </Link>
        <div
          className="lg:hidden w-full max-w-md mb-12 rounded-2xl border border-[#E5E7EB] bg-[#F0F6FF] px-4 py-5 flex items-center justify-center overflow-hidden shadow-sm"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(17,24,39,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(17,24,39,0.05) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
        >
          <img
            src="/register-hero.png"
            alt="Join the Krikbuzz cricket community"
            className="h-44 w-auto object-contain drop-shadow-[0_10px_18px_rgba(17,24,39,0.16)]"
          />
        </div>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="relative w-full max-w-xl"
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
                Register
              </h1>
              <p className="mt-1 text-sm text-[#4B5563]">
                Create your account to predict overs &amp; join live match chat.
              </p>
            </div>
            {error && (
              <div
                role="alert"
                className="mb-3 rounded-md bg-[#FEF2F2] border-l-4 border-[#EF4444] px-4 py-2.5 text-sm font-medium text-[#7F1D1D]"
              >
                {error}
              </div>
            )}
            {notice && (
              <div
                role="status"
                className="mb-3 rounded-md bg-[#EFF6FF] border-l-4 border-[#3B82F6] px-4 py-2.5 text-xs font-medium text-[#1E3A8A] flex items-start gap-2"
              >
                <Info className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={2} />
                <span>{notice}</span>
              </div>
            )}
            <button
              type="button"
              onClick={handleGoogleClick}
              className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] shadow-sm inline-flex items-center justify-center gap-3 hover:border-[#CBD5E1] hover:bg-[#F9FAFB] transition-colors cursor-pointer"
            >
              <GoogleIcon />
              Continue with Google
            </button>
            <div className="my-4 flex items-center gap-3">
              <span className="h-px flex-1 bg-[#E5E7EB]" />
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#6B7280]">
                or
              </span>
              <span className="h-px flex-1 bg-[#E5E7EB]" />
            </div>
            <form onSubmit={handleSubmit} className="space-y-3" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="register-username"
                    className="block text-sm font-semibold text-[#111827] mb-1"
                  >
                    Username
                  </label>
                  <input
                    id="register-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="virat18"
                    className="min-h-11 w-full rounded-xl bg-[#F3F4F6] border border-transparent px-4 py-2.5 text-sm text-[#111827] placeholder:text-[#6B7280] outline-none transition-colors focus:bg-white focus:border-[#3B82F6]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="register-email"
                    className="block text-sm font-semibold text-[#111827] mb-1"
                  >
                    Email
                  </label>
                  <input
                    id="register-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="min-h-11 w-full rounded-xl bg-[#F3F4F6] border border-transparent px-4 py-2.5 text-sm text-[#111827] placeholder:text-[#6B7280] outline-none transition-colors focus:bg-white focus:border-[#3B82F6]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="register-password"
                    className="block text-sm font-semibold text-[#111827] mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="register-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a password"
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
                <div>
                  <label
                    htmlFor="register-confirm-password"
                    className="block text-sm font-semibold text-[#111827] mb-1"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="register-confirm-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="min-h-11 w-full rounded-xl bg-[#F3F4F6] border border-transparent px-4 py-2.5 text-sm text-[#111827] placeholder:text-[#6B7280] outline-none transition-colors focus:bg-white focus:border-[#3B82F6]"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="min-h-11 w-full rounded-xl bg-[#3B82F6] text-white text-sm sm:text-base font-semibold tracking-tight shadow-sm hover:bg-[#2563EB] hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer mt-1"
              >
                Create Account
              </button>
            </form>
            <p className="mt-4 text-center text-xs font-medium text-[#4B5563]">
              Already have an account?{" "}
              <Link
                to="/login"
                className="font-bold text-[#111827] underline underline-offset-4 hover:text-[#3B82F6]"
              >
                Login
              </Link>
            </p>
          </div>
        </motion.div>
      </div>
      <div className="relative hidden lg:flex flex-col justify-between bg-[#F0F6FF] overflow-hidden min-h-screen p-8 xl:p-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(17,24,39,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(17,24,39,0.05) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -top-20 -left-20 h-64 w-64 rounded-3xl bg-[#3B82F6]/15 -rotate-12" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-3xl bg-[#10B981]/15 rotate-6" />
        <div aria-hidden="true" className="pointer-events-none absolute top-1/2 -left-8 h-28 w-14 rounded-r-xl bg-[#F59E0B]" />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="relative z-10 my-auto py-4 flex items-center justify-center"
        >
          <img
            src="/register-hero.png"
            alt="Join the Krikbuzz cricket community"
            className="w-full max-w-[560px] h-auto max-h-[62vh] object-contain select-none drop-shadow-[0_20px_32px_rgba(17,24,39,0.18)]"
          />
        </motion.div>
        <div className="relative z-10 flex items-end justify-between gap-6">
          <div>
            <h2 className="text-2xl xl:text-3xl font-extrabold tracking-tight text-[#111827] leading-tight">
              Predict. Chat. Compete.
            </h2>
            <p className="mt-1.5 text-sm text-[#4B5563] max-w-sm">
              Follow every live delivery, lock over predictions, and climb the fan leaderboard.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 pb-1" aria-hidden="true">
            <span className="h-2 w-8 rounded-full bg-[#3B82F6]" />
            <span className="h-2 w-4 rounded-full bg-[#10B981]" />
            <span className="h-2 w-4 rounded-full bg-[#F59E0B]" />
          </div>
        </div>
      </div>
    </main>
  );
}
