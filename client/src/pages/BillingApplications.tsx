import { Link, useLocation } from "react-router-dom";
import { CreditCard, FileCheck2, ArrowUpRight } from "lucide-react";
import { Ledger, Problem, Waiting } from "@/components/Commerce";
import { useModal } from "@/contexts/ModalContext";
import { trpc } from "@/lib/trpc";

export default function BillingApplications() {
  const { openSettings } = useModal();
  const { pathname } = useLocation();
  const processor = trpc.paymentProvider.getStatus.useQuery(undefined, {
    retry: false,
  });
  const application = trpc.pcBankCard.getStatus.useQuery(undefined, {
    retry: false,
  });
  const app = application.data;
  return (
    <Ledger
      title="Payment processing"
      note="Connect a merchant account for school payments. Your DojoFlow subscription is separate."
    >
      {pathname.includes("stripe") && (
        <section className="dc-panel">
          <h2>Stripe billing</h2>
          <p>
            Manage your DojoFlow payment method and invoices through the hosted
            subscription portal.
          </p>
          <Link className="dc-link" to="/subscription">
            View subscription →
          </Link>
        </section>
      )}
      <div className="dc-grid">
        <section className="dc-panel">
          <CreditCard size={24} />
          <h2>FluidPay</h2>
          {processor.isError ? (
            <Problem
              text="Connection status unavailable."
              onRetry={() => processor.refetch()}
            />
          ) : processor.isLoading ? (
            <Waiting />
          ) : (
            <>
              <p>
                {processor.data?.connected
                  ? "Connected · " + processor.data.environment
                  : "Link your existing merchant account or review connection settings."}
              </p>
              {processor.data?.lastVerifiedAt && (
                <p>
                  Last checked{" "}
                  {new Date(processor.data.lastVerifiedAt).toLocaleString()}
                </p>
              )}
              <button
                className="dc-btn primary"
                onClick={() => openSettings("payments")}
              >
                Payment settings <ArrowUpRight size={16} />
              </button>
            </>
          )}
        </section>
        <section className="dc-panel">
          <FileCheck2 size={24} />
          <h2>PC Bank Card</h2>
          {application.isError ? (
            <Problem
              text="Application status unavailable."
              onRetry={() => application.refetch()}
            />
          ) : !app ? (
            <Waiting />
          ) : (
            <>
              <div>
                <span className="dc-pill">
                  {app.started
                    ? app.status.toLowerCase().replaceAll("_", " ")
                    : "Not started"}
                </span>
              </div>
              {app.available ? (
                <button
                  className="dc-btn"
                  onClick={() => openSettings("pc-bank-card")}
                >
                  {app.started ? "View application" : "Start application"}
                </button>
              ) : (
                <p>
                  Online applications are not configured. Contact your payment
                  processor for its secure application link.
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </Ledger>
  );
}
