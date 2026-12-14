import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import { BrandDnaPanel } from "@/components/BrandDnaPanel";
import {
  Download,
  Star,
  Trash2,
  Sparkles,
  Plus,
  Image as ImageIcon,
  Pencil,
  Layers,
  Palette,
} from "lucide-react";
import "./kai-creative.css";

const formats = {
  instagram_post: ["Square post", 1080, 1080],
  instagram_story: ["Story", 1080, 1920],
  facebook_ad: ["Portrait ad", 1080, 1350],
  flyer: ["Flyer", 1080, 1440],
  website_banner: ["Web banner", 1920, 1080],
} as const;
type Format = keyof typeof formats;
type Artwork = { src: string; name: string; format?: string | null; saved?: boolean };
const birthdayCard: Artwork = { src: "/kai-birthday.webp", name: "Happy Birthday", format: "instagram_post" };
const styles = {
  auto: "Automatic",
  energetic: "Energetic",
  premium: "Premium",
  luxury: "Luxury",
  kids_playful: "Playful",
  high_converting_ad: "Direct response",
};
const allowed = (url: string) =>
  /^data:image\/(?:jpeg|png|webp);base64,/.test(url) || /^https:\/\//.test(url) || /^\/[^/]/.test(url);
const build = (x: { imageBase64: string; mimeType: string; imageUrl: string }) =>
  x.imageBase64 ? "data:" + x.mimeType + ";base64," + x.imageBase64 : x.imageUrl;
async function image(src: string) {
  if (!allowed(src)) throw Error();
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  if (img.naturalWidth * img.naturalHeight > 32000000) throw Error();
  return img;
}
function save(url: string, name: string) {
  if (!allowed(url)) return;
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.click();
}
export default function KaiCreative() {
  const { theme } = useTheme(),
    location = useLocation();
  const [tab, setTab] = useState("Design"),
    [format, setFormat] = useState<Format>("instagram_post");
  const [photo, setPhoto] = useState<Artwork | null>(null),
    [logo, setLogo] = useState(""),
    [right, setRight] = useState(false);
  const [title, setTitle] = useState(""),
    [caption, setCaption] = useState(""),
    [shade, setShade] = useState(40),
    [position, setPosition] = useState(50);
  const [prompt, setPrompt] = useState(""),
    [audience, setAudience] = useState(""),
    [content, setContent] = useState(""),
    [style, setStyle] = useState<keyof typeof styles>("auto");
  const [outputs, setOutputs] = useState<Artwork[]>([]),
    [page, setPage] = useState(0);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = trpc.kaiCreative;
  const availability = api.availability.useQuery(undefined, { retry: false });
  const library = api.listAssets.useQuery(
    { assetType: "all", limit: 9, offset: page * 9 },
    { enabled: tab === "Library", retry: false }
  );
  const generate = api.generate.useMutation(),
    compare = api.generateVariations.useMutation(),
    upload = api.uploadAsset.useMutation(),
    favorite = api.toggleFavorite.useMutation(),
    remove = api.deleteAsset.useMutation();
  const busy =
    generate.isPending || compare.isPending || upload.isPending || favorite.isPending || remove.isPending;
  const [, w, h] = formats[format];
  function reset() {
    setError("");
    setNotice("");
  }
  function go(next: string) {
    reset();
    setTab(next);
  }
  function edit(work: Artwork) {
    go("Design");
    setReady(false);
    if (work.format && Object.hasOwn(formats, work.format)) setFormat(work.format as Format);
    setPhoto(work);
    setTitle("");
    setCaption("");
    setLogo("");
    setPosition(50);
    setShade(0);
  }
  useEffect(() => {
    if (new URLSearchParams(location.search).get("template") === "birthday") {
      edit(birthdayCard);
      return;
    }
    const work = location.state?.preloadImage;
    if (work && typeof work.imageUrl === "string") {
      if (Object.hasOwn(formats, work.size)) setFormat(work.size);
      edit({ src: build(work), name: "From Kai" });
    }
  }, [location.state, location.search]);
  useEffect(() => {
    if (tab !== "Design") return;
    let live = true;
    reset();
    setReady(false);
    const draw = async () => {
      const [background, mark] = await Promise.all([
        image(photo?.src || "/dojo-background.jpg"),
        logo ? image(logo) : null,
      ]);
      if (!live || !canvas.current) return;
      const c = canvas.current;
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d")!;
      const scale = Math.max(w / background.width, h / background.height);
      ctx.drawImage(
        background,
        ((w - background.width * scale) * position) / 100,
        ((h - background.height * scale) * position) / 100,
        background.width * scale,
        background.height * scale
      );
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, "transparent");
      gradient.addColorStop(1, "rgba(0,0,0," + shade / 100 + ")");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
      const unit = Math.min(w, h);
      ctx.fillStyle = "white";
      ctx.font = "bold " + unit * 0.084 + "px sans-serif";
      ctx.fillText(title, unit * 0.065, h - unit * (caption ? 0.165 : 0.075), w - unit * 0.13);
      ctx.font = "500 " + unit * 0.039 + "px sans-serif";
      ctx.fillText(caption, unit * 0.065, h - unit * 0.075, w - unit * 0.13);
      if (mark) {
        const k = (unit * 0.21) / Math.max(mark.width, mark.height);
        ctx.drawImage(
          mark,
          right ? w - unit * 0.06 - mark.width * k : unit * 0.06,
          unit * 0.06,
          mark.width * k,
          mark.height * k
        );
      }
      setReady(true);
    };
    draw().catch(() => {
      if (live)
        setError(
          "This image cannot be opened for editing. Download the original and choose the file again."
        );
    });
    return () => {
      live = false;
    };
  }, [tab, photo, logo, w, h, shade, title, caption, right, position]);
  async function choose(file: File | undefined, mark: boolean) {
    if (!file) return;
    reset();
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8388608) {
      setError("Choose a PNG, JPEG or WebP up to 8 MB.");
      return;
    }
    try {
      const src = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      await image(src);
      setReady(false);
      if (mark) setLogo(src);
      else setPhoto({ src, name: file.name });
    } catch {
      setError("Choose a valid image under 32 megapixels.");
    }
  }
  async function saveDesign() {
    reset();
    try {
      const url = canvas.current!.toDataURL("image/png");
      await upload.mutateAsync({
        name: title.trim() || photo?.name || "Dojo design",
        assetType: "uploaded_photo",
        outputSize: format,
        base64Data: url.split(",")[1],
        mimeType: "image/png",
      });
      setNotice("Design saved to your library.");
      setPage(0);
    } catch {
      setError("Could not save this design. Download a PNG to keep a copy.");
    }
  }
  async function render(pair: boolean) {
    reset();
    const briefAnswers = { program: prompt.trim(), audience: audience.trim(), content: content.trim() };
    const text = [
      briefAnswers.program,
      "Audience: " + briefAnswers.audience,
      "Include: " + briefAnswers.content,
    ].join("\n");
    try {
      if (pair) {
        const r = await compare.mutateAsync({
          prompt: text,
          size: format,
          styleA: "energetic",
          styleB: "premium",
        });
        setOutputs(
          [r.variantA, r.variantB].map(v => ({ src: build(v), name: v.style, format, saved: !!v.assetId }))
        );
      } else {
        const r = await generate.mutateAsync({
          prompt: text,
          size: format,
          style,
          briefAnswers,
          useBrandColors: true,
        });
        setOutputs([{ src: build(r), name: "Generated image", format, saved: r.savedToLibrary }]);
      }
      setPage(0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(msg.startsWith("Kai Creative: ") ? msg.slice(14) :
        msg.startsWith("Let's build this together") ? "Complete the visual direction, audience and message." :
        "Could not complete the image request. Check your connection and sign-in, then try again.");
    }
  }
  async function modify(id: number, star?: boolean) {
    reset();
    if (
      star === undefined &&
      !window.confirm("Remove this image from your school’s library? This can’t be undone.")
    )
      return;
    try {
      if (star === undefined) await remove.mutateAsync({ assetId: id });
      else await favorite.mutateAsync({ assetId: id, isFavorited: star });
      if (star === undefined && library.data?.assets.length === 1 && page) setPage(page - 1);
      else await library.refetch();
    } catch {
      setError("Could not update the library. Refresh and try again.");
    }
  }
  const size = (
    <label>
      Format
      <select value={format} onChange={e => setFormat(e.target.value as Format)}>
        {Object.entries(formats).map(([id, [name, x, y]]) => (
          <option key={id} value={id}>
            {name} ·{" "}
            {tab === "Design"
              ? x + " × " + y
              : ["1:1", "9:16", "4:5", "3:4", "16:9"][Object.keys(formats).indexOf(id)]}
          </option>
        ))}
      </select>
    </label>
  );
  const canGenerate =
    availability.data?.configured && prompt.trim().length >= 3 && audience.trim() && content.trim();
  const status = (
    <>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </>
  );
  function actions(work: Artwork) {
    return (
      <>
        <button disabled={busy} onClick={() => edit(work)}>
          <Pencil size={16} />
          Edit
        </button>
        <button aria-label="Download or open original" onClick={() => save(work.src, work.name)}>
          <Download size={17} />
        </button>
      </>
    );
  }
  return (
    <main className="kc" data-theme={theme}>
      <div className="kc-wrap">
        <header>
          <h1>Kai Creative</h1>
          <nav>
            {(
              [
                ["Design", Pencil],
                ["Generate", Sparkles],
                ["Library", Layers],
                ["Brand", Palette],
              ] as const
            ).map(([label, Icon]) => (
              <button
                disabled={busy}
                key={String(label)}
                aria-pressed={tab === label}
                onClick={() => go(String(label))}
              >
                <Icon size={16} />
                {String(label)}
              </button>
            ))}
          </nav>
        </header>
        {tab === "Design" ? (
          <div className="kc-grid kc-design">
            <fieldset disabled={busy}>
              <h2>Design studio</h2>
              {!photo && <button type="button" onClick={() => edit(birthdayCard)}>
                <img src={birthdayCard.src} width={42} height={42} alt="" style={{borderRadius:6}} />
                Use birthday card template
              </button>}
              {size}
              {[false, true].map(mark => (
                <label className="kc-upload" key={String(mark)}>
                  {mark ? "Logo" : "Background"}
                  <span>
                    <ImageIcon size={17} />
                    {mark
                      ? logo
                        ? "Replace logo"
                        : "Choose logo"
                      : photo
                        ? "Replace image"
                        : "Choose image"}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={e => {
                      void choose(e.target.files?.[0], mark);
                      e.target.value = "";
                    }}
                  />
                </label>
              ))}
              {logo && (
                <div className="kc-actions">
                  <button onClick={() => setRight(!right)}>Move logo {right ? "left" : "right"}</button>
                  <button onClick={() => setLogo("")}>Remove</button>
                </div>
              )}
              <label>
                Headline
                <input
                  maxLength={48}
                  placeholder="Open mat Saturday"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                />
              </label>
              <label>
                Details
                <input
                  maxLength={80}
                  placeholder="Time, location or call to action"
                  value={caption}
                  onChange={e => setCaption(e.target.value)}
                />
              </label>
              <div className="kc-pair">
                <label>
                  Crop position
                  <input type="range" value={position} onChange={e => setPosition(+e.target.value)} />
                </label>
                <label>
                  Shadow
                  <input type="range" value={shade} onChange={e => setShade(+e.target.value)} />
                </label>
              </div>
            </fieldset>
            <section>
              <div className="kc-actions">
                <h2>Live preview</h2>
                <span>{photo?.name || "Dojo backdrop"}</span>
              </div>
              <div className="kc-stage">
                <canvas aria-label="Live design preview" ref={canvas} style={{ opacity: ready ? 1 : 0 }} />
              </div>
              <div className="kc-actions">
                <button disabled={!ready || busy} onClick={saveDesign}>
                  <Plus size={16} />
                  {busy ? "Saving…" : "Save to library"}
                </button>
                <button
                  className="kc-main"
                  disabled={!ready}
                  onClick={() => save(canvas.current!.toDataURL(), "dojo-design.png")}
                >
                  <Download size={16} />
                  Download PNG
                </button>
              </div>
              {status}
            </section>
          </div>
        ) : tab === "Generate" ? (
          <div className="kc-grid">
            <fieldset disabled={busy}>
              <h2>Creative brief</h2>
              <label>
                Program & visual direction
                <textarea
                  rows={4}
                  placeholder="Kickboxing open house with warm studio lighting"
                  value={prompt}
                  maxLength={1200}
                  onChange={e => setPrompt(e.target.value)}
                />
              </label>
              <label>
                Audience
                <input
                  placeholder="Adult beginners"
                  maxLength={120}
                  value={audience}
                  onChange={e => setAudience(e.target.value)}
                />
              </label>
              <label>
                Offer or key message
                <input
                  placeholder="Try your first class"
                  maxLength={300}
                  value={content}
                  onChange={e => setContent(e.target.value)}
                />
              </label>
              {size}
              <label>
                Style
                <select value={style} onChange={e => setStyle(e.target.value as keyof typeof styles)}>
                  {Object.entries(styles).map(([id, n]) => (
                    <option value={id} key={id}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Generation uses your school profile and sends the brief to AI providers. Check text and
                contact details before sharing.
              </p>
              {!availability.isLoading && !availability.data?.configured && (
                <p role="alert">
                  {availability.isError
                    ? "Cannot verify the image service."
                    : "AI generation is not configured. Use Design to edit images locally."}
                </p>
              )}
              <button className="kc-main" disabled={!canGenerate} onClick={() => render(false)}>
                <Sparkles size={17} />
                Generate image
              </button>
              <button disabled={!canGenerate} onClick={() => render(true)}>
                Compare energetic & premium · 2 images
              </button>
            </fieldset>
            <section>
              <h2 aria-live="polite">{busy ? "Generating…" : "Image results"}</h2>
              {status}
              {error.includes("(402)") && (
                <div className="kc-actions">
                  <button onClick={() => go("Design")}>Design without AI</button>
                  <a href="https://aistudio.google.com/projects" target="_blank" rel="noopener noreferrer">Google AI Studio ↗</a>
                </div>
              )}
              {!busy && /birthday/i.test(prompt+" "+content) && (error || !outputs.length) && (
                <article>
                  <p>Birthday template · No AI request needed</p>
                  <button className="kc-main" onClick={() => edit(birthdayCard)}>Open birthday card in Design</button>
                  <img src={birthdayCard.src} alt="Birthday card with two young martial artists touching gloves" />
                </article>
              )}
              {!busy && /birthday/i.test(prompt+" "+content) && !outputs.length ? null : !outputs.length ? (
                <div className="kc-stage">
                  {busy ? <p role="status">Creating your artwork…</p> : <ImageIcon size={36} />}
                </div>
              ) : (
                outputs.map(o => (
                  <article key={o.name}>
                    <img src={o.src} alt={o.name} />
                    <p>
                      {o.name} · {o.saved ? "Saved to library" : "Save not confirmed — download to keep"}
                    </p>
                    <div className="kc-actions">{actions(o)}</div>
                  </article>
                ))
              )}
            </section>
          </div>
        ) : tab === "Library" ? (
          <section>
            <div className="kc-actions">
              <h2>School library</h2>
              <button disabled={busy} onClick={() => library.refetch()}>
                Refresh
              </button>
            </div>
            {status}
            {library.isLoading ? (
              <p>Loading images…</p>
            ) : library.isError ? (
              <p role="alert">Library unavailable. Refresh to try again.</p>
            ) : !library.data?.assets.length ? (
              <p>No images on this page. Save a design to add it here.</p>
            ) : (
              <div className="kc-library">
                {library.data.assets.map(a => (
                  <article key={a.id}>
                    {allowed(a.url) ? (
                      <img loading="lazy" src={a.url} alt={a.name} />
                    ) : (
                      <p>Preview unavailable</p>
                    )}
                    <p>{a.name}</p>
                    <div className="kc-actions">
                      {actions({ name: a.name, src: a.url, format: a.outputSize })}
                      <button
                        disabled={busy}
                        aria-label="Favorite"
                        aria-pressed={a.isFavorited}
                        onClick={() => modify(a.id, !a.isFavorited)}
                      >
                        <Star size={16} fill={a.isFavorited ? "currentColor" : "none"} />
                      </button>
                      <button aria-label="Remove from library" disabled={busy} onClick={() => modify(a.id)}>
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            <div className="kc-actions">
              <button disabled={!page || busy} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              Page {page + 1}
              <button disabled={busy || !library.data?.hasNext} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </div>
          </section>
        ) : (
          <div className="kc-brand">
            <BrandDnaPanel />
          </div>
        )}
      </div>
    </main>
  );
}
