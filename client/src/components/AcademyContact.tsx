import { Mail, MessageCircle, Phone } from "lucide-react";

export function ContactActions({
  phone,
  email,
}: {
  phone?: string | null;
  email?: string | null;
}) {
  const digits = phone?.replace(/[^0-9+]/g, "");
  const address = email?.trim();
  if (!digits && !address) return null;
  return (
    <div className="ac-wrap">
      {digits && (
        <>
          <a
            href={"tel:" + digits}
            className="df-student-secondary"
            title={phone || undefined}
          >
            <Phone size={15} />
            Call
          </a>
          <a href={"sms:" + digits} className="df-student-secondary">
            <MessageCircle size={15} />
            Text
          </a>
        </>
      )}
      {address && (
        <a
          href={"mailto:" + encodeURIComponent(address).replace("%40", "@")}
          className="df-student-secondary"
          title={address}
        >
          <Mail size={15} />
          Email
        </a>
      )}
    </div>
  );
}
