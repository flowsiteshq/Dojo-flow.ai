import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";

export const MEMBER_COOKIE = "df_member";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;
export const LINK_TTL_SECONDS = 20 * 60;

export type MemberBinding = {
  id: number;
  organizationId: number | null;
  accountId: number | null;
  accountEmail: string | null;
  email: string | null;
  passwordHash: string | null;
  isActive: number | null;
};
type Purpose = "session" | "setup";

function key() {
  const value = process.env.MEMBER_SESSION_SECRET || process.env.JWT_SECRET;
  if (!value || value.trim().length < 24) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Member access has not been configured. Contact your school.",
    });
  }
  return value;
}

function signed(value: string) {
  return createHmac("sha256", key()).update("dojoflow.member.v1\0").update(value).digest("base64url");
}

function fingerprint(person: MemberBinding) {
  return signed(
    JSON.stringify([
      person.id,
      person.organizationId,
      person.accountId,
      person.accountEmail,
      person.email,
      person.passwordHash,
      person.isActive,
    ])
  );
}
function equals(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function hasAccess(person?: MemberBinding, purpose: Purpose = "session") {
  if (!person?.organizationId || !person.id) return false;
  if (!person.accountId) return purpose === "setup" && Boolean(person.email);
  // When staff reassign the roster email, the previous holder must no longer be
  // able to sign in or request password links on the new student's behalf.
  return (
    person.isActive === 1 &&
    Boolean(person.accountEmail && person.passwordHash) &&
    (!person.email || person.email.trim().toLowerCase() === person.accountEmail?.trim().toLowerCase())
  );
}

// A change of school, linked identity, password, or active status invalidates a token.
// Never use owner cookies or a client-provided student identifier as proof of membership.
export function issueMemberToken(person: MemberBinding, purpose: Purpose, now = Date.now()) {
  if (!hasAccess(person, purpose))
    throw new TRPCError({ code: "FORBIDDEN", message: "Member access is unavailable." });
  const expires = Math.floor(now / 1000) + (purpose === "session" ? SESSION_TTL_SECONDS : LINK_TTL_SECONDS);
  const value = [purpose, person.id, expires, randomBytes(16).toString("hex"), fingerprint(person)].join(".");
  return value + "." + signed(value);
}

export function readMemberToken(token: string | undefined, purpose: Purpose, now = Date.now()) {
  if (!token || token.length > 500) return null;
  const parts = token.split(".");
  if (parts.length !== 6 || parts[0] !== purpose || !/^\d+$/.test(parts[1]) || !/^\d+$/.test(parts[2]))
    return null;
  const id = Number(parts[1]),
    expires = Number(parts[2]);
  if (
    !Number.isSafeInteger(id) ||
    id < 1 ||
    !Number.isSafeInteger(expires) ||
    expires <= Math.floor(now / 1000)
  )
    return null;
  if (!equals(signed(parts.slice(0, 5).join(".")), parts[5])) return null;
  return { id, proof: parts[4] };
}

export function matchesMemberToken(
  person: MemberBinding,
  token: string | undefined,
  purpose: Purpose,
  now = Date.now()
) {
  const claims = readMemberToken(token, purpose, now);
  return Boolean(
    claims &&
      claims.id === person.id &&
      hasAccess(person, purpose) &&
      equals(fingerprint(person), claims.proof)
  );
}
