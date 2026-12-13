import React from "react";
import { afterAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import KioskStudio from "@/pages/KioskStudioExact";
import Billing, { billingCsv } from "@/pages/Billing";
import BillingSuccess from "@/pages/BillingSuccess";
import Payment from "@/pages/Payment";
import Shop from "@/pages/Shop";
import Waiver from "@/pages/Waiver";

vi.stubGlobal("React", React);
afterAll(() => vi.unstubAllGlobals());
const route = vi.hoisted(() => ({ path: "/" }));
vi.mock("react-router-dom", () => {
  const Link = ({
    to,
    children,
  }: {
    to: string;
    children: React.ReactNode;
  }) => <a href={to}>{children}</a>;
  return {
    useNavigate: () => vi.fn(),
    useParams: () => ({}),
    useSearchParams: () => [
      new URL(route.path, "http://localhost").searchParams,
    ],
    Link,
    NavLink: Link,
  };
});
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 1, activeOrgId: 42 } }),
}));
vi.mock("@/contexts/ModalContext", () => ({
  useModal: () => ({ openSettings: vi.fn() }),
}));
vi.mock("@/contexts/ThemeContext", () => ({
  useTheme: () => ({ theme: "light" }),
}));
vi.mock("@/lib/trpc", () => {
  const query = (data: unknown) => ({ useQuery: () => ({ data }) });
  const action = { useMutation: () => ({}) };
  return {
    trpc: {
      useUtils: () => ({}),
      kioskManager: {
        getLocations: query([{ id: 3, name: "West", isActive: 1 }]),
        createLocation: action,
      },
      kioskDevice: {
        listByLocation: query([
          {
            id: 8,
            name: "Reception",
            slug: "west",
            isActive: 1,
            enabled: true,
          },
        ]),
        create: action,
        saveDraft: action,
        publish: action,
        update: action,
      },
      billing: {
        getOpenTuition: {
          useQuery: () =>
            route.path.includes("unavailable")
              ? { isError: true }
              : {
                  data: [
                    {
                      id: 51,
                      studentId: 7,
                      name: "Alex Example",
                      due: "2026-10-04",
                      amountCents: 11050,
                      overdue: true,
                    },
                    {
                      id: 52,
                      studentId: 8,
                      name: "Casey Example",
                      due: "2026-12-16",
                      amountCents: 1255,
                      overdue: false,
                    },
                  ],
                },
        },
      },
      paymentProvider: {
        getStatus: query({ provider: "FluidPay" }),
        getEvents: query({ events: [] }),
      },
      subscription: { verifyCheckoutSession: action },
      publicLead: {
        getSchool: query({ name: "West", org: 8 }),
        requestIntro: action,
      },
    },
  };
});
const render = (page: React.ReactNode, path = "/") => {
  route.path = path;
  return renderToStaticMarkup(page);
};

describe("commerce surfaces", () => {
  it("renders a usable editor for an existing device", () => {
    const html = render(<KioskStudio />);
    expect(html).toContain("/kiosk/west");
    expect(html).toContain("Save draft");
    expect(html).toContain("Publish changes");
  });
  it("does not fabricate revenue when events are empty", () => {
    const html = render(<Billing />);
    expect(html).toContain("No provider events");
    expect(html).not.toContain("$0");
  });
  it("shows only overdue entries on the dashboard’s deep link", () => {
    const html = render(<Billing />, "/billing?filter=overdue");
    expect(html).toContain("Overdue tuition");
    expect(html).toContain("Alex Example");
    expect(html).toContain("/students/7");
    expect(html).toContain("Oct 4, 2026");
    expect(html).toContain("$110.50 overdue");
    expect(html).not.toContain("Casey Example");
  });
  it("totals all open entries in the member UI’s currency units", () => {
    const html = render(<Billing />, "/billing");
    expect(html).toContain("Casey Example");
    expect(html).toContain("$123.05 open");
  });
  it("never reports a zero balance for unavailable tuition", () => {
    const html = render(<Billing />, "/billing?unavailable");
    expect(html).toContain("Tuition records are unavailable.");
    expect(html).not.toContain("No open tuition");
    expect(html).not.toContain("Export tuition CSV");
  });
  it("escapes formulas, quotes, newlines and commas in tuition exports", () => {
    const csv = billingCsv([
      ["=A1", " +A2", "@A3", "-A4", 'Lee, "D"', "line1\nline2"],
    ]);
    expect(csv).toBe(
      `"'=A1","' +A2","'@A3","'-A4","Lee, ""D""","line1\nline2"`
    );
  });
  it("does not trust return URL success or trial flags", () => {
    const html = render(<BillingSuccess />, "/billing/success?trial=true");
    expect(html).toContain("No checkout reference");
    expect(html).not.toContain("Trial active");
  });
  it.each([Payment, Shop, Waiver])(
    "requests a school before accepting contact information",
    Page => {
      expect(render(<Page />)).toContain("School link needed");
      const html = render(<Page />, "/?org=8");
      expect(html).toContain("Send request");
      expect(html).not.toMatch(/cardNumber|cvv|signatureData/);
    }
  );
});
