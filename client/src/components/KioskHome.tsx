import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CircleCheck, UserRoundPlus } from "lucide-react";
import { DEFAULT_KIOSK_CONFIG, type KioskConfig } from "@shared/kioskConfig";
import "./Commerce.css";

export default function KioskHome({
  locationName,
  locationSlug,
  config = DEFAULT_KIOSK_CONFIG,
  preview = false,
}: {
  locationName?: string;
  locationSlug?: string;
  config?: KioskConfig;
  preview?: boolean;
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(id);
  }, []);
  const slug = encodeURIComponent(locationSlug || "");
  const content = { ...DEFAULT_KIOSK_CONFIG.content, ...config.content };
  const choices = [
    {
      key: "checkin",
      icon: CircleCheck,
      label: content.tileLeft?.title || "Check in",
      note: "Record a front desk visit",
      visible: config.behavior?.showMemberLogin !== false,
    },
    {
      key: "new-student",
      icon: UserRoundPlus,
      label: content.tileRight?.title || "New visitor",
      note: "Request an introductory class",
      visible: config.behavior?.showNewStudent !== false,
    },
  ];
  return (
    <div
      className={"dc-kiosk" + (preview ? " preview" : "")}
      style={{ fontFamily: config.theme?.fontFamily || "inherit" }}
    >
      <header>
        <strong>{locationName}</strong>
        {config.layout?.showClock !== false && (
          <time>
            {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          </time>
        )}
      </header>
      <section>
        <h1>{content.headline}</h1>
        <p>{content.subtext}</p>
        <div className="dc-kiosk-options">
          {choices
            .filter(c => c.visible)
            .map(({ key, icon: Icon, label, note }) => (
              <Link key={key} to={"/kiosk/" + slug + "/" + key}>
                <div>
                  <Icon
                    size={34}
                    style={{ color: config.theme?.accentColor }}
                  />
                  <ArrowUpRight size={22} />
                </div>
                <strong>{label}</strong>
                <span>{note}</span>
              </Link>
            ))}
        </div>
      </section>
      {config.layout?.showInfoBar !== false && (
        <nav aria-label="Front desk">
          <Link to={"/waiver?slug=" + slug}>Waivers</Link>
          <Link to={"/payment?slug=" + slug}>Billing help</Link>
          <Link to={"/shop?slug=" + slug}>Pro shop</Link>
        </nav>
      )}
    </div>
  );
}
