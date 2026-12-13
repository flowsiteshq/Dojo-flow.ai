# DojoFlow · school workspace release review

**Review build, December 13, 2026. Not a production deployment.** This change targets the Railway baseline `7032b0d`. Keep the live release in place until the checks below pass in an isolated school environment. The app starts database migrations at boot. Do not connect a preview, review app or local build to a live database or production secrets.

[Competitive workflow comparison](competitive-audit.md) · [Guest route checks](route-checks.md) · [Campaign and intake configuration](../../GROWTH_WORKFLOWS.md)

## Preview

These are Chromium captures of the compiled app with synthetic school records and mock API responses, not design renders or live metrics.

![Daily schedule, roster exceptions, follow-ups and actions](today-desktop.png)

[Mobile night view](today-mobile.png) · [Class schedule](classes.png) · [Belt review](belt-review.png) · [Floor Studio](floor-studio.png)

## What to try

| Start here | New workflow | Boundary |
|---|---|---|
| Today | Open a class, review absence and tuition exceptions, work the follow-up list or start a new record. Use Ctrl/Cmd + K or More for school search and actions. | Today is the staff landing view; Kai is still a separate destination. No class or outreach is created simply by visiting. |
| Students and Leads | Switch between roster filters, lead pipeline and orbit, record a trial appointment, cancel it or convert a lead to a student. | Trials are internal appointments, not capacity reservations or sent reminders. Archived students can be restored. |
| Classes and Belt reviews | Navigate the schedule, check attendance, review the class queue in arrival order, and set progress criteria for instructors. | Admission is staff-controlled. Eligibility is for review, not automatic promotion. A kiosk visit is not proof of class attendance. |
| Floor Studio and kiosk | Open the 2D/3D room, review dimensions and clearances, switch appearance and preview the kiosk. | Floor estimates are not a safety certification. Check the physical installation separately. |
| Staff and Operations | Review roles, instructor assignments, programs, events, waiver records and merchandise. Export calendar events. | No claim of a signed waiver just because someone opened a form. Unassigned inventory is hidden. |
| Member portal | Activate with the roster email, view schedule, recorded attendance, rank and tuition, and send an in-app message. | Separate sessions. Ambiguous shared addresses require staff help. Multi-child household switching and consolidated invoicing are not implemented. |
| Marketing, Creative and Inbox | Create an intro link, collect consent, set timed staff follow-ups, prepare a design and post a portal announcement. | SMS and email campaigns are drafts, not a delivery service. No background mass sends. Staff @mentions in Kai are context only, not a delivered staff message. |
| Billing and Reports | Review recorded tuition and past-due items, export scoped CSVs, or hand off to a configured provider. | Reports use UTC periods. No unverified card capture, retry or paid status. Public enrollment, waiver, retail and payment requests are handoffs rather than completed transactions. |
| Access, setup and platform admin | Use sign-in, account recovery, verified school selection, setup checklist, theme, session controls and review console. | Platform views are largely read-only. Former mock OTP sign-in and old recovery links are retired. Affected owners must request a new email link. |
| Kai | Review recent conversations, use the school summary when no provider is available and retry a failed prompt without losing the draft. | Connected AI, voice, storage and provider costs require independent tests. |

## What passed locally

- A fresh copy built with Vite and esbuild. The local server returned HTTP 200 for the Students shell, a null identity for an anonymous session, and 401 for the protected Today query. A successful HTML response is not a successful student query.
- The selected launch suite passed 120 tests across 18 files. These cover rules, access boundaries, components and mocked flows. They are not the entire historical suite.
- [141 distinct route patterns](route-checks.md) loaded without a detected exception or horizontal overflow in a 390 px guest browser. This includes sign-in gates, aliases and unavailable-record states.
- 18 main workspace layout checks across 1440 px light, 390 px night and 320 px cinema screens. The fixture run also tested search, Escape, navigation to Belt reviews, opening the requirements dialog changing appearance, and reviewing credit and subscription information. No unhandled page exception or missing API fixture in that run.
- No live account, payment, email, SMS, enrollment or production database change was used to test this release. No vendor parity, accessibility certification or independent security assessment is implied.

## Reproduce in isolation

Use a disposable clone. The validation installation used npm with `--legacy-peer-deps --ignore-scripts`, not the pinned pnpm graph. Do not commit the generated npm lockfile. Repeat in CI with the repository's pinned package manager and lockfile before approval. Some bundles trigger size warnings. The [full TypeScript check](typecheck.md) still fails: 915 diagnostics versus 1,476 on the baseline using the same compiler and ES2022 target. Legacy tests include expectations for replaced flows.

1. Build: `npm run build`. Run the focused suite: `npx vitest run --config vitest.launch.config.ts`. Run `npm run check` separately; bundling does not typecheck.
2. Make Playwright and its Chromium available to Node in the isolated test environment (or supply a compatible executable via CHROMIUM_BIN). Run `node scripts/launch-workspace.cjs` from the build root. It serves the compiled files through browser interception, blocks remote requests, substitutes test APIs and writes captures to a temporary directory.
3. Start a **disposable, credential-free** server with an isolated random JWT_SECRET, NODE_ENV=production and PORT=3286, with no database URL or provider keys. Run `node dist/index.js` and then `node scripts/launch-guest.cjs` in a second terminal. Stop the server after the run. The route test requires an unused port and a fresh anonymous context.
4. In a separate **staging** environment, run `node --import tsx scripts/launchPreflight.ts` with STAGING_DATABASE_URL set to a read-only staging account. This command does not boot the application. It checks selected configuration, columns and inconsistent record counts without displaying secrets or record contents. Only its missing-configuration failure path was exercised locally. A pass is not a provider or authentication test.

## Release gates · do not merge to the live branch yet

1. **Data and rollback.** Back up and restore to isolated staging, remove personal data and use two synthetic schools. Review all startup DDL before starting the server. The waitlist and three growth tables are additive. Apply the [manual merchandise migration](../../migrations/20261213_merchandise_ownership.sql) only if needed; verify inventory ownership explicitly. Never assign legacy rows to the first school. Validate historical balances, class counts and memberships. Rehearse application rollback and independent database recovery; code rollback does not undo DDL.
2. **Sign-in and privacy.** Use separate staging signing keys, a verified test email sender and a test recipient allowlist. Verify legacy owner recovery before retiring old access. Test cookies over HTTPS, password and Google sign-in where enabled, reset expiry, school switching, revoked access, member and kiosk isolation, staff roles, read-only accounts, platform admin, exports and direct links. Verify no cross-school visibility after switching accounts. Test two children with one guardian without merging unrelated identities.
3. **One whole school day.** Record an inquiry, try duplicate submission, follow up, schedule and cancel a trial, convert once, enroll the final seat concurrently, queue the next student, free a seat, admit manually, take attendance and verify rank progress. Check local timezone boundaries and mobile devices, including keyboard navigation and a screen reader.
4. **Payments and policy.** Decide whether the 14-day workspace trial and the separate 7-day Stripe offer at $49.99/month are intentional. Verify actual enabled plans and legal contact details. Use only processor sandbox keys, separate webhook endpoints and synthetic transactions. Reconcile success, denial, duplicate callback, cancellation, overdue status, receipt and refund with the ledger. FluidPay callbacks must stay unavailable until authenticated. Test credential encryption and key migration before using stored credentials.
5. **Providers and delivery.** Confirm sender identity, recovery delivery and AI configuration; provider secrets were not evident in the Railway app configuration reviewed. Verify media storage, credit debits once per successful operation and no charge on failure. Confirm opt-outs and retries before enabling any external messaging.
6. **Scope and cutover.** Resolve or formally triage typecheck and legacy-suite failures, measure startup and large bundles on real devices, and review the [remaining competitive gaps](competitive-audit.md). Obtain explicit release approval after staging acceptance. Monitor sign-in failures, errors, latency and ledger reconciliation after rollout. Roll back on any cross-school exposure, unexpected charge or inability to recover access.
