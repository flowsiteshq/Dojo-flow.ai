import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowUpRight, Copy, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import { DEFAULT_KIOSK_CONFIG, type KioskConfig } from "@shared/kioskConfig";
import { KioskConfigSchema } from "@shared/kioskConfigSchema";
import { getEnvironmentById } from "@shared/kioskEnvironments";
import KioskHome from "@/components/KioskHome";
import { Problem, Waiting } from "@/components/Commerce";

const backgrounds = [
  ["Training floor", "/environments/imperial-dojo.webp"],
  ["Group class", "/environments/class-training.webp"],
  ["Youth program", "/environments/kids-karate-dojo.jpg"],
  ["Reception", "/martial-arts-reception.jpg"],
  ["Fitness studio", "/boutique-fitness-studio.jpg"],
  ["Samurai", "/environments/samurai-storm.webp"],
];
const defaultDesign: KioskConfig = {
  ...DEFAULT_KIOSK_CONFIG,
  environmentId: undefined,
  background: {
    ...DEFAULT_KIOSK_CONFIG.background,
    type: "custom",
    customUrl: backgrounds[0][1],
  },
  content: {
    ...DEFAULT_KIOSK_CONFIG.content,
    headline: "Welcome",
    subtext: "How can we help today?",
    tileRight: {
      ...DEFAULT_KIOSK_CONFIG.content.tileRight,
      title: "New visitor",
    },
  },
};
type Device = {
  id: number;
  name: string;
  slug: string;
  isActive: number;
  enabled: boolean;
  draftConfig: unknown;
  publishedConfig: unknown;
};
function normalize(value: unknown): KioskConfig {
  const parsed = KioskConfigSchema.safeParse(value);
  return parsed.success
    ? { ...parsed.data, behavior: parsed.data.behavior || {} }
    : defaultDesign;
}

function Editor({
  device,
  site,
  refresh,
}: {
  device: Device;
  site: string;
  refresh: () => void;
}) {
  const [draft, setDraft] = useState(() => normalize(device.draftConfig));
  const [dirty, setDirty] = useState(false);
  const [live, setLive] = useState(false);
  const saved = () => {
    refresh();
    setDirty(false);
  };
  const save = trpc.kioskDevice.saveDraft.useMutation({
    onSuccess: () => {
      saved();
      toast.success("Draft saved. Live kiosk unchanged.");
    },
  });
  const publish = trpc.kioskDevice.publish.useMutation({
    onSuccess: () => {
      saved();
      toast.success("Kiosk published.");
    },
  });
  const pause = trpc.kioskDevice.update.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Kiosk status updated.");
    },
  });
  const busy = save.isPending || publish.isPending || pause.isPending;
  const active = device.enabled && device.isActive === 1;
  const url = "/kiosk/" + encodeURIComponent(device.slug);
  const current = live ? normalize(device.publishedConfig) : draft;
  const background = current.environmentId
    ? getEnvironmentById(current.environmentId)?.backgroundImageUrl
    : current.background.customUrl;
  const change = (patch: Partial<KioskConfig>) => {
    setDraft({ ...draft, ...patch });
    setDirty(true);
    setLive(false);
    save.reset();
    publish.reset();
  };
  const payload = { kioskId: device.id, config: draft };
  const invalid =
    !draft.content.headline.trim() ||
    (draft.behavior.showMemberLogin === false &&
      draft.behavior.showNewStudent === false);
  return (
    <>
      <div className="dc-row">
        <div className="dc-tools">
          <span className={"dc-pill " + (active ? "ok" : "warn")}>
            {active ? "Live" : "Paused"}
          </span>
          {dirty && <p>Unsaved changes</p>}
          {active && (
            <>
              <Link
                className="dc-btn"
                target="_blank"
                rel="noopener noreferrer"
                to={url}
              >
                Open kiosk <ArrowUpRight size={16} />
              </Link>
              <button
                className="dc-btn"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      window.location.origin + url
                    );
                    toast.success("Kiosk link copied");
                  } catch {
                    toast.error("Open the kiosk to copy its address.");
                  }
                }}
              >
                <Copy size={15} />
                Copy link
              </button>
              <button
                className="dc-link"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Pause check-ins on this kiosk until it is published again?"
                    )
                  )
                    pause.mutate({
                      kioskId: device.id,
                      patch: { isActive: 0 },
                    });
                }}
              >
                Pause
              </button>
            </>
          )}
        </div>
        <div className="dc-tools">
          <button
            className="dc-btn"
            disabled={busy || invalid}
            onClick={() => save.mutate(payload)}
          >
            <Save size={16} />
            {save.isPending ? "Saving…" : "Save draft"}
          </button>
          <button
            className="dc-btn primary"
            disabled={busy || invalid || live}
            onClick={() => publish.mutate(payload)}
          >
            {publish.isPending
              ? "Publishing…"
              : active
                ? "Publish changes"
                : "Publish & enable"}
          </button>
        </div>
      </div>
      {(save.isError || publish.isError || pause.isError) && (
        <Problem text="The change couldn’t be confirmed. Check your connection and try again." />
      )}
      <div className="dc-editor">
        <section className="dc-panel">
          <h2>Welcome screen</h2>
          <fieldset disabled={busy}>
            <label>
              Headline
              <input
                maxLength={70}
                value={draft.content.headline}
                onChange={e =>
                  change({
                    content: { ...draft.content, headline: e.target.value },
                  })
                }
              />
            </label>
            <label>
              Introduction
              <input
                maxLength={120}
                value={draft.content.subtext}
                onChange={e =>
                  change({
                    content: { ...draft.content, subtext: e.target.value },
                  })
                }
              />
            </label>
            <label>
              Background
              <select
                value={
                  draft.environmentId ? "" : draft.background.customUrl || ""
                }
                onChange={e =>
                  change({
                    environmentId: undefined,
                    background: {
                      ...draft.background,
                      type: "custom",
                      customUrl: e.target.value,
                      dim: 0,
                      blur: 0,
                    },
                  })
                }
              >
                <option disabled value="">
                  Current design
                </option>
                {backgrounds.map(([label, value]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Icon color
              <input
                type="color"
                value={draft.theme.accentColor}
                onChange={e =>
                  change({
                    theme: { ...draft.theme, accentColor: e.target.value },
                  })
                }
              />
            </label>
            {(["tileLeft", "tileRight"] as const).map((side, i) => {
              const key = i === 0 ? "showMemberLogin" : "showNewStudent";
              return (
                <div key={key} className="grid gap-2">
                  <label className="dc-check">
                    <input
                      type="checkbox"
                      checked={draft.behavior[key] !== false}
                      onChange={e =>
                        change({
                          behavior: {
                            ...draft.behavior,
                            [key]: e.target.checked,
                          },
                        })
                      }
                    />
                    {i === 0 ? "Student check-in" : "New visitor requests"}
                  </label>
                  {draft.behavior[key] !== false && (
                    <input
                      aria-label={
                        i === 0 ? "Check-in label" : "New visitor label"
                      }
                      value={draft.content[side].title}
                      maxLength={38}
                      onChange={e =>
                        change({
                          content: {
                            ...draft.content,
                            [side]: {
                              ...draft.content[side],
                              title: e.target.value,
                            },
                          },
                        })
                      }
                    />
                  )}
                </div>
              );
            })}
            <label className="dc-check">
              <input
                type="checkbox"
                checked={draft.layout.showClock}
                onChange={e =>
                  change({
                    layout: { ...draft.layout, showClock: e.target.checked },
                  })
                }
              />
              Clock
            </label>
            <label className="dc-check">
              <input
                type="checkbox"
                checked={draft.layout.showInfoBar}
                onChange={e =>
                  change({
                    layout: { ...draft.layout, showInfoBar: e.target.checked },
                  })
                }
              />
              Waivers, billing and shop
            </label>
            <label className="dc-check">
              <input
                type="checkbox"
                checked={draft.screensaver.enabled}
                onChange={e =>
                  change({
                    screensaver: {
                      ...draft.screensaver,
                      enabled: e.target.checked,
                    },
                  })
                }
              />
              Screensaver
            </label>
            {draft.screensaver.enabled && (
              <>
                <label>
                  Show after
                  <select
                    value={draft.screensaver.idleSeconds}
                    onChange={e =>
                      change({
                        screensaver: {
                          ...draft.screensaver,
                          idleSeconds: Number(e.target.value),
                        },
                      })
                    }
                  >
                    {[30, 60, 120, 300].map(n => (
                      <option key={n} value={n}>
                        {n} seconds
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Wake-up prompt
                  <input
                    maxLength={80}
                    value={draft.screensaver.message}
                    onChange={e =>
                      change({
                        screensaver: {
                          ...draft.screensaver,
                          message: e.target.value,
                        },
                      })
                    }
                  />
                </label>
              </>
            )}
            {invalid && (
              <Problem text="Enter a headline and enable at least one action." />
            )}
            <button
              className="dc-btn"
              onClick={() => change(normalize(device.publishedConfig))}
            >
              Restore published design
            </button>
          </fieldset>
        </section>
        <div className="dc-preview">
          <div className="dc-tools p-3">
            <button
              className={"dc-btn " + (!live ? "primary" : "")}
              onClick={() => setLive(false)}
            >
              Draft
            </button>
            <button
              className={"dc-btn " + (live ? "primary" : "")}
              onClick={() => setLive(true)}
            >
              Published
            </button>
          </div>
          <div
            inert
            style={{
              backgroundImage: background
                ? 'url("' +
                  background +
                  '"), url("/environments/imperial-dojo.webp")'
                : undefined,
              backgroundSize: "cover",
              backgroundPosition: "center",
              backgroundColor: current.background.color,
            }}
          >
            <KioskHome preview config={current} locationName={site} />
          </div>
        </div>
      </div>
    </>
  );
}

export default function KioskStudioExact() {
  const { theme } = useTheme();
  const { locationId } = useParams();
  const [selected, setSelected] = useState(Number(locationId) || 0);
  const [deviceId, setDeviceId] = useState(0);
  const [createSite, setCreateSite] = useState(false);
  const [createDevice, setCreateDevice] = useState(false);
  const sites = trpc.kioskManager.getLocations.useQuery(undefined, {
    retry: false,
  });
  const locations = sites.data?.filter(s => s.isActive === 1) || [];
  const site = locations.find(s => s.id === selected) || locations[0];
  const devices = trpc.kioskDevice.listByLocation.useQuery(
    { locationId: site?.id || 0 },
    { enabled: !!site, retry: false }
  );
  const device =
    devices.data?.find(d => d.id === deviceId) || devices.data?.[0];
  const addLocation = trpc.kioskManager.createLocation.useMutation({
    onSuccess: async result => {
      await sites.refetch();
      setSelected(result.locationId);
      setCreateSite(false);
      setDeviceId(0);
      setCreateDevice(false);
    },
  });
  const addDevice = trpc.kioskDevice.create.useMutation({
    onSuccess: async result => {
      await devices.refetch();
      setDeviceId(result.id);
      setCreateDevice(false);
    },
  });
  const addingLocation = createSite || !site;
  const creating = addLocation.isPending || addDevice.isPending;
  return (
    <div className="df-commerce ledger" data-df={theme}>
      <header>
        <h1>Kiosk studio</h1>
        <p>
          Design your front desk, then publish a link for the check-in device.
        </p>
      </header>
      {sites.isLoading ? (
        <Waiting />
      ) : sites.isError ? (
        <Problem
          text="Couldn’t load locations."
          onRetry={() => sites.refetch()}
        />
      ) : (
        <>
          <div className="dc-tools">
            {site && (
              <select
                aria-label="Location"
                value={site.id}
                onChange={e => {
                  setSelected(Number(e.target.value));
                  setDeviceId(0);
                  setCreateSite(false);
                  setCreateDevice(false);
                }}
              >
                {locations.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            <button
              className="dc-btn"
              onClick={() => {
                setCreateSite(true);
                setCreateDevice(false);
              }}
            >
              <Plus size={15} />
              Location
            </button>
            {device && (
              <select
                aria-label="Kiosk"
                value={device.id}
                onChange={e => setDeviceId(Number(e.target.value))}
              >
                {devices.data?.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
            {site && (
              <button
                className="dc-btn"
                onClick={() => {
                  setCreateSite(false);
                  setCreateDevice(true);
                }}
              >
                <Plus size={15} />
                Kiosk
              </button>
            )}
          </div>
          {devices.isLoading && !addingLocation ? (
            <Waiting />
          ) : devices.isError && !addingLocation ? (
            <Problem
              text="Couldn’t load kiosks."
              onRetry={() => devices.refetch()}
            />
          ) : (
            <>
              {(addingLocation || createDevice || !device) && (
                <form
                  key={addingLocation ? "site" : "kiosk"}
                  className="dc-panel"
                  onSubmit={e => {
                    e.preventDefault();
                    const name = String(
                      new FormData(e.currentTarget).get("name")
                    ).trim();
                    if (!name || creating) return;
                    if (addingLocation) addLocation.mutate({ name });
                    else if (site)
                      addDevice.mutate({
                        name,
                        locationId: site.id,
                        config: defaultDesign,
                      });
                  }}
                >
                  <h2>
                    {addingLocation
                      ? "Add a location"
                      : "Create a kiosk at " + site.name}
                  </h2>
                  <label>
                    {addingLocation ? "Location name" : "Kiosk name"}
                    <input
                      name="name"
                      maxLength={160}
                      required
                      pattern=".*\S.*"
                      placeholder={addingLocation ? "Downtown" : "Front desk"}
                    />
                  </label>
                  {(addingLocation
                    ? addLocation.isError
                    : addDevice.isError) && (
                    <Problem text="Couldn’t confirm creation. Refresh before retrying." />
                  )}
                  <div className="dc-tools">
                    <button className="dc-btn primary" disabled={creating}>
                      {creating
                        ? "Creating…"
                        : addingLocation
                          ? "Add location"
                          : "Create kiosk"}
                    </button>
                    {site && (device || addingLocation) && (
                      <button
                        className="dc-btn"
                        type="button"
                        onClick={() => {
                          setCreateSite(false);
                          setCreateDevice(false);
                        }}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
              )}
              {device && site && (
                <Editor
                  key={device.id}
                  device={device}
                  site={site.name}
                  refresh={() => devices.refetch()}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
