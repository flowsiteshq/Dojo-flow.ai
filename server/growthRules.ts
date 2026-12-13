import { z } from "zod";
import { createHash } from "node:crypto";
export const id = z.number().int().positive().max(2147483647);
export const sequenceSteps = z
  .array(z.object({ label: z.string().trim().min(1).max(180), hours: z.number().int().min(0).max(2160) }))
  .min(1)
  .max(12)
  .refine(steps => steps.every((s, i) => !i || s.hours >= steps[i - 1].hours), "Arrange tasks in chronological order.");
export const campaignFields = z
  .object({
    id: id.optional(),
    revision: id.optional(),
    name: z.string().trim().min(1).max(180),
    channel: z.enum(["portal", "sms", "email"]),
    audience: z.enum(["students", "leads"]),
    subject: z.string().trim().max(200),
    message: z.string().trim().min(1).max(4000),
    program: z.string().trim().max(100).optional(),
  })
  .refine(c => c.channel !== "portal" || c.audience === "students", "Only students can receive portal announcements.")
  .refine(c => c.channel === "sms" || c.subject.length > 0, "Enter a subject.")
  .refine(c => c.channel !== "sms" || c.message.length <= 480, "Shorten the text message to 480 characters.")
  .refine(c => !c.id || !!c.revision, "Reload the latest campaign.");
export function audienceStamp(ids: number[], revision: number, campaignId: number) {
  return createHash("sha256")
    .update(JSON.stringify([campaignId, revision, [...new Set(ids)].sort((a, b) => a - b)]))
    .digest("hex");
}
export function taskRows(
  org: number,
  leadId: number,
  sequenceId: number,
  steps: z.infer<typeof sequenceSteps>,
  now: number
) {
  return steps.map((s, step) => ({
    organizationId: org,
    leadId,
    sequenceId,
    step,
    label: s.label,
    due: Math.floor(now / 1000) + s.hours * 3600,
  }));
}
export const schoolInput = z.object({
  org: id.optional(),
  location: id.optional(),
  slug: z.string().trim().min(1).max(255).optional(),
});
export const introFields = schoolInput
  .extend({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(320).optional(),
    phone: z
      .string()
      .trim()
      .min(7)
      .max(20)
      .regex(/^[+() .\d-]+$/)
      .refine(p => p.replace(/\D/g, "").length >= 7)
      .optional(),
    program: z.string().trim().max(100).optional(),
    message: z.string().trim().max(1500).optional(),
    source: z
      .enum([
        "Enrollment",
        "New visitor",
        "Referral",
        "Website",
        "Merchandise request",
        "Payment request",
        "Waiver request",
      ])
      .default("Website"),
    website: z.string().max(0).optional(),
  })
  .refine(c => !!c.email || !!c.phone, "Provide an email or phone number.")
  .refine(c => !!c.org || !!c.location || !!c.slug, "A school link is required.");
