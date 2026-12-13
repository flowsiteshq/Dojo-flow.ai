import { Suspense, useEffect } from "react";
import { useLocation } from "react-router-dom";
import './App.css';
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { FocusModeProvider } from "./contexts/FocusModeContext";
import { EnvironmentProvider } from "./contexts/EnvironmentContext";
import { KioskProvider } from "./contexts/KioskContext";

import { DebugOverlay } from "./components/DebugOverlay";
import { CreditsRefreshOnReturn } from "./components/CreditsRefreshOnReturn";
import { BillingReturnHandler } from "./components/BillingReturnHandler";
import { ModalProvider } from "./contexts/ModalContext";
import { appRoutes } from "./routes/appRoutes";
import { IndustryEnvironmentInitializer } from "./components/IndustryEnvironmentInitializer";
import { CookieNotice } from "./components/CookieNotice";
import {independentSession} from "./routes/access";
import {matchPath} from "react-router-dom";
function AppWithSplashInner() {
  const {pathname}=useLocation();
  const publicPage=independentSession(pathname);
  useEffect(()=>{
    const route=appRoutes.find(r=>matchPath(r.path,pathname));
    document.title=route?.label&&pathname!=="/"?route.label+" · DojoFlow":"DojoFlow";
    window.scrollTo(0,0);
  },[pathname]);
  return (
    <div id="app-shell">
      {!publicPage&&<IndustryEnvironmentInitializer/>}
      {import.meta.env.DEV&&<DebugOverlay/>}
      {!publicPage&&<><CreditsRefreshOnReturn/><BillingReturnHandler/></>}
      <ErrorBoundary key={pathname}>
        <Suspense fallback={<div role="status" className="df-loading">Opening DojoFlow…</div>}>
          <Routes>{appRoutes.map(route=><Route key={route.path} path={route.path} element={route.element}/>)}</Routes>
        </Suspense>
      </ErrorBoundary>
      <CookieNotice/>
    </div>
  );
}

function AppWithSplash() {
  return (
    <BrowserRouter>
      <AppWithSplashInner />
    </BrowserRouter>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {

  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        switchable
      >
        <EnvironmentProvider>
          <KioskProvider>
            <FocusModeProvider>
              <ModalProvider>
                <TooltipProvider>
                  <Toaster />
                  <AppWithSplash />
                </TooltipProvider>
              </ModalProvider>
            </FocusModeProvider>
          </KioskProvider>
        </EnvironmentProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
