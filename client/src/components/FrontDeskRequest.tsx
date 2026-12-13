import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useSchoolLink } from "@/pages/LeadCapture";
import { trpc } from "@/lib/trpc";
import { Desk, Problem, Waiting } from "./Commerce";

const tasks = {
  "Merchandise request": {
    title: "Ask the pro shop",
    note: "Check availability with the front desk. This does not reserve items or place an order.",
    label: "Item",
    options: [
      "Uniform",
      "Belt",
      "Gloves",
      "Training pads",
      "School apparel",
      "Other equipment",
    ],
  },
  "Payment request": {
    title: "Get help with a payment",
    note: "Ask the school for a secure payment link or a billing review. No payment is taken here.",
    label: "How can we help?",
    options: [
      "Request an invoice link",
      "Request a receipt",
      "Review my balance",
      "Update my payment method",
    ],
  },
  "Waiver request": {
    title: "Get a waiver",
    note: "The front desk can provide the correct document. This request is not a signature or consent.",
    label: "Document",
    options: [
      "Adult participation waiver",
      "Parent or guardian waiver",
      "Copy of a previous waiver",
    ],
  },
};

export function useKioskTimeout(slug?: string, done = false) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!slug) return;
    let timer: number;
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => navigate("/kiosk/" + encodeURIComponent(slug), { replace: true }),
        done ? 8000 : 90000
      );
    };
    reset();
    const events = ["pointerdown", "keydown", "input"];
    events.forEach(e => window.addEventListener(e, reset));
    return () => {
      window.clearTimeout(timer);
      events.forEach(e => window.removeEventListener(e, reset));
    };
  }, [slug, done, navigate]);
}

export default function FrontDeskRequest({
  source,
}: {
  source: keyof typeof tasks;
}) {
  const scope = useSchoolLink();
  const valid =
    !!(scope.slug || scope.org || scope.location) &&
    scope.org !== 0 &&
    scope.location !== 0;
  const school = trpc.publicLead.getSchool.useQuery(scope, {
    enabled: valid,
    retry: false,
  });
  const send = trpc.publicLead.requestIntro.useMutation({
    retry: false,
    gcTime: 0,
  });
  const [error, setError] = useState("");
  const task = tasks[source],
    shop = source === "Merchandise request";
  const back = scope.slug
    ? "/kiosk/" + encodeURIComponent(scope.slug)
    : undefined;
  useKioskTimeout(scope.slug, send.isSuccess);
  if (!valid || school.isError)
    return (
      <Desk
        title="School link needed"
        note="Scan your school’s QR code or ask the front desk for a current link."
      >
        {valid && (
          <button className="dc-btn" onClick={() => school.refetch()}>
            Try again
          </button>
        )}
        <Link className="dc-link" to="/kiosk-home">
          Open a kiosk
        </Link>
      </Desk>
    );
  if (!school.data)
    return (
      <Desk title={task.title}>
        <Waiting text="Confirming your school…" />
      </Desk>
    );
  const site = school.data;
  if (send.data?.success)
    return (
      <Desk
        brand={site.name}
        title="Request received"
        note="The school has your request and contact details."
      >
        <CheckCircle2 size={32} />
        <Link className="dc-btn primary" replace to={back || "/"}>
          Done
        </Link>
      </Desk>
    );
  return (
    <Desk
      title={task.title}
      brand={site.locationName || site.name}
      note={task.note}
      back={back}
    >
      <form
        autoComplete={back ? "off" : "on"}
        onSubmit={e => {
          e.preventDefault();
          if (send.isPending) return;
          const data = new FormData(e.currentTarget),
            field = (key: string) => String(data.get(key) || "").trim();
          const firstName = field("firstName"),
            lastName = field("lastName"),
            phone = field("phone"),
            email = field("email");
          if (!firstName || !lastName)
            return setError("Enter your first and last name.");
          if (!phone && !email)
            return setError("Add a phone number or email for the front desk.");
          if (phone && phone.replace(/\D/g, "").length < 7)
            return setError("Check the phone number or use email instead.");
          setError("");
          const message = shop
            ? field("topic") +
              " · Quantity " +
              field("count") +
              " · Size " +
              field("size")
            : field("topic");
          send.mutate({
            ...scope,
            org: site.org,
            location: site.location ?? undefined,
            source,
            firstName,
            lastName,
            email: email || undefined,
            phone: phone || undefined,
            message,
            website: field("website"),
          });
        }}
      >
        <label>
          {task.label}
          <select name="topic">
            {task.options.map(o => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
        {shop && (
          <div className="dc-pair">
            <label>
              Size
              <select name="size">
                {[
                  "Ask staff",
                  "Youth",
                  "XS",
                  "S",
                  "M",
                  "L",
                  "XL",
                  "XXL",
                  "One size",
                ].map(s => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Quantity
              <input
                type="number"
                required
                min={1}
                max={20}
                name="count"
                defaultValue="1"
              />
            </label>
          </div>
        )}
        <div className="dc-pair">
          <label>
            First name
            <input required name="firstName" maxLength={100} />
          </label>
          <label>
            Last name
            <input required name="lastName" maxLength={100} />
          </label>
        </div>
        <div className="dc-pair">
          <label>
            Email
            <input name="email" type="email" maxLength={320} />
          </label>
          <label>
            Phone
            <input
              name="phone"
              type="tel"
              maxLength={20}
              pattern="[+() .0-9\-]+"
            />
          </label>
        </div>
        <input
          hidden
          style={{ display: "none" }}
          name="website"
          autoComplete="off"
          tabIndex={-1}
        />
        <p>
          Leave an email or phone number for follow-up. Never enter card or
          banking details.
        </p>
        {(error || send.isError) && (
          <Problem
            text={
              error ||
              "Receipt could not be confirmed. Ask the front desk before submitting again."
            }
          />
        )}
        <button className="dc-btn primary" disabled={send.isPending}>
          {send.isPending ? "Sending…" : "Send request"}
          <ArrowRight size={16} />
        </button>
      </form>
    </Desk>
  );
}
