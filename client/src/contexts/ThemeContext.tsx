import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { NinjaNightTransition, NIGHT_SWITCH_MS, NIGHT_TRANSITION_MS } from "@/components/NinjaNightTransition";

export type Theme = "light" | "dark" | "cinematic";

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  cycleTheme: () => void;
  switchable: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: React.ReactNode;
  defaultTheme?: Theme;
  switchable?: boolean;
}

const STORAGE_KEY = "dojoFlowTheme";
const MIGRATION_KEY = "dojoFlowThemeMigration_v2";

// Marketing/public routes that should always use dark theme
const MARKETING_ROUTES = ["/", "/public", "/schools", "/fitness", "/studios", "/pricing", "/owner"];

function isMarketingRoute(pathname: string): boolean {
  return MARKETING_ROUTES.includes(pathname);
}

export function ThemeProvider({
  children,
  defaultTheme = "dark",
  switchable = true,
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<Theme>(() => {
    // Check if on marketing page using window.location
    const isMarketing = isMarketingRoute(window.location.pathname);
    
    // Marketing pages always use dark theme
    if (isMarketing) {
      return "dark";
    }
    
    // Migration: Force dark theme once
    const migrated = localStorage.getItem(MIGRATION_KEY);
    if (!migrated) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.setItem(MIGRATION_KEY, "true");
      localStorage.setItem(STORAGE_KEY, "dark");
      return "dark";
    }
    
    if (switchable) {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === "light" || stored === "dark" || stored === "cinematic") {
        return stored;
      }
    }
    
    return defaultTheme;
  });

  const [nightTransition, setNightTransition] = useState(false);
  const nightTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pendingNight = useRef(false);
  const cancelNight = () => {
    nightTimers.current.forEach(clearTimeout);
    nightTimers.current = [];
    pendingNight.current = false;
    setNightTransition(false);
  };

  useEffect(() => () => {
    nightTimers.current.forEach(clearTimeout);
    nightTimers.current = [];
    pendingNight.current = false;
  }, []);

  // Listen to route changes via popstate and update theme
  useEffect(() => {
    const handleRouteChange = () => {
      // Cancel an in-flight animation before changing routes, applying the requested preference.
      if (pendingNight.current) {
        localStorage.setItem(STORAGE_KEY, "dark");
        cancelNight();
      }
      const isMarketing = isMarketingRoute(window.location.pathname);
      
      if (isMarketing) {
        setThemeState("dark");
      } else if (switchable) {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === "light" || stored === "dark" || stored === "cinematic") {
          setThemeState(stored);
        }
      }
    };

    // Listen for browser navigation (back/forward)
    window.addEventListener("popstate", handleRouteChange);
    
    // Listen for React Router navigation
    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;
    
    window.history.pushState = function(...args) {
      originalPushState.apply(this, args);
      handleRouteChange();
    };
    
    window.history.replaceState = function(...args) {
      originalReplaceState.apply(this, args);
      handleRouteChange();
    };
    
    return () => {
      window.removeEventListener("popstate", handleRouteChange);
      window.history.pushState = originalPushState;
      window.history.replaceState = originalReplaceState;
    };
  }, [switchable]);

  useEffect(() => {
    const root = document.documentElement;
    const isMarketing = isMarketingRoute(window.location.pathname);
    
    // Remove all theme classes
    root.classList.remove("light", "dark", "cinematic");
    root.classList.remove("light-mode", "dark-mode", "cinematic-mode");
    
    // Add the current theme class
    root.classList.add(theme);
    root.classList.add(`${theme}-mode`);
    
    // Also set data attribute for CSS selectors
    root.setAttribute("data-theme", theme);
    
    // Only save to localStorage if NOT on marketing pages and switchable
    if (!isMarketing && switchable) {
      localStorage.setItem(STORAGE_KEY, theme);
    }
  }, [theme, switchable]);

  const setTheme = (newTheme: Theme) => {
    if (isMarketingRoute(window.location.pathname)) {
      console.warn("Theme changes are disabled on marketing pages");
      return;
    }
    if (pendingNight.current && newTheme === "dark") return;
    if (pendingNight.current) cancelNight();
    if (newTheme === theme) return;

    const reducedMotion = typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (newTheme !== "dark" || reducedMotion) {
      setThemeState(newTheme);
      return;
    }

    pendingNight.current = true;
    setNightTransition(true);
    // Apply the actual dark theme only once the shadow covers the screen.
    nightTimers.current = [
      setTimeout(() => setThemeState("dark"), NIGHT_SWITCH_MS),
      setTimeout(() => {
        pendingNight.current = false;
        nightTimers.current = [];
        setNightTransition(false);
      }, NIGHT_TRANSITION_MS),
    ];
  };

  const cycleTheme = () => {
    const current = pendingNight.current ? "dark" : theme;
    setTheme(current === "light" ? "dark" : current === "dark" ? "cinematic" : "light");
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, cycleTheme, switchable }}>
      {children}
      {nightTransition && <NinjaNightTransition />}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return context;
}
