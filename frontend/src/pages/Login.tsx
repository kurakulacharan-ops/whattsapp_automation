import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate("/attendance");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        if (!err.response) {
          setError(
            "Could not reach the backend. Is it running, and is the dev proxy target correct?",
          );
        } else if (err.response.status === 401 || err.response.status === 403) {
          setError("Username, password, or API key is incorrect.");
        } else if (err.response.status === 502 || err.response.status === 503 || err.response.status === 504) {
          setError("The server is taking too long to respond. Please wait a moment and try again.");
        } else {
          setError(`Login failed (${err.response.status}). Please try again or contact support.`);
        }
      } else {
        setError("Something went wrong signing in.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="relative min-h-screen"
      style={{
        backgroundColor: "var(--color-surface)",
        backgroundImage: "url(/brand/login-bg.png)",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      {/* Sits on the artwork's right-hand third on wide screens, centered on small ones. */}
      <div className="flex min-h-screen items-center justify-center px-4 py-10 lg:justify-end lg:pr-[12vw]">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-[26rem] rounded-3xl border p-9"
          style={{
            borderColor: "rgb(255 255 255 / .9)",
            background: "rgb(255 255 255 / .92)",
            backdropFilter: "blur(14px)",
            boxShadow: "0 30px 70px -20px rgb(12 31 63 / .35), 0 2px 6px rgb(12 31 63 / .06)",
          }}
        >
          <img src="/brand/bigv-logo-tight.png" alt="bigV telecom" className="mb-7 h-16 w-auto" />

          <h1 className="text-2xl font-extrabold" style={{ color: "var(--color-ink)" }}>
            Welcome back
          </h1>
          <p className="mb-7 mt-1 text-sm" style={{ color: "var(--color-ink-muted)" }}>
            Sign in to review field attendance.
          </p>

          <label htmlFor="login-username" className="field-label">Username</label>
          <input
            id="login-username"
            autoFocus
            required
            minLength={3}
            maxLength={50}
            pattern="[A-Za-z0-9_.-]+"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="field mb-4 w-full !py-2.5"
          />

          <label htmlFor="login-password" className="field-label">Password</label>
          <div className="relative mb-5">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              maxLength={72}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field w-full !py-2.5 !pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="icon-btn absolute right-1.5 top-1/2 -translate-y-1/2"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>

          {error && (
            <p role="alert" className="mb-4 rounded-xl px-3 py-2 text-xs font-semibold" style={{ color: "var(--color-absent)", background: "var(--color-absent-bg)" }}>
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting} className="btn btn-primary w-full !py-2.5 !text-sm">
            {submitting && <Loader2 size={16} className="animate-spin" />}
            {submitting ? "Signing in…" : "Sign in"}
          </button>

          <p className="mt-7 text-center text-[11px]" style={{ color: "var(--color-ink-faint)" }}>
            Internal Operations Tool · WhatsApp Attendance Review Agent
            <br />© 2026 Big V Telecom
          </p>
        </form>
      </div>
    </div>
  );
}
