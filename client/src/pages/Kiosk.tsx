import { useState, useEffect } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Desk, Problem, Waiting } from "@/components/Commerce";
import KioskLayout from "@/components/KioskLayout";
import KioskHome from "@/components/KioskHome";
import { trpc } from "@/lib/trpc";
import { KioskConfigSchema } from "@shared/kioskConfigSchema";
import { DEFAULT_KIOSK_CONFIG, type KioskConfig } from "@shared/kioskConfig";

export default function Kiosk() {
  const { locationSlug: slug = "" } = useParams();
  const [params] = useSearchParams();
  const preview =
    params.get("studioPreview") === "1" && window.parent !== window;
  const [draft, setDraft] = useState<KioskConfig>();
  useEffect(() => {
    if (!preview) return;
    const onMessage = (e: MessageEvent) => {
      if (
        e.origin !== window.location.origin ||
        e.source !== window.parent ||
        e.data?.type !== "KIOSK_SETTINGS_UPDATE"
      )
        return;
      const parsed = KioskConfigSchema.safeParse(e.data.settings);
      if (parsed.success)
        setDraft({ ...parsed.data, behavior: parsed.data.behavior || {} });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [preview]);
  const site = trpc.kioskDevice.getBySlug.useQuery(
    { slug },
    { retry: false, refetchInterval: 60000 }
  );
  if (site.isLoading)
    return (
      <Desk title="Opening kiosk">
        <Waiting />
      </Desk>
    );
  if (site.isError || !site.data)
    return (
      <Desk title="Kiosk unavailable">
        <Problem
          text="Check the link or ask the front desk to open this kiosk."
          onRetry={() => site.refetch()}
        />
      </Desk>
    );
  const config =
    (preview && draft) || site.data.publishedConfig || DEFAULT_KIOSK_CONFIG;
  return (
    <KioskLayout config={config} isStudioPreview={preview}>
      <KioskHome
        locationName={site.data.name}
        locationSlug={slug}
        config={config}
        preview={preview}
      />
    </KioskLayout>
  );
}
