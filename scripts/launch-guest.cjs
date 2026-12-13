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
const list = fs
  .readFileSync(__dirname + "/../client/src/routes/appRoutes.tsx", "utf8")
  .split("\n")
  .filter(l => l.trim().startsWith('{ path: "/'))
  .map(l => l.split('"')[1]);
const base = "http://127.0.0.1:3286";
(async () => {
  const b = await pw.launch(options);
  const results = [];
  try {
    const worker = async () => {
      const page = await b.newPage({ viewport: { width: 390, height: 844 } });
      let errors = [];
      await page.route("**/*", r =>
        new URL(r.request().url()).origin === base ? r.continue() : r.abort()
      );
      page.on("pageerror", e => errors.push(e.message.slice(0, 100)));
      page.setDefaultTimeout(4600);
      while (list.length) {
        const original = list.shift(),
          path = original
            .replace(/:locationSlug|:slug/g, "demo-school")
            .replace(/:\w+/g, "1");
        errors = [];
        try {
          await page.goto(base + path, { waitUntil: "domcontentloaded" });
          await page.waitForFunction(() => {
            const t = document.body.innerText.trim();
            return (
              t.length > 8 &&
              !/^(Opening |Checking |Loading|Verifying|Redirecting|Signing|Please wait)/i.test(
                t
              )
            );
          });
          await page.waitForTimeout(120);
        } catch (e) {
          errors.push(String(e).slice(0, 50));
        }
        const state = await page
          .evaluate(() => ({
            final: location.pathname,
            wide: document.documentElement.scrollWidth > innerWidth + 2,
            summary: document.body.innerText
              .trim()
              .replace(/\s+/g, " ")
              .slice(0, 80),
          }))
          .catch(() => ({ summary: "navigating" }));
        const r = { original, ...state, errors };
        if (
          !state.final ||
          errors.length ||
          state.wide ||
          /unexpected error|couldn.t load this page|something went wrong/i.test(
            state.summary
          )
        ) {
          console.log(JSON.stringify(r));
          process.exitCode = 1;
        }
        results.push(r);
        fs.writeFileSync(output + "/guest-log.json", JSON.stringify(results));
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    console.log("Visits", results.length);
    if (!results.length) throw Error("No routes loaded");
  } finally {
    await b.close();
  }
})();
