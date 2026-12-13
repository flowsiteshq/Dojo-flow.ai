import { useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { LogOut, ShieldCheck } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { MasterDashboardSidebar } from "./MasterDashboardSidebar";
import { trpc } from "@/lib/trpc";
import "./GrowthWorkspace.css";
import "./PlatformAdmin.css";
export function MasterDashboardLayout({
  children,
  title = "Platform",
  login = false,
}: {
  children: ReactNode;
  title?: string;
  login?: boolean;
}) {
  const { theme } = useTheme(),
    { pathname, search } = useLocation();
  const me = trpc.auth.me.useQuery(undefined, { retry: false, refetchOnMount: "always", refetchOnWindowFocus: true });
  const logout = trpc.platformAuth.logout.useMutation({ onSuccess: () => window.location.replace("/admin") });
  const [menu, setMenu] = useState(false);
  const valid = me.data?.globalRole === "platform_admin";
  const access = (
    <main className="gf gf-public" data-growth={theme}>
      <div className="gf-card gf-paper">
        <div className="gf-brand">
          <ShieldCheck size={20} /> DojoFlow · Platform
        </div>
        {me.isError ? (
          <>
            <p role="alert">Could not verify your access.</p>
            <button className="gf-btn" onClick={() => me.refetch()}>
              Retry
            </button>
          </>
        ) : me.isLoading || me.isFetchedAfterMount === false ? (
          <p role="status">Checking access…</p>
        ) : login ? (
          children
        ) : (
          <>
            <h1>Administrator access required</h1>
            <p>Use an authorized platform account to view school records.</p>
            <Link className="gf-btn gf-primary" to={"/admin?next=" + encodeURIComponent(pathname + search)}>
              Administrator sign-in
            </Link>
          </>
        )}
        <Link className="gf-more" to="/">
          Return home
        </Link>
      </div>
    </main>
  );
  if (!valid || me.isError || me.isFetchedAfterMount === false) return access;
  if (login)
    return (
      <main className="gf gf-public" data-growth={theme}>
        <div className="gf-card gf-paper">
          <h1>Platform administration</h1>
          <p>Signed in as {me.data?.email || me.data?.name}</p>
          <Link className="gf-btn gf-primary" to="/master">
            Open platform
          </Link>
          <button disabled={logout.isPending} onClick={() => logout.mutate()} className="gf-btn">
            Sign out
          </button>
          {logout.isError && <p role="alert">Sign-out failed. Please try again.</p>}
        </div>
      </main>
    );
  return (
    <main className="gf pf" data-growth={theme}>
      <div className="gf-inner">
        <header className="gf-between">
          <Link className="gf-brand" to="/master">
            <span className="gf-brand-icon">
              <ShieldCheck size={21} />
            </span>
            DojoFlow · Platform
          </Link>
          <button className="gf-btn" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            Account
          </button>
        </header>
        {menu && (
          <div className="gf-card">
            <div className="gf-between">
              <b>{me.data?.name || me.data?.email || "Administrator"}</b>
              <button className="gf-btn" disabled={logout.isPending} onClick={() => logout.mutate()}>
                <LogOut size={16} />
                Sign out
              </button>
            </div>
            {logout.isError && <p role="alert">Sign-out failed. Please try again.</p>}
          </div>
        )}
        <MasterDashboardSidebar />
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}
export default MasterDashboardLayout;
