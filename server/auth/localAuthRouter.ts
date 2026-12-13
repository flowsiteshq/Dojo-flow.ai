import { Router, type Request, type Response } from "express";
import { and, eq, gt, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { z } from "zod";
import { users } from "../../drizzle/schema";
import { getDb } from "../db";
import {
  issueSession,
  digest,
  limited,
  loginBlocked,
  type Database,
  type Account,
} from "./localSession";

const router = Router();
const emailSchema = z.string().trim().max(320).email().toLowerCase();
// bcrypt truncates past 72 bytes. Don't silently truncate new passwords.
// Existing passwords are still checked with their original login rules.
const credentials = z.object({
  email: emailSchema,
  password: z.string().min(1).max(4096),
});
const registration = credentials.extend({
  name: z.string().trim().min(1).max(128).optional(),
});
const passwordSchema = z
  .string()
  .min(8)
  .max(72)
  .refine(value => Buffer.byteLength(value, "utf8") <= 72);
const passwordError = "Use at least 8 characters and no more than 72 bytes.";
const invalidToken =
  "This link is invalid or expired. Request another reset link.";
const requestReceived = {
  success: true,
  message:
    "If your account uses email sign-in, check your inbox for a password reset link.",
};

function unavailable(res: Response) {
  return res
    .status(503)
    .json({ error: "Temporarily unavailable. Try again later." });
}

function tooMany(res: Response) {
  return res
    .status(429)
    .json({ error: "Too many attempts. Try again in 15 minutes." });
}

// Never trust the caller-supplied Host or forwarded headers for a recovery link.
function resetOrigin() {
  const configured =
    process.env.APP_URL ||
    process.env.VITE_APP_URL ||
    process.env.VITE_FRONTEND_URL ||
    (process.env.RAILWAY_PUBLIC_DOMAIN &&
      "https://" + process.env.RAILWAY_PUBLIC_DOMAIN);
  if (!configured) return null;
  try {
    const url = new URL(configured);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

async function signIn(
  db: Database,
  user: Account,
  req: Request,
  res: Response
) {
  const { openId, organizationCount } = await issueSession(db, user, req, res);
  const { id, email, name, role } = user;
  const finish = () =>
    res.json({
      success: true,
      user: { id, email, role },
      organizationCount,
    });
  // Passport serializes only the ID. Never attach hashes or recovery data to this login.
  if (typeof req.login === "function") {
    req.login({ id, email, name, role, openId }, (err: unknown) => {
      if (err)
        console.warn(
          "[Auth] Passport session unavailable; signed cookie issued."
        );
      finish();
    });
    return;
  }
  finish();
}

router.post("/register", async (req, res) => {
  const parsed = registration.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: "Enter a valid email and password." });
  const { email, password } = parsed.data;
  if (!passwordSchema.safeParse(password).success)
    return res.status(400).json({ error: passwordError });
  if (limited("register", req.ip || "", 15)) return tooMany(res);
  try {
    const db = await getDb();
    if (!db) return unavailable(res);
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing)
      return res
        .status(409)
        .json({
          error: "Email already registered. Sign in or reset your password.",
        });
    const account = {
      email,
      name: parsed.data.name || email.split("@")[0],
      role: "owner" as const,
      openId: "local_" + crypto.randomBytes(16).toString("hex"),
    };
    const [result] = await db.insert(users).values({
      ...account,
      password: await bcrypt.hash(password, 10),
      provider: "local",
      loginMethod: "password",
    });
    if (!result.insertId) return unavailable(res);
    await signIn(db, { id: result.insertId, ...account }, req, res);
  } catch {
    console.error("[Auth] Could not complete registration.");
    return unavailable(res);
  }
});

router.post("/login", async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: "Enter a valid email and password." });
  const { email, password } = parsed.data;
  if (loginBlocked(req, email)) return tooMany(res);
  try {
    const db = await getDb();
    if (!db) return unavailable(res);
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (!user?.password || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    await signIn(db, user, req, res);
  } catch {
    console.error("[Auth] Could not complete sign-in.");
    return unavailable(res);
  }
});

router.post("/forgot-password", async (req, res) => {
  const parsed = emailSchema.safeParse(req.body?.email);
  if (!parsed.success)
    return res.status(400).json({ error: "Enter a valid email." });
  if (limited("recovery", req.ip || "", 15)) return tooMany(res);
  const origin = resetOrigin();
  const key = process.env.SENDGRID_API_KEY;
  const from = process.env.SENDGRID_FROM_EMAIL || "noreply@dojoflow.com";
  if (!origin || !key) {
    return res
      .status(503)
      .json({
        error:
          "Online password recovery is unavailable. Please contact support.",
      });
  }
  try {
    const db = await getDb();
    if (!db) return unavailable(res);
    const email = parsed.data;
    if (limited("mail", email, 3)) return res.json(requestReceived);
    const [user] = await db
      .select({
        id: users.id,
        password: users.password,
        role: users.role,
        loginMethod: users.loginMethod,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    // The old owner form allowed email-code sign-in without a password.
    // Verify via the same mailbox before letting those owners set one. Never
    // convert a social-only account through the local recovery endpoint.
    const legacyOwner = user?.role === "owner" && user.loginMethod === "otp";
    if (!user || (!user.password && !legacyOwner))
      return res.json(requestReceived);

    const token = crypto.randomBytes(32).toString("hex");
    await db
      .update(users)
      .set({
        resetToken: digest(token),
        resetTokenExpiry: sql`DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 1 HOUR)`,
      })
      .where(eq(users.id, user.id));

    // Provider failures cannot disclose whether the account exists.
    try {
      const { default: mail } = await import("@sendgrid/mail");
      mail.setApiKey(key);
      await mail.send({
        to: email,
        from,
        subject: "Reset your DojoFlow password",
        text:
          "Use this link within one hour to choose a new password:\n\n" +
          origin +
          "/reset-password?token=" +
          token +
          "\n\nIf you didn't request this change, ignore this email.",
        trackingSettings: {
          clickTracking: { enable: false, enableText: false },
          openTracking: { enable: false },
        },
      });
    } catch {
      console.error("[Auth] Recovery email delivery failed.");
    }
    return res.json(requestReceived);
  } catch {
    console.error("[Auth] Could not process recovery request.");
    return unavailable(res);
  }
});

router.post("/reset-password", async (req, res) => {
  const token = z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .safeParse(req.body?.token);
  if (!token.success) return res.status(400).json({ error: invalidToken });
  const password = passwordSchema.safeParse(req.body?.newPassword);
  if (!password.success) return res.status(400).json({ error: passwordError });
  if (limited("reset", req.ip || "", 15)) return tooMany(res);
  try {
    const db = await getDb();
    if (!db) return unavailable(res);
    // Match, expire and consume in a single update, including concurrent reset requests.
    const [result] = await db
      .update(users)
      .set({
        password: await bcrypt.hash(password.data, 10),
        loginMethod: sql`CASE WHEN ${users.loginMethod} = 'otp' THEN 'password' ELSE ${users.loginMethod} END`,
        resetToken: null,
        resetTokenExpiry: null,
      })
      .where(
        and(
          eq(users.resetToken, digest(token.data)),
          gt(users.resetTokenExpiry, sql`CURRENT_TIMESTAMP`)
        )
      );
    if (!result.affectedRows)
      return res.status(400).json({ error: invalidToken });
    return res.json({ success: true });
  } catch {
    console.error("[Auth] Could not complete password reset.");
    return unavailable(res);
  }
});

export default router;
