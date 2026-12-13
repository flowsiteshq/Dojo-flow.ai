import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { OwnerGoogleSignInButton } from "@/components/OwnerGoogleSignInButton";
import { Brand, signupPath, usePublicPage } from "./PublicFrame";

export function planQuery(params: URLSearchParams) {
  const id = Number(params.get("plan"));
  return Number.isSafeInteger(id) && id > 0 ? "?plan=" + id : "";
}

export function AccountFrame({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  usePublicPage(title);
  return (
    <main className="dfw dfw-account">
      <div className="dfw-account-sheet">
        <Brand />
        <div className="dfw-account-body">
          <h1>{title}</h1>
          {children}
        </div>
        <nav aria-label="Account policies">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms of use</Link>
        </nav>
      </div>
      <div className="dfw-account-photo" aria-hidden="true" />
    </main>
  );
}

function PasswordField({
  label,
  name,
  current = false,
}: {
  label: string;
  name: string;
  current?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={name}>{label}</label>
      <div className="dfw-password">
        <input
          id={name}
          name={name}
          type={visible ? "text" : "password"}
          required
          autoComplete={current ? "current-password" : "new-password"}
          minLength={current ? 1 : 8}
          maxLength={current ? 4096 : 72}
          aria-describedby={!current ? "password-help" : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
        >
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
    </div>
  );
}

type Mode = "login" | "register" | "forgot-password" | "reset-password";
const labels = {
  login: ["Welcome back", "Sign in"],
  register: ["Create your account", "Create account"],
  "forgot-password": ["Forgot your password?", "Request reset link"],
  "reset-password": ["Choose a new password", "Update password"],
};

function AccessForm({ mode }: { mode: Mode }) {
  const [params] = useSearchParams();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(
    params.get("error") === "google_auth_failed"
      ? "Google sign-in failed. Please try again."
      : ""
  );
  const [done, setDone] = useState(false);
  const [heading, submit] = labels[mode];
  const token = params.get("token") || "";
  const login = mode === "login";
  const register = mode === "register";
  const forgot = mode === "forgot-password";
  const reset = mode === "reset-password";
  const plan = planQuery(params);
  const signin = "/owner" + plan;
  const signup = signupPath + plan.replace("?", "&");
  const returnPath = useLocation().state?.from;
  const next = plan ? "/pricing" + plan :
    typeof returnPath==="string" && /^\/(?![\/\\])/.test(returnPath) && !returnPath.includes('\\')
      ? returnPath : "/dashboard/command-center";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") || "").trim();
    const password = String(data.get("password") || "");
    if ((register || reset) && password !== data.get("confirmation")) {
      setError("Passwords don’t match. Check both entries and try again.");
      document.getElementById("confirmation")?.focus();
      return;
    }
    if ((register || reset) && new TextEncoder().encode(password).length > 72) {
      setError(
        "Use a password of 72 bytes or fewer. Some characters count as several bytes."
      );
      return;
    }
    const body = reset
      ? { token, newPassword: password }
      : forgot
        ? { email }
        : register
          ? { email, password, name: String(data.get("name") || "").trim() }
          : { email, password };
    setPending(true);
    try {
      const response = await fetch("/api/auth/" + mode, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        referrerPolicy: "no-referrer",
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setError(
          typeof result.error === "string"
            ? result.error
            : "Couldn’t complete that request. Please try again."
        );
      } else if (forgot || reset) {
        setDone(true);
      } else {
        // Reload the signed-in app to avoid reusing a previous account's cached data.
        const needsSetup =
          register ||
          (result.user?.role === "owner" && result.organizationCount === 0);
        const chooseSchool =
          result.organizationCount === 0 || result.organizationCount > 1;
        window.location.replace(
          needsSetup
            ? "/owner/onboarding" + plan
            : chooseSchool
              ? "/select-organization" + plan
              : next
        );
        return;
      }
    } catch {
      setError("Couldn’t reach DojoFlow. Check your connection and try again.");
    }
    setPending(false);
  }

  if (reset && !/^[a-f0-9]{64}$/.test(token)) {
    return (
      <AccountFrame title="Request a new link">
        <p>
          This password reset link is missing or incomplete. Request a new one
          using your account email.
        </p>
        <Link className="dfw-btn" to="/forgot-password">
          Request reset link <ArrowRight size={17} />
        </Link>
      </AccountFrame>
    );
  }

  if (done) {
    return (
      <AccountFrame title={forgot ? "Check your inbox" : "Password updated"}>
        <p role="status">
          {forgot
            ? "If your account uses email sign-in, check your inbox and spam folder for a link. Links expire after one hour."
            : "You can sign in with your new password."}
        </p>
        <Link className="dfw-btn" to={signin}>
          Back to sign in <ArrowRight size={17} />
        </Link>
        {forgot && (
          <button
            type="button"
            className="dfw-text"
            onClick={() => setDone(false)}
          >
            Try another email
          </button>
        )}
      </AccountFrame>
    );
  }

  return (
    <AccountFrame title={heading}>
      {login && (
        <p>
          New to DojoFlow? <Link to={signup}>Create an owner account</Link>
        </p>
      )}
      {register && (
        <p>
          Already have an account? <Link to={signin}>Sign in</Link>
        </p>
      )}
      {forgot && (
        <p>
          Enter your account email to request a reset link. If you previously
          used an owner sign-in code, use this link to set a password.
        </p>
      )}
      {plan && (
        <p>
          Review the selected plan after signing in. No payment is taken here.
        </p>
      )}
      <form onSubmit={handleSubmit} aria-busy={pending}>
        {register && (
          <div>
            <label htmlFor="name">Your name</label>
            <input
              id="name"
              name="name"
              type="text"
              autoComplete="name"
              required
              pattern=".*\S.*"
              maxLength={128}
            />
          </div>
        )}
        {!reset && (
          <div>
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete={forgot ? "email" : "username"}
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={320}
            />
          </div>
        )}
        {!forgot && (
          <PasswordField
            name="password"
            label={reset ? "New password" : "Password"}
            current={login}
          />
        )}
        {(register || reset) && (
          <>
            <small id="password-help">Use at least 8 characters.</small>
            <PasswordField name="confirmation" label="Confirm password" />
          </>
        )}
        {register && (
          <label className="dfw-consent">
            <input name="terms" type="checkbox" required />
            <span>
              I agree to the{" "}
              <Link target="_blank" rel="noopener noreferrer" to="/terms">
                Terms of Use
              </Link>{" "}
              and have read the{" "}
              <Link target="_blank" rel="noopener noreferrer" to="/privacy">
                Privacy Policy
              </Link>
              .
            </span>
          </label>
        )}
        {login && (
          <Link className="dfw-recovery" to={"/forgot-password" + plan}>
            Forgot password?
          </Link>
        )}
        {error && (
          <p role="alert" className="dfw-error">
            {error}
          </p>
        )}
        <button className="dfw-btn" disabled={pending}>
          {pending ? "Please wait…" : submit}
          <ArrowRight size={17} />
        </button>
      </form>
      {login && import.meta.env.VITE_GOOGLE_CLIENT_ID && (
        <OwnerGoogleSignInButton
          onError={setError}
          onSuccess={() =>
            window.location.replace("/select-organization" + plan)
          }
        />
      )}
      {login && (
        <nav className="dfw-other" aria-label="Other sign-in options">
          <Link to="/staff/login">Staff sign in</Link>
          <Link to="/student-login">Student sign in</Link>
        </nav>
      )}
      {reset && <Link to="/forgot-password">Request a new link</Link>}
      {(forgot || reset) && <Link to={signin}>Back to sign in</Link>}
    </AccountFrame>
  );
}

export default function AccountAccess({
  recovery,
}: {
  recovery?: "forgot-password" | "reset-password";
}) {
  const [params] = useSearchParams();
  const mode =
    recovery ?? (params.get("mode") === "signup" ? "register" : "login");
  return (
    <AccessForm key={mode + ":" + (params.get("token") || "")} mode={mode} />
  );
}
