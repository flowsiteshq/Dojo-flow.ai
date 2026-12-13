import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Building2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { AccountFrame, planQuery } from "./AccountAccess";

export default function SelectOrganization() {
  const [params] = useSearchParams();
  const plan = planQuery(params);
  // Re-read authorized memberships so refreshes and direct links work.
  const account = trpc.auth.getCurrentUser.useQuery(undefined, {
    retry: false,
    staleTime: 0,
  });
  const choose = trpc.auth.selectOrganization.useMutation({
    onSuccess: () => window.location.replace(plan ? "/pricing" + plan : "/dashboard/command-center"),
  });
  const organizations = account.data?.organizations ?? [];
  return (
    <AccountFrame title="Choose your workspace">
      {account.isLoading ? (
        <p role="status">Loading your schools…</p>
      ) : account.isError ? (
        <>
          <p role="alert" className="dfw-error">
            Couldn’t load your schools.
          </p>
          <button className="dfw-btn" onClick={() => account.refetch()}>
            Try again
          </button>
        </>
      ) : !account.data ? (
        <>
          <p>Sign in to see your schools.</p>
          <Link to={"/owner" + plan} className="dfw-btn">
            Sign in
          </Link>
        </>
      ) : organizations.length ? (
        <>
          <div className="dfw-schools">
            {organizations.map(org => (
              <button
                key={org.id}
                disabled={choose.isPending}
                onClick={() => choose.mutate({ organizationId: org.id })}
              >
                <Building2 size={21} />
                <span>
                  {org.name}
                  <small>
                    {org.role}
                    {org.id === account.data?.activeOrgId && " · Current"}
                  </small>
                </span>
                <ArrowRight size={18} />
              </button>
            ))}
          </div>
          {choose.isError && (
            <p role="alert" className="dfw-error">
              Couldn’t open that workspace. Check your access and try again.
            </p>
          )}
        </>
      ) : account.data.role === "owner" ? (
        <>
          <p>Finish setting up your school before you continue.</p>
          <Link className="dfw-btn" to={"/owner/onboarding" + plan}>
            Set up your school
          </Link>
        </>
      ) : (
        <p>
          No schools are linked to this account. Ask a school owner to add you.
        </p>
      )}
      {account.data && (
        <Link to={"/owner" + plan}>Sign in with another account</Link>
      )}
    </AccountFrame>
  );
}
