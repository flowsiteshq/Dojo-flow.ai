import { useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, CircleCheck, MapPin, Building2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import "@/components/GrowthWorkspace.css";

export type InterestSource =
  | "Enrollment"
  | "New visitor"
  | "Website"
  | "Referral"
  | "Merchandise request"
  | "Payment request"
  | "Waiver request";
function readId(raw: string | null) {
  return raw === null ? undefined : /^[1-9]\d*$/.test(raw) ? Number(raw) : 0;
}
export function useSchoolLink() {
  const [params] = useSearchParams(),
    path = useParams();
  const slug = path.locationSlug || path.slug || params.get("slug") || undefined;
  const org = readId(params.get("org") ?? params.get("organizationId"));
  const location = readId(params.get("location") ?? params.get("locationId"));
  return { org, location, slug };
}
export function SchoolInterestForm({ source = "Website" }: { source?: InterestSource }) {
  const scope = useSchoolLink(),
    valid = !!(scope.org || scope.location || scope.slug) && scope.org !== 0 && scope.location !== 0;
  const school = trpc.publicLead.getSchool.useQuery(scope, { enabled: valid, retry: false });
  const submit = trpc.publicLead.requestIntro.useMutation({ retry: false });
  const [problem, setProblem] = useState("");
  const kiosk = !!useParams().locationSlug;
  const title =
    source === "Enrollment"
      ? "Request enrollment"
      : source === "Referral"
        ? "Try a class with a friend"
        : source === "New visitor"
          ? "Visit the school"
          : source === "Website"
            ? "Request an intro class"
            : source;
  const back = kiosk ? "/kiosk/" + encodeURIComponent(scope.slug || "") : "/";
  const handle = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!school.data || submit.isPending) return;
    const data = new FormData(e.currentTarget);
    const field = (name: string) => String(data.get(name) || "").trim();
    if (!field("email") && !field("phone")) {
      setProblem("Enter an email address or phone number so the school can respond.");
      return;
    }
    if (field("phone") && (!/^[+() .\d-]+$/.test(field("phone")) || field("phone").replace(/\D/g, "").length < 7)) {
      setProblem("Check the phone number or use email instead.");
      return;
    }
    setProblem("");
    submit.mutate({
      ...scope,
      org: school.data.org,
      location: school.data.location ?? undefined,
      source,
      firstName: field("firstName"),
      lastName: field("lastName"),
      email: field("email") || undefined,
      phone: field("phone") || undefined,
      program: field("program") || undefined,
      message: field("message") || undefined,
      website: field("website"),
    });
  };
  return (
    <main className="gf gf-public" data-growth="light">
      <div className="gf-card gf-paper">
        {!valid || school.isError ? (
          <>
            <h1>School link needed</h1>
            <p>Open the invitation from your school, or ask the front desk for a current link.</p>
            {valid && (
              <button className="gf-btn" onClick={() => school.refetch()}>
                Try again
              </button>
            )}
            <Link to={back} className="gf-more">
              Return home
            </Link>
          </>
        ) : !school.data ? (
          <p role="status">Confirming your school…</p>
        ) : (
          <>
            <div className="gf-brand">
              <span className="gf-brand-icon">
                <Building2 size={21} />
              </span>
              {school.data.name}
            </div>
            {school.data.locationName && (
              <p>
                <MapPin size={15} /> {school.data.locationName}
              </p>
            )}
            {submit.isSuccess ? (
              <div role="status" className="gf-stack">
                <CircleCheck size={36} />
                <h1>Request received</h1>
                <p>The school has your contact details. No booking, payment or enrollment has been confirmed.</p>
                <Link className="gf-btn gf-primary" to={back}>
                  Done
                </Link>
                {kiosk && (
                  <button className="gf-btn" onClick={() => submit.reset()}>
                    New visitor
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handle} className="gf-stack" autoComplete={kiosk ? "off" : "on"}>
                <h1>{title}</h1>
                <p>Enter your own details or a parent’s contact information. The school will confirm availability.</p>
                <div className="gf-pair">
                  <label>
                    First name
                    <input required maxLength={100} name="firstName" />
                  </label>
                  <label>
                    Last name
                    <input required maxLength={100} name="lastName" />
                  </label>
                </div>
                <div className="gf-pair">
                  <label>
                    Email
                    <input type="email" name="email" maxLength={320} />
                  </label>
                  <label>
                    Phone
                    <input type="tel" name="phone" maxLength={20} />
                  </label>
                </div>
                <small>One contact method is required.</small>
                {!source.endsWith("request") && (
                  <label>
                    Program interest (optional)
                    <input name="program" maxLength={100} placeholder="Karate, kickboxing, or another program" />
                  </label>
                )}
                <label>
                  Questions or time preferences (optional)
                  <textarea
                    rows={3}
                    name="message"
                    maxLength={1500}
                    placeholder="Do not include payment or private medical details."
                  />
                </label>
                <input
                  hidden
                  name="website"
                  style={{ display: "none" }}
                  aria-hidden="true"
                  autoComplete="off"
                  tabIndex={-1}
                />
                {(problem || submit.error) && (
                  <p className="gf-error" role="alert">
                    {problem || "We could not confirm receipt. Check your information or contact the front desk."}
                  </p>
                )}
                <button disabled={submit.isPending} type="submit" className="gf-btn gf-primary">
                  {submit.isPending ? "Submitting…" : "Send request"}
                  <ArrowRight size={16} />
                </button>
                {kiosk && (
                  <Link to={back} className="gf-btn">
                    Cancel
                  </Link>
                )}
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
export function LeadCapture() {
  const [params] = useSearchParams();
  return <SchoolInterestForm source={params.get("ref") === "friend" ? "Referral" : "Website"} />;
}
