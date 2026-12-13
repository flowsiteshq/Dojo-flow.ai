import { Link, useLocation, useNavigate } from "react-router-dom";
const pages = [
  ["/master", "Overview"],
  ["/master/schools", "Schools"],
  ["/master/analytics", "Analytics"],
  ["/master/ai-usage", "AI credits"],
  ["/master/billing", "Billing"],
  ["/master/support", "Account flags"],
  ["/master/settings", "Settings"],
];
export function MasterDashboardSidebar() {
  const { pathname } = useLocation(),
    go = useNavigate();
  const selected =
    pages.find(([path]) => pathname === path || (path !== "/master" && pathname.startsWith(path + "/")))?.[0] ||
    "/master/schools";
  return (
    <nav aria-label="Platform sections" className="pf-nav">
      <select aria-label="Platform section" value={selected} onChange={e => go(e.target.value)}>
        {pages.map(([to, label]) => (
          <option key={to} value={to}>
            {label}
          </option>
        ))}
      </select>
      {pages.map(([to, label]) => (
        <Link key={to} to={to} aria-current={selected === to ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
