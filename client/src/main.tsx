import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App.tsx";
import "./index.css";
import "./styles/dojo-animations.css";
import "./radix-z-index-fix.css";

import "./styles/workspace.css";
import {independentSession} from "./routes/access";
const queryClient=new QueryClient({defaultOptions:{queries:{retry:1,staleTime:15000}}});
function requireLogin(error:unknown){
  if(error instanceof TRPCClientError && error.message===UNAUTHED_ERR_MSG && !independentSession(window.location.pathname)) window.location.replace("/owner");
}
queryClient.getQueryCache().subscribe(e=>{if(e.type==="updated"&&e.action.type==="error")requireLogin(e.query.state.error)});
queryClient.getMutationCache().subscribe(e=>{if(e.type==="updated"&&e.action.type==="error")requireLogin(e.mutation.state.error)});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);

// Avoid requesting literal build-time placeholder URLs when analytics is not configured.
const analytics=import.meta.env.VITE_ANALYTICS_ENDPOINT;
function enableAnalytics(){
if(!document.getElementById("df-analytics")&&localStorage.getItem("dojoflow-cookie-consent")==="accepted"&&analytics?.startsWith("https://")&&import.meta.env.VITE_ANALYTICS_WEBSITE_ID){
  const script=document.createElement("script");script.src=analytics+"/umami";
  script.dataset.websiteId=import.meta.env.VITE_ANALYTICS_WEBSITE_ID;script.defer=true;script.id="df-analytics";document.head.appendChild(script);
}
}
window.addEventListener("analytics-consent",enableAnalytics);
enableAnalytics();
