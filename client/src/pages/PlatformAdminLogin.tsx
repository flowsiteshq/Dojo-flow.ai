import { Link, useSearchParams } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { MasterDashboardLayout } from "@/components/MasterDashboardLayout";
export default function PlatformAdminLogin() {
  const [params] = useSearchParams();
  const next = params.get("next") || "/master";
  const login = trpc.platformAuth.login.useMutation({
    retry: false,
    onSuccess: () => {
      const to = new URL(
        /^\/(?:master|admin\/organizations)(?:[/?]|$)/.test(next) ? next : "/master",
        window.location.origin
      );
      window.location.replace(
        to.origin === window.location.origin && /^\/(master|admin\/organizations)(\/|$)/.test(to.pathname)
          ? to.href
          : "/master"
      );
    },
  });
  return (
    <MasterDashboardLayout login>
      <h1>Administrator sign-in</h1>
      <form
        className="gf-stack"
        onSubmit={e => {
          e.preventDefault();
          if (login.isPending) return;
          const data = new FormData(e.currentTarget);
          login.mutate({ email: String(data.get("email")), password: String(data.get("password")) });
        }}
      >
        <label>
          Work email
          <input autoComplete="username" type="email" name="email" required maxLength={320} />
        </label>
        <label>
          Password
          <input autoComplete="current-password" type="password" name="password" required maxLength={4096} />
        </label>
        {login.isError && (
          <p role="alert" className="gf-error">
            {login.error.data?.code === "TOO_MANY_REQUESTS"
              ? "Too many attempts. Wait 15 minutes."
              : "Unable to sign in. Check the account and its platform access."}
          </p>
        )}
        <button disabled={login.isPending} className="gf-btn gf-primary">
          {login.isPending ? "Signing in…" : "Sign in"}
        </button>
        <Link className="gf-more" to="/forgot-password">
          Forgot password?
        </Link>
      </form>
    </MasterDashboardLayout>
  );
}
