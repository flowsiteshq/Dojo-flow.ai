import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { eq } from "drizzle-orm";
import { organizationUsers, users } from "../../drizzle/schema";
type User = typeof users.$inferSelect;
import { sdk } from "./sdk";
import { getDb } from "../db";
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
import { activeMembership, type SchoolMembership } from "./organization";
import { parse } from "cookie";
import { COOKIE_NAME } from "@shared/const";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  currentOrganizationId: number | null;
  organizationRole?: SchoolMembership["role"] | null;
  locationSlug: string | null;
  db: Database | null;
};

export async function createContext({req, res}: CreateExpressContextOptions): Promise<TrpcContext> {
  let user: User | null = null;
  let membership: SchoolMembership | null = null;
  const db = await getDb();
  const cookies = parse(req.headers.cookie || "");
  if (cookies[COOKIE_NAME]) {
    try { user = await sdk.authenticateRequest(req); } catch { /* public endpoints support guests */ }
  }
  if (user && db) {
    const memberships = await db.select({
      organizationId: organizationUsers.organizationId,
      role: organizationUsers.role,
      isPrimary: organizationUsers.isPrimary
    }).from(organizationUsers).where(eq(organizationUsers.userId, user.id));
    membership = activeMembership(user.id, req.headers.cookie, memberships);
  }
  return { req, res, user, db, currentOrganizationId: membership?.organizationId ?? null,
    organizationRole: membership?.role ?? null, locationSlug: null };
}
