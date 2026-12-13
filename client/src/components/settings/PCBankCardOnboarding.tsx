import { ArrowUpRight } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import { Problem, Waiting } from "@/components/Commerce";

export default function PCBankCardOnboarding({
  onBack,
}: {
  onBack?: () => void;
}) {
  const { theme } = useTheme();
  const status = trpc.pcBankCard.getStatus.useQuery(undefined, {
    retry: false,
  });
  const app = status.data;
  return (
    <div className="df-commerce" data-df={theme}>
      <section className="dc-panel">
        <h2>PC Bank Card</h2>
        {status.isError ? (
          <Problem
            text="Couldn’t load the merchant application."
            onRetry={() => status.refetch()}
          />
        ) : !app ? (
          <Waiting />
        ) : (
          <>
            {app.started && (
              <p>
                Last recorded status:{" "}
                {app.status.toLowerCase().replaceAll("_", " ")}
                {app.submittedAt
                  ? " · " + new Date(app.submittedAt).toLocaleDateString()
                  : ""}
              </p>
            )}
            <p>
              Complete your merchant application directly with the processor. Do
              not send bank details, identification or tax information through
              DojoFlow.
            </p>
            {app.url ? (
              <a
                href={app.url}
                target="_blank"
                rel="noopener noreferrer"
                className="dc-btn primary"
              >
                Open processor site <ArrowUpRight size={17} />
              </a>
            ) : (
              <p>
                Contact the processor for a secure application link. No online
                link is configured for this installation.
              </p>
            )}
          </>
        )}
        {onBack && (
          <button className="dc-btn" onClick={onBack}>
            Back
          </button>
        )}
      </section>
    </div>
  );
}
