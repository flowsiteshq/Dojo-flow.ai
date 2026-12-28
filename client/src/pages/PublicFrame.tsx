import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ArrowRight, Menu, Printer, X } from "lucide-react";
import "./PublicExperience.css";

export const signupPath = "/owner?mode=signup";
const links = [
  ["/schools", "Martial arts"],
  ["/fitness", "Fitness"],
  ["/studios", "Studios"],
  ["/pricing", "Pricing"],
];
const policyLinks = [
  ["/privacy", "Privacy"],
  ["/terms", "Terms of use"],
  ["/cookies", "Cookies"],
  ["/dmca", "DMCA"],
];

export function Brand() {
  return (
    <Link className="dfw-brand" to="/" aria-label="DojoFlow home">
      <img src="/logo-dark.png" width="300" height="100" alt="DojoFlow" />
    </Link>
  );
}

export function usePublicPage(title: string) {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    const previous = document.title;
    document.title = title + " | DojoFlow";
    return () => {
      document.title = previous;
    };
  }, [title]);
  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    } else {
      // On phones, the application root can be the scroll container.
      document.getElementById("root")?.scrollTo(0, 0);
      window.scrollTo(0, 0);
    }
  }, [pathname, search, hash]);
}

function Header() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <header
      className="dfw-header"
      onKeyDown={event => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className="dfw-width">
        <Brand />
        <nav className="dfw-nav" aria-label="Main">
          {links.map(([to, name]) => (
            <NavLink key={to} to={to}>
              {name}
            </NavLink>
          ))}
        </nav>
        <div className="dfw-controls">
          <Link className="dfw-login" to="/owner">
            Sign in
          </Link>
          <Link className="dfw-btn dfw-start" to={signupPath}>
            Get started <ArrowRight size={16} />
          </Link>
          <button
            type="button"
            ref={trigger}
            className="dfw-menu"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-controls={open ? "dfw-mobile-nav" : undefined}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <nav
          id="dfw-mobile-nav"
          aria-label="Mobile navigation"
          onClick={() => setOpen(false)}
        >
          {links.map(([to, name]) => (
            <NavLink key={to} to={to}>
              {name}
            </NavLink>
          ))}
          <Link to="/staff/login">Staff sign in</Link>
          <Link to="/student-login">Student sign in</Link>
          <Link className="dfw-btn" to={signupPath}>
            Get started <ArrowRight size={16} />
          </Link>
        </nav>
      )}
    </header>
  );
}

type FrameProps = { title: string; children: ReactNode };

export function PublicFrame({ title, children }: FrameProps) {
  usePublicPage(title);
  return (
    <div className="dfw">
      <a href="#main-content" className="dfw-skip">
        Skip to content
      </a>
      <Header />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="dfw-footer" id="contact">
        <div className="dfw-width">
          <div>
            <Brand />
            <a href="mailto:sales@dojoflow.com">sales@dojoflow.com</a>
          </div>
          <nav aria-label="Explore">
            <strong>Explore</strong>
            {links.map(([to, name]) => (
              <Link key={to} to={to}>
                {name}
              </Link>
            ))}
          </nav>
          <nav aria-label="Account">
            <strong>Account</strong>
            <Link to="/owner">Owner sign in</Link>
            <Link to="/staff/login">Staff sign in</Link>
            <Link to="/student-login">Student sign in</Link>
            <Link to={signupPath}>Create account</Link>
          </nav>
          <nav aria-label="Legal">
            <strong>Legal</strong>
            {policyLinks.map(([to, name]) => (
              <Link key={to} to={to}>
                {name}
              </Link>
            ))}
          </nav>
        </div>
      <div style={{textAlign:"center",fontSize:"0.8125rem",padding:"12px 16px",color:"#94a3b8"}}><a href="https://flow-sites.com/free-website-offer" target="_blank" rel="noopener noreferrer" style={{color:"inherit",textDecoration:"underline"}}>Created by FlowSites</a></div></footer>
    </div>
  );
}

export function PolicyFrame({ title, children }: FrameProps) {
  return (
    <PublicFrame title={title}>
      <div className="dfw-width dfw-policy">
        <nav aria-label="Policy documents">
          {policyLinks.map(([to, name]) => (
            <NavLink key={to} to={to}>
              {name}
            </NavLink>
          ))}
          <button type="button" onClick={() => window.print()}>
            <Printer size={17} /> Print
          </button>
        </nav>
        <article>{children}</article>
      </div>
    </PublicFrame>
  );
}
