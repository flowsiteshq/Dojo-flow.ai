import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import { trpc } from "@/lib/trpc";
import "./SchoolWorkspace.css";

export default function StaffAuth({ locationSlug }: { locationSlug?: string }) {
  const [visible, setVisible] = useState(false),
    [error, setError] = useState("");
  const signIn = trpc.staffAuth.login.useMutation();
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (signIn.isPending) return;
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      const result = await signIn.mutateAsync({
        locationSlug,
        email: String(form.get("email")).trim(),
        password: String(form.get("password")),
      });
      window.location.replace(
        result.organizations.length > 1 ? "/select-organization" : "/kai"
      );
    } catch {
      setError(
        "Could not sign in. Check your staff email, password and school access."
      );
    }
  };
  return (
    <main
      data-school-theme="light"
      className="school-space"
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: 18,
      }}
    >
      <section
        className="school-panel school-dialog"
        style={{ width: "min(100%,440px)", padding: "clamp(22px,5vw,38px)" }}
      >
        <img width={129} height={43} src="/logo-dark.png" alt="DojoFlow" />
        <div className="school-head">
          <div>
            <h1 style={{ fontSize: 30 }}>Staff sign in</h1>
            <p>
              {locationSlug
                ? "Use your school account. This kiosk session lasts 15 minutes. Sign out before leaving."
                : "Use the staff account linked to your school."}
            </p>
          </div>
        </div>
        <form onSubmit={submit} style={{ marginTop: 4 }}>
          <label>
            Staff email
            <input
              type="email"
              name="email"
              autoComplete="username"
              maxLength={320}
              required
            />
          </label>
          <label>
            Password
            <div style={{ position: "relative" }}>
              <input
                name="password"
                autoComplete="current-password"
                type={visible ? "text" : "password"}
                style={{ paddingRight: 45 }}
                maxLength={1024}
                required
              />
              <button
                style={{ position: "absolute", right: 4, top: 2 }}
                className="school-icon"
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {error && (
            <p className="school-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="school-btn primary"
            disabled={signIn.isPending}
          >
            {signIn.isPending ? "Signing in…" : "Sign in"}
            <ArrowRight size={16} />
          </button>
        </form>
        <div className="school-foot">
          <Link
            to={
              locationSlug
                ? "/kiosk/" + encodeURIComponent(locationSlug)
                : "/login"
            }
            className="school-contact"
          >
            {locationSlug ? "Back to kiosk" : "Other sign-in options"}
          </Link>
        </div>
      </section>
    </main>
  );
}
