# Marketing and communications — rollout notes

## Staff workflows

- **Marketing → Channels**: select an active location or the school, then copy an intro, referral or enrollment link. The referral link lets the invited visitor decide whether to submit contact information. Requests create a new lead, not a confirmed appointment, enrollment, payment or account. The legacy location chat page now offers a direct inquiry form instead of promising unverified appointment times.
- **Channels → Connect a website form**: copy the school-specific URL or use the JSON example. Validate the example before enabling a submission from your site.
- **Follow-ups**: an owner or administrator sets up to twelve tasks, ordered by hours from a new inquiry (0 to 2,160). Active rules create internal reminders. Pausing applies to future inquiries. Staff can open the related lead, review the task, and mark it complete. The queue returns the earliest 100 open items. Neither external messages nor legacy unscoped sequences are executed.
- **Campaigns**: save a draft and review the preview. Only active students with active portal accounts are eligible for a portal announcement. Owners and administrators must confirm publication; the server checks the saved revision and exact recipient IDs in a transaction. If either changed, refresh and review. Published messages cannot be recalled. Email and SMS are **draft and copy only**; the app does not claim dispatch, delivery or opt-in.
- **Inbox**: pick a portal member, write a private message, or open a thread and mark incoming messages read. Feedback opens the signed-in student message composer with a subject. The latest 100 messages are shown per student. No email or SMS is sent by these actions.

## Public form integration

Send a server-side JSON POST to `/api/webhook/leads/create` with Content-Type `application/json`. In this example **replace 42 with the numeric school identifier** from the Channels page, and supply the optional numeric location from the same page if needed.

```json
{
  "org": 42,
  "name": "Alex Example",
  "email": "alex@example.org",
  "utm_source": "website",
  "validateOnly": true
}
```

Use a full name or separate `firstName` and `lastName`, plus an email or phone. Optional fields are `location`, `message`, `program`, `source`, and `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`. The endpoint is public and insert-only. No keys or sensitive details should be included. Old unscoped payloads and placeholder keys are rejected. The unused outbound webhook management REST mount was removed.

- HTTP 200 with `created: false`: validation succeeded. No records were written.
- HTTP 201 with `created: true`: an inquiry was saved. Setting `validateOnly` to false **or omitting it** creates a fresh record, even on a repeated submission. Do not retry automatically.
- HTTP 400/404/415: check the payload, school/location and content type. HTTP 429: wait a minute. For 5xx/timeouts check Leads before retrying.
- Public form submissions share a process-local limit of 15 per minute per Express request IP. Verify trusted proxy configuration and add an edge rate limit for distributed deployments. Public school identifiers are routing data, not credentials.

## Deployment and staging checks

Startup runs `ensureGrowthSchema` in `server/growthSchema.ts` (non-destructive CREATE TABLE IF NOT EXISTS for growth_campaigns, growth_sequences and growth_reminders). Ensure the migration user can create tables or provision them separately. Legacy rules are not auto-migrated. The student portal depends on existing students, student_accounts and student_messages tables. A task-creation failure after an inquiry is logged, not returned as a failed submission: review Leads as well as the queue.

Run `pnpm exec vitest run server/growthRules.test.ts` for the isolated, mocked-database tests. Before launch, use a **staging** database with two schools and test portal accounts. Check invalid school/location combinations, webhook validation with no writes, one test inquiry, task generation and completion, role restrictions, draft revision conflicts, changed audiences, one authorized portal publication, and read/reply from both sides. Do not run a delivery test against real contacts. No live database or provider validation is implied by the local tests.
