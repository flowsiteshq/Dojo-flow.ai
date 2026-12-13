import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { kiosks, leads, locations, organizations } from "../drizzle/schema";
import { publicProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { introFields, schoolInput } from "./growthRules";
import { triggerAutomation } from "./services/automationEngine";

const rate = new Map<string, { until: number; count: number }>();
export function checkIntakeRate(ip: string) {
  const now = Date.now();
  if (rate.size >= 5000) for (const [key, item] of rate) if (item.until <= now) rate.delete(key);
  const prev = rate.get(ip);
  const current = prev && prev.until > now ? prev : { until: now + 60_000, count: 0 };
  if ((!prev && rate.size >= 5000) || ++current.count > 15)
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Please wait a minute before trying again." });
  rate.set(ip, current);
}
function unavailable(): never {
  throw new TRPCError({
    code: "NOT_FOUND",
    message: "We could not confirm this school. Ask the front desk for a current link.",
  });
}
export async function resolveSchool(input: z.infer<typeof schoolInput>) {
  const db = await getDb();
  if (!db)
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "School directory unavailable. Please try again." });
  let org = input.org,
    location = input.location;
  if (input.slug) {
    const candidates = await db
      .select({ org: kiosks.organizationId, location: kiosks.locationId, active: kiosks.isActive })
      .from(kiosks)
      .where(and(eq(kiosks.slug, input.slug), org ? eq(kiosks.organizationId, org) : undefined))
      .limit(2);
    if (candidates.length) {
      if (candidates.length !== 1 || candidates[0].active !== 1 || (location && location !== candidates[0].location))
        unavailable();
      org = candidates[0].org;
      location = candidates[0].location;
    } else {
      const sites = await db
        .select({ id: locations.id })
        .from(locations)
        .where(
          and(
            or(eq(locations.slug, input.slug), and(eq(locations.kioskSlug, input.slug), eq(locations.kioskEnabled, 1))),
            org ? eq(locations.organizationId, org) : undefined,
            eq(locations.isActive, 1)
          )
        )
        .limit(2);
      if (sites.length !== 1 || (location && location !== sites[0].id)) unavailable();
      location = sites[0].id;
    }
  }
  let locationName: string | null = null;
  if (location) {
    const [site] = await db
      .select({ name: locations.name, org: locations.organizationId })
      .from(locations)
      .where(
        and(eq(locations.id, location), eq(locations.isActive, 1), org ? eq(locations.organizationId, org) : undefined)
      )
      .limit(1);
    if (!site?.org) unavailable();
    locationName = site.name;
    org = site.org;
  }
  if (!org) unavailable();
  const [school] = await db
    .select({ name: organizations.name, state: organizations.subscriptionStatus })
    .from(organizations)
    .where(eq(organizations.id, org))
    .limit(1);
  if (!school || ["inactive", "cancelled"].includes(school.state)) unavailable();
  return { org, location: location ?? null, name: school.name, locationName };
}
type Attribution = Partial<
  Record<"source" | "utmSource" | "utmMedium" | "utmCampaign" | "utmContent" | "utmTerm", string>
>;
export async function captureInterest(input: z.infer<typeof introFields>, attribution: Attribution = {}) {
  const school = await resolveSchool(input);
  const db = await getDb();
  if (!db) throw new Error("Unable to save this inquiry.");
  const record = {
    ...attribution,
    firstName: input.firstName,
    lastName: input.lastName,
    phone: input.phone || null,
    email: input.email || null,
    organizationId: school.org,
    locationId: school.location,
    source: attribution.source || input.source,
    interestedProgram: input.program || null,
    stage: "new" as const,
    status: "New Lead" as const,
    message: input.message || null,
    notes: input.message || null,
  };
  const [result] = await db.insert(leads).values(record);
  if (!result.insertId) throw new Error("No confirmation was returned. Contact the front desk before retrying.");
  // A task failure must never ask a visitor to re-submit a committed request.
  try {
    await triggerAutomation("new_lead", "lead", result.insertId);
  } catch {
    console.warn("Follow-up task could not be queued for a newly recorded inquiry.");
  }
  return { success: true as const };
}
export const publicLeadRouter = router({
  getSchool: publicProcedure.input(schoolInput).query(({ input }) => resolveSchool(input)),
  requestIntro: publicProcedure.input(introFields).mutation(async ({ ctx, input }) => {
    checkIntakeRate(ctx.req.ip || "unknown");
    return captureInterest(input);
  }),
});
