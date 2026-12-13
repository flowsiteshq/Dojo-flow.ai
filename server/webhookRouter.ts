import type { Request, Response } from "express";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { router, publicProcedure } from "./_core/trpc";
import { introFields, id } from "./growthRules";
import { captureInterest, checkIntakeRate, resolveSchool } from "./publicLeadRouter";

const attribution = z.string().trim().min(1).max(255).optional();
// Inbound website forms are public, never privileged API clients. No updates,
// contact lookups, generated credentials, or assumed default organization.
const webhookFields = z
  .object({
    org: id,
    location: id.optional(),
    name: z.string().trim().min(1).max(201).optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
    message: z.string().optional(),
    program: z.string().optional(),
    website: z.string().max(0).optional(),
    source: z.string().trim().min(1).max(100).optional(),
    utm_source: attribution,
    utm_medium: attribution,
    utm_campaign: attribution,
    utm_content: attribution,
    utm_term: attribution,
    validateOnly: z.boolean().default(false),
  })
  .strict()
  .refine(value => !value.name || (!value.firstName && !value.lastName), "Use one name format.");
const invalid = () =>
  new TRPCError({
    code: "BAD_REQUEST",
    message: "Check the school identifier, full name, contact details and accepted fields.",
  });

export async function receiveInquiry(payload: unknown, ip: string) {
  checkIntakeRate(ip);
  const parsed = webhookFields.safeParse(payload);
  if (!parsed.success) throw invalid();
  const raw = parsed.data;
  const [first, ...last] = raw.name?.split(/\s+/) ?? [];
  const query = introFields.safeParse({
    ...raw,
    firstName: raw.firstName ?? first,
    lastName: raw.lastName ?? last.join(" "),
    source: "Website",
  });
  if (!query.success) throw invalid();
  if (raw.validateOnly) {
    await resolveSchool(query.data);
    return { success: true, created: false };
  }
  await captureInterest(query.data, {
    source: raw.source,
    utmSource: raw.utm_source,
    utmMedium: raw.utm_medium,
    utmCampaign: raw.utm_campaign,
    utmContent: raw.utm_content,
    utmTerm: raw.utm_term,
  });
  return { success: true, created: true };
}

export async function handleLeadWebhook(req: Request, res: Response) {
  if (!req.is("application/json")) {
    res.status(415).json({ success: false, error: "Expected application/json." });
    return;
  }
  try {
    const result = await receiveInquiry(req.body, req.ip || "unknown");
    res.status(result.created ? 201 : 200).json(result);
  } catch (error) {
    const status =
      error instanceof TRPCError
        ? error.code === "TOO_MANY_REQUESTS"
          ? 429
          : error.code === "BAD_REQUEST"
            ? 400
            : error.code === "NOT_FOUND"
              ? 404
              : 503
        : 503;
    res
      .status(status)
      .json({
        success: false,
        error:
          status === 503
            ? "We cannot confirm receipt. Check with the school before retrying."
            : (error as TRPCError).message,
      });
  }
}

export const webhookRouter = router({
  createLead: publicProcedure
    .input(z.unknown())
    .mutation(({ ctx, input }) => receiveInquiry(input, ctx.req.ip || "unknown")),
  health: publicProcedure.query(() => ({
    status: "ok",
    timestamp: new Date().toISOString(),
    service: "DojoFlow Webhook API",
  })),
});
