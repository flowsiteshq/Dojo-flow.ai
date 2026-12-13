import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Mail, CheckCircle2 } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import "./member.css";

export const destinations = [
  "dashboard",
  "schedule",
  "belt-tests",
  "payments",
  "messages",
  "profile",
  "settings",
] as const;
export type Destination = (typeof destinations)[number];

export function clearLegacy() {
  try {
    for (const key of ["student_logged_in", "student_session", "student_id", "student_email", "student_name"])
      localStorage.removeItem(key);
  } catch {}
}

export function useForgetMember() {
  const qc = useQueryClient();
  return () => {
    clearLegacy();
    const queryKey = getQueryKey(trpc.studentAuth);
    void qc.cancelQueries({ queryKey });
    qc.removeQueries({ queryKey });
  };
}

export function PasswordField({
  label,
  value,
  set,
  next = false,
  visibleControl = true,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  next?: boolean;
  visibleControl?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <label className="mp-field">
      <span>{label}</span>
      <span className="mp-password">
        <input
          type={shown ? "text" : "password"}
          autoComplete={next ? "new-password" : "current-password"}
          value={value}
          required
          minLength={next ? 10 : 1}
          maxLength={next ? 72 : 256}
          onChange={e => set(e.target.value)}
        />
        {visibleControl && (
          <button
            type="button"
            aria-label={shown ? "Hide password" : "Show password"}
            aria-pressed={shown}
            onClick={() => setShown(s => !s)}
          >
            {shown ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </span>
    </label>
  );
}
export function accessError(err: any) {
  switch (err?.data?.code) {
    case "PRECONDITION_FAILED":
    case "TOO_MANY_REQUESTS":
    case "UNAUTHORIZED":
      return err.message;
    case "BAD_REQUEST":
      return String(err.message).startsWith("[") ? "Please check the highlighted fields." : err.message;
    default:
      return "We couldn't complete that request. Check your connection or contact your school.";
  }
}

const copy = {
  login: ["Student sign in", "View your schedule, rank progress and school messages.", "Sign in"],
  activate: [
    "Activate your account",
    "Enter the email your school has on your student record. New to the school? Ask the front desk to enroll you first.",
    "Email activation link",
  ],
  recover: ["Reset your password", "Use the email linked to your student account.", "Email reset link"],
  reset: [
    "Choose a password",
    "Use at least 10 characters. A longer, unique passphrase is best.",
    "Save password",
  ],
} as const;

export default function MemberEntry({ mode }: { mode: keyof typeof copy }) {
  const navigate = useNavigate(),
    location = useLocation(),
    forget = useForgetMember(),
    { theme } = useTheme();
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [repeat, setRepeat] = useState("");
  const [error, setError] = useState(""),
    [done, setDone] = useState(false);
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("token") || "");
  const login = trpc.studentAuth.login.useMutation(),
    request = trpc.studentAuth.requestPasswordReset.useMutation(),
    reset = trpc.studentAuth.resetPassword.useMutation();
  const pending = login.isPending || request.isPending || reset.isPending;
  const back = location.state as { destination?: Destination; subject?: string } | null;
  const destination =
    back?.destination && destinations.includes(back.destination) ? back.destination : "dashboard";
  const next =
    "/student-" +
    destination +
    (destination === "messages" && typeof back?.subject === "string"
      ? "?subject=" + encodeURIComponent(back.subject.slice(0, 150))
      : "");
  const [title, help, cta] = copy[mode];
  useEffect(() => {
    clearLegacy();
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError("");
    if (mode === "reset" && password !== repeat) {
      setError("The passwords don't match.");
      return;
    }
    try {
      if (mode === "login") {
        await login.mutateAsync({ email: email.trim(), password });
        forget();
        navigate(next, { replace: true });
        return;
      }
      if (mode === "reset") {
        await reset.mutateAsync({ token, newPassword: password });
        forget();
        setPassword("");
        setRepeat("");
        window.history.replaceState(window.history.state, "", location.pathname);
      } else await request.mutateAsync({ email: email.trim() });
      setDone(true);
    } catch (e) {
      setError(accessError(e));
    }
  };
  return (
    <main className="mp-root mp-entry" data-mp-theme={theme}>
      <section className="mp-auth-box">
        <div className="mp-auth-form">
          <Link className="mp-logo" to="/">
            <img src={theme === "light" ? "/dojoflow-logo-light.png" : "/logo-light.png"} alt="DojoFlow" />
          </Link>
          {done ? (
            <div role="status" className="mp-done">
              {mode === "reset" ? <CheckCircle2 size={35} /> : <Mail size={35} />}
              <h1>{mode === "reset" ? "Password saved" : "Check your email"}</h1>
              <p>
                {mode === "reset"
                  ? "Sign in using your new password."
                  : "If this address matches one eligible student account, you'll receive a private link valid for 20 minutes. For shared family emails, contact your school."}
              </p>
              <Link className="mp-primary" to="/student-login">
                Return to sign in <ArrowRight size={17} />
              </Link>
            </div>
          ) : (
            <>
              <h1>{title}</h1>
              <p>{help}</p>
              {mode === "reset" && !token ? (
                <div className="mp-stack">
                  <p role="alert">Open the private link in your latest email.</p>
                  <Link className="mp-primary" to="/student-forgot-password">
                    Request a new link
                  </Link>
                </div>
              ) : (
                <form className="mp-stack" onSubmit={submit}>
                  {mode !== "reset" && (
                    <label className="mp-field">
                      Email address
                      <input
                        type="email"
                        autoCapitalize="none"
                        autoComplete="username"
                        required
                        placeholder="you@example.com"
                        maxLength={320}
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                      />
                    </label>
                  )}
                  {(mode === "login" || mode === "reset") && (
                    <PasswordField
                      label={mode === "reset" ? "New password" : "Password"}
                      value={password}
                      set={setPassword}
                      next={mode === "reset"}
                    />
                  )}
                  {mode === "reset" && (
                    <PasswordField
                      label="Confirm new password"
                      value={repeat}
                      set={setRepeat}
                      next
                      visibleControl={false}
                    />
                  )}
                  {mode === "login" && (
                    <Link className="mp-link" to="/student-forgot-password">
                      Forgot password?
                    </Link>
                  )}
                  {error && (
                    <p role="alert" className="mp-error">
                      {error}
                    </p>
                  )}
                  <button className="mp-primary" disabled={pending}>
                    {pending ? "Please wait…" : cta}
                    <ArrowRight size={17} />
                  </button>
                </form>
              )}
              {mode === "login" ? (
                <p className="mp-foot">
                  First visit?{" "}
                  <Link className="mp-link" to="/student-register">
                    Activate your account
                  </Link>
                </p>
              ) : (
                <Link className="mp-link mp-foot" to="/student-login">
                  <ArrowLeft size={15} /> Back to sign in
                </Link>
              )}
            </>
          )}
        </div>
        <div className="mp-auth-photo" aria-hidden="true" />
      </section>
    </main>
  );
}
