import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { organizations, organizationUsers, users } from "../../drizzle/schema";
import type { getDb } from "../db";
import { sdk } from "../_core/sdk";
import { getSessionCookieOptions } from "../_core/cookies";

export const digest = (value: string) =>
  crypto.createHash("sha256").update(value).digest("hex");
// Per-process bounds; store no credentials or raw addresses. Keep public email recovery replies uniform.
const attempts = new Map<string, { count: number; until: number }>();
export function limited(operation: string, key: string, limit: number) {
  const now = Date.now();
  const id = operation + ":" + digest(key);
  if (attempts.size >= 8000) {
    for (const [entry, value] of attempts)
      if (value.until <= now) attempts.delete(entry);
  }
  let row = attempts.get(id);
  if (!row || row.until <= now) {
    if (!row && attempts.size >= 10000) return true;
    row = { count: 0, until: now + 15 * 60_000 };
    attempts.set(id, row);
  }
  return ++row.count > limit;
}

export function loginBlocked(req: Request, email: string) {
  return limited("login", req.ip || "", 60) || limited("account", email, 15);
}

export type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type Account = Pick<
  typeof users.$inferSelect,
  "id" | "name" | "email" | "role" | "openId"
>;

// Keep Passport, signed tRPC identity, and active-school preference in sync.
// The preference is not an authorization decision: context rechecks memberships.
export async function issueSession(
  db: Database,
  user: Account,
  req: Request,
  res: Response
) {
  const openId =
    user.openId || "local_" + crypto.randomBytes(16).toString("hex");
  if (!user.openId)
    await db.update(users).set({ openId }).where(eq(users.id, user.id));
  const memberships = await db
    .select({
      organizationId: organizationUsers.organizationId,
      isPrimary: organizationUsers.isPrimary,
      organizationName: organizations.name,
    })
    .from(organizationUsers)
    .innerJoin(
      organizations,
      eq(organizationUsers.organizationId, organizations.id)
    )
    .where(eq(organizationUsers.userId, user.id));
  const active = memberships.find(m => m.isPrimary === 1) || memberships[0];
  const token = await sdk.createSessionToken(openId, {
    name: user.name || user.email?.split("@")[0] || "User",
    expiresInMs: ONE_YEAR_MS,
  });
  const options = { ...getSessionCookieOptions(req), maxAge: ONE_YEAR_MS };
  const { id, email, name, role } = user;
  res.cookie(COOKIE_NAME, token, options);
  res.cookie(
    "session",
    JSON.stringify({
      userId: id,
      email,
      name,
      role,
      currentOrganizationId: active?.organizationId ?? null,
    }),
    options
  );
  return { openId, active, organizationCount: memberships.length };
}
