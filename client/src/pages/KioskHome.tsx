import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Desk } from "@/components/Commerce";

export default function KioskHome() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const slug = params.get("slug");
  if (slug)
    return <Navigate replace to={"/kiosk/" + encodeURIComponent(slug)} />;
  return (
    <Desk
      title="Open a kiosk"
      note="Scan the school’s kiosk QR code or enter the last part of its kiosk link."
    >
      <form
        onSubmit={event => {
          event.preventDefault();
          const code = String(
            new FormData(event.currentTarget).get("code")
          ).trim();
          if (code) navigate("/kiosk/" + encodeURIComponent(code));
        }}
      >
        <label>
          Kiosk code
          <input
            required
            name="code"
            maxLength={255}
            pattern="[a-zA-Z0-9_\-]+"
            autoCapitalize="off"
            autoCorrect="off"
          />
        </label>
        <button className="dc-btn primary">Open kiosk</button>
      </form>
      <Link to="/kiosk-manager" className="dc-link">
        Manage school kiosks →
      </Link>
    </Desk>
  );
}
