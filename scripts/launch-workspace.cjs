// Run against a disposable local production build only. No external requests.
const fs = require("node:fs"),
  path = require("node:path");
const { chromium: pw } = require("playwright");
const options = { headless: true, args: ["--enable-unsafe-swiftshader"] };
if (process.env.CHROMIUM_BIN) options.executablePath = process.env.CHROMIUM_BIN;
const output = fs.mkdtempSync(
  path.join(require("node:os").tmpdir(), "dojo-qa-")
);
console.log("Results:", output);
const app = __dirname + "/../dist/public";
const who = {
  id: 2,
  activeOrgId: 5,
  organizationRole: "owner",
  name: "Alex Morgan",
  email: "alex@example.com",
  role: "owner",
  organizations: [{ id: 5, name: "MyDojo Martial Arts", role: "owner" }],
};
const row = {
  id: 22,
  first: "Jordan",
  last: "Rivera",
  status: "New Lead",
  due: null,
};
const daily = {
  school: "MyDojo Martial Arts",
  date: "2026-12-13",
  lessons: [
    {
      id: 1,
      startTime: "16:00",
      room: "Main Dojo",
      instructor: "M. Bryant",
      name: "Dragon Kids",
      capacity: 24,
      enrolled: 17,
    },
    {
      id: 2,
      startTime: "18:00",
      room: "Studio B",
      instructor: "L. Chen",
      name: "Adult Kickboxing",
      capacity: 16,
      enrolled: 10,
    },
  ],
  followups: [
    row,
    {
      ...row,
      id: 23,
      first: "Emery",
      last: "Walker",
      status: "Intro Scheduled",
      due: "2026-12-13",
    },
    {
      ...row,
      id: 25,
      first: "Lee",
      last: "Wong",
      status: "Contact Made",
      due: "2026-12-12",
    },
  ],
};
const records = {
  "auth.me": who,
  "auth.getCurrentUser": who,
  "kai.settings.getDojoSettings": { setupCompleted: 1 },
  "kai.settings.getSettings": {
    setupCompleted: 1,
    timezone: "America/Chicago",
    businessName: daily.school,
  },
  "workspace.today": daily,
  "workspace.ranks": {
    editable: true,
    items: [
      {
        ...row,
        current: "White",
        program: "Dragon Kids",
        plan: null,
        progress: null,
      },
    ],
  },
  "workspace.find": { people: [row], courses: [], prospects: [] },
  "dashboard.getKaiOverview": {
    activeMembers: 128,
    totalMembers: 144,
    atRisk: 4,
    pastDue: 3,
    funnel: [1, 2, 3, 1, 3, 4],
    schedule: { todayClasses: 2, weeklyClasses: 14 },
  },
  "credits.getBalance": {
    creditsRemaining: 700,
    creditsUsed: 300,
    planAllowance: 1000,
    warningLevel: "none",
  },
  "subscription.getBillingSnapshot": {
    planName: "School plan",
    status: "active",
    monthlyCreditsIncluded: 1000,
    stripeCustomerId: "fixture",
    stripeSubscriptionId: "fixture",
  },
  "subscription.getDefaultPaymentMethod": {
    brand: "visa",
    last4: "4242",
    expMonth: 8,
    expYear: 2030,
  },
  "navBadges.getActionableCounts": { leads: 3 },
  "tutorial.getStatus": { completed: {} },
  "floorPlans.getAll": [],
  "floorPlans.getLocations": [],
  "leads.getByStatus": {},
  "students.getAnalytics": {},
  "students.getListWithFilters": { students: [], total: 0 },
  "kai.programs.list": [],
  "classes.getAll": [],
  "classes.getInstructors": [],
  "staff.getAll": [],
  "kai.getConversations": [],
  "dashboard.stats": { total_students: 128, todays_classes: [], alerts: [] },
};
(async () => {
  const browser = await pw.launch(options);
  try {
    const page = await browser.newPage();
    let errors = [],
      miss = new Set(),
      n = 0;
    page.on("pageerror", err => {
      errors.push(err.message);
      console.log("ERROR", err.message.slice(0, 200));
    });
    page.on("console", msg => {
      if (msg.type() === "error" && !msg.text().includes("resource"))
        console.log("console", msg.text().slice(0, 150));
    });
    await page.route("**/*", async r => {
      const url = new URL(r.request().url()),
        p = decodeURIComponent(url.pathname);
      if (url.hostname !== "localhost") return r.abort();
      if (p.startsWith("/api/trpc/")) {
        const responses = p
          .split("/")[3]
          .split(",")
          .map(method => {
            if (!Object.hasOwn(records, method)) miss.add(method);
            return { result: { data: { json: records[method] ?? null } } };
          });
        return r.fulfill({
          json: url.searchParams.has("batch") ? responses : responses[0],
        });
      }
      if (p.startsWith("/api")) return r.fulfill({ json: {} });
      const path =
        fs.existsSync(app + p) && fs.statSync(app + p).isFile()
          ? app + p
          : app + "/index.html";
      return r.fulfill({ path });
    });
    page.setDefaultTimeout(9000);
    await page.addInitScript(() => {
      localStorage.setItem("dojoflow-cookie-consent", "declined");
      localStorage.setItem(
        "dojoFlowTheme",
        new URLSearchParams(location.search).get("theme") || "light"
      );
    });
    for (const [w, h, theme] of [
      [1440, 900, "light"],
      [390, 844, "dark"],
      [320, 670, "cinematic"],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      const visit = async (path, select) => {
        console.log("visit", w, path);
        await page.goto("http://localhost" + path + "?theme=" + theme, {
          waitUntil: "domcontentloaded",
        });
        await page
          .locator(select)
          .first()
          .waitFor({ state: "visible" })
          .catch(async e => {
            console.log(
              "oops",
              await page.locator("body").innerText(),
              page.url()
            );
            throw e;
          });
        await page.waitForTimeout(180);
        const state = await page.evaluate(() => ({
          over: document.documentElement.scrollWidth - innerWidth,
          nav: [
            ...document.querySelectorAll(".df-dock a,.df-dock button"),
          ].filter(x => x.offsetWidth).length,
          top: document.querySelector(".df-top")?.getBoundingClientRect().right,
          dupes: document.querySelectorAll(".df-top").length,
        }));
        if (
          state.over > 1 ||
          state.top > w + 1 ||
          state.dupes !== 1 ||
          state.nav !== (w > 970 ? 12 : 5)
        )
          throw Error(path + ": " + JSON.stringify(state));
        n++;
      };
      await visit("/dashboard/command-center", ".df-welcome");
      await page.screenshot({ path: output + "/df-today-" + w + ".png" });
      await page.keyboard.press("Control+k");
      await page.locator(".df-query input").fill("Jordan");
      await page
        .locator(".df-finder")
        .getByText("Jordan Rivera", { exact: true })
        .last()
        .waitFor();
      await page.keyboard.press("Escape");
      await page.locator(".df-finder").waitFor({ state: "hidden" });
      await page.locator(".df-dock button").click();
      await page
        .locator(".df-finder")
        .getByText("Belt reviews", { exact: true })
        .click();
      await page.getByText("Set requirements").click();
      if (!(await page.locator("dialog[open]").isVisible()))
        throw Error("rank dialog");
      await page.screenshot({ path: output + "/df-review-" + w + ".png" });
      await page.keyboard.press("Escape");
      await visit("/settings", ".df-settings-grid");
      await page.getByText("Appearance", { exact: true }).click();
      await page.locator(".df-themes button").first().click();
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "light"
      );
      const settings = page.locator(".df-settings-grid");
      await settings.getByRole("button", { name: "Kai credits" }).click();
      await settings.getByText(/300 used this period/).waitFor();
      await settings.locator('a[href="/billing/credits"]').waitFor();
      await settings.getByRole("button", { name: "Subscription" }).click();
      await settings.getByText(/ending in 4242/).waitFor();
      await settings.locator('a[href="/subscription"]').waitFor();
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1
        )
      )
        throw Error("Overflow in billing settings");
      await visit("/security", ".df-page h1");
      await visit("/receptionist", ".df-page h1");
      await visit("/floor-plans", ".df-dock");
      await page.screenshot({ path: output + "/df-floor-" + w + ".png" });
      await visit("/classes", ".df-dock");
      await page.screenshot({ path: output + "/df-classes-" + w + ".png" });
      console.log("OK", w, n);
    }
    console.log("Unstubbed:", [...miss].join(","));
    if (miss.size || errors.length)
      throw Error(
        errors.length + " script errors; " + miss.size + " missing fixtures"
      );
  } catch (e) {
    console.error(String(e).slice(0, 1100));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
