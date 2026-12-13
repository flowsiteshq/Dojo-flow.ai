import { TRPCError } from "@trpc/server";
import { and, eq, notInArray } from "drizzle-orm";
import { locations, kiosks, organizations } from "../drizzle/schema";
import type { getDb } from "./db";
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export function normalizeKioskPhone(phone?: string | null) {
  const digits = (phone || "").replace(/\D/g, "");
  const normalized =
    digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return normalized.length >= 8 && normalized.length <= 15 ? normalized : null;
}

const attempts = new Map<string, { until: number; count: number }>();
export function checkVisitRate(ip: string, now = Date.now()) {
  for (const [key, rate] of attempts)
    if (rate.until <= now) attempts.delete(key);
  const rate = attempts.get(ip) || { until: now + 60000, count: 0 };
  if ((!rate.count && attempts.size >= 5000) || ++rate.count > 40)
    throw new TRPCError({ code: "TOO_MANY_REQUESTS" });
  attempts.set(ip, rate);
}

export async function activeKiosk(db: Database | null, slug: string) {
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE" });
  const denied = () =>
    new TRPCError({ code: "NOT_FOUND", message: "Kiosk unavailable." });
  const matches = await db
    .select()
    .from(kiosks)
    .where(eq(kiosks.slug, slug))
    .limit(2);
  if (matches.length !== 1 || matches[0].isActive !== 1) throw denied();
  const device = matches[0];
  if (device.config) {
    try {
      if (JSON.parse(device.config).enabled === false) throw denied();
    } catch {
      throw denied();
    }
  }
  const [site] = await db
    .select({ locationName: locations.name, schoolName: organizations.name })
    .from(locations)
    .innerJoin(organizations, eq(organizations.id, locations.organizationId))
    .where(
      and(
        eq(locations.id, device.locationId),
        eq(locations.organizationId, device.organizationId),
        eq(locations.isActive, 1),
        notInArray(organizations.subscriptionStatus, ["cancelled", "inactive"])
      )
    )
    .limit(1);
  if (!site) throw denied();
  return { ...device, ...site };
}
