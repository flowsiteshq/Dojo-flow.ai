import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { once } from "node:events";
import { createHash } from "node:crypto";
import express from "express";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { COOKIE_NAME } from "@shared/const";
import { getDb, getUserByOpenId } from "../db";
import { ownerAuthRouter } from "../ownerAuthRouter";
import type { TrpcContext } from "../_core/context";
import { jwtVerify } from "jose";
import { sdk } from "../_core/sdk";
import router from "./localAuthRouter";
import social from "./socialAuthRouter";

const mail = vi.hoisted(() => ({ setApiKey: vi.fn(), send: vi.fn() }));
vi.hoisted(() => {
  vi.stubEnv(
    "JWT_SECRET",
    "test-only-randomized-session-key-for-local-accounts"
  );
  vi.stubEnv("OAUTH_SERVER_URL", "https://unused.invalid");
});
vi.mock("../db", () => ({
  getDb: vi.fn(),
  getUserByOpenId: vi.fn(),
  upsertUser: vi.fn(),
}));
vi.mock("@sendgrid/mail", () => ({ default: mail }));
vi.mock("./passport", () => ({
  default: {
    authenticate: () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
  },
}));

const app = express();
const login = vi.fn();
app.use(express.json());
app.use((req, _res, next) => {
  Object.assign(req, {
    login: (user: unknown, done: () => void) => {
      login(user);
      done();
    },
    isAuthenticated: () => true,
    user: {
      id: 7,
      email: "owner@example.org",
      role: "owner",
      password: "private",
      resetToken: "private",
    },
  });
  next();
});
app.use(router);
app.use(social);
let server: ReturnType<typeof app.listen>;
let origin: string;
const where = vi.fn();
const values = vi.fn();
const set = vi.fn();
const updateWhere = vi.fn();
const account = {
  email: "owner@example.org",
  password: "test-only-passphrase",
};

beforeAll(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Test listener unavailable");
  origin = "http://127.0.0.1:" + address.port;
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_URL", "https://school.example.org/");
  vi.stubEnv("SENDGRID_API_KEY", "test-only");
  values.mockResolvedValue([{ insertId: 7 }]);
  set.mockReturnValue({ where: updateWhere });
  updateWhere.mockResolvedValue([{ affectedRows: 1 }]);
  vi.mocked(getDb).mockResolvedValue({
    select: () => ({ from: () => ({ where, innerJoin: () => ({ where }) }) }),
    insert: () => ({ values }),
    update: () => ({ set }),
  } as unknown as Awaited<ReturnType<typeof getDb>>);
});
afterAll(() => {
  vi.unstubAllEnvs();
  server.close();
});

function post(path: string, data: object) {
  return fetch(origin + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-proto": "https",
    },
    body: JSON.stringify(data),
  });
}

async function checkCookies(
  response: Response,
  openId: string,
  orgId: number | null
) {
  const cookies = response.headers.getSetCookie();
  expect(cookies).toHaveLength(2);
  for (const cookie of cookies) {
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
  }
  const token = cookies
    .find(c => c.startsWith(COOKIE_NAME + "="))
    ?.split(";")[0]
    .split("=")[1];
  expect((await sdk.verifySession(token))?.openId).toBe(openId);
  const { payload } = await jwtVerify(
    token!,
    new TextEncoder().encode(process.env.JWT_SECRET!)
  );
  expect(payload.openId).toBe(openId);
  vi.mocked(getUserByOpenId, { partial: true }).mockResolvedValueOnce({
    id: 7,
    openId,
  });
  const req = {
    headers: { cookie: cookies.map(c => c.split(";")[0]).join("; ") },
  } as express.Request;
  expect((await sdk.authenticateRequest(req)).id).toBe(7);
  expect(getUserByOpenId).toHaveBeenCalledWith(openId);
  const preference = cookies
    .find(c => c.startsWith("session="))!
    .split(";")[0]
    .slice(8);
  expect(JSON.parse(decodeURIComponent(preference)).currentOrganizationId).toBe(
    orgId
  );
}

it("sets a signed session before registration hands off to school setup", async () => {
  where.mockReturnValueOnce({ limit: () => [] }).mockResolvedValueOnce([]);
  const response = await post("/register", {
    ...account,
    name: "Jordan Rivera",
  });
  const inserted = values.mock.calls[0][0];
  expect(inserted.name).toBe("Jordan Rivera");
  expect(inserted.password).not.toBe(account.password);
  expect(login.mock.calls[0][0]).not.toHaveProperty("password");
  await checkCookies(response, inserted.openId, null);
  expect(await response.json()).toEqual({
    success: true,
    organizationCount: 0,
    user: { id: 7, role: "owner", email: account.email },
  });
});

it("keeps the existing primary preference and reports multiple school choices", async () => {
  const { default: bcrypt } = await import("bcryptjs");
  const user = {
    ...account,
    id: 7,
    password: await bcrypt.hash(account.password, 4),
    role: "staff",
    openId: "known-staff",
  };
  where.mockReturnValueOnce({ limit: () => [user] }).mockResolvedValueOnce([
    { organizationId: 2, isPrimary: 0 },
    { organizationId: 9, isPrimary: 1 },
  ]);
  const response = await post("/login", account);
  await checkCookies(response, user.openId, 9);
  expect(await response.json()).toEqual({
    success: true,
    organizationCount: 2,
    user: { id: 7, role: "staff", email: account.email },
  });
});

it("does not expose the deserialized password hash or recovery token from /me", async () => {
  const response = await fetch(origin + "/me");
  expect(await response.json()).toEqual({
    user: { id: 7, role: "owner", email: account.email },
  });
});

it("rejects invalid email and short passwords before issuing any session or email", async () => {
  const missing = await post("/forgot-password", {});
  expect(missing.status).toBe(400);
  expect(await missing.json()).toHaveProperty("error");
  const invalid = await post("/register", { ...account, password: "short" });
  expect(invalid.status).toBe(400);
  expect(invalid.headers.getSetCookie()).toEqual([]);
  expect(mail.send).not.toHaveBeenCalled();
});

it("rejects invalid credentials without issuing cookies", async () => {
  where.mockReturnValueOnce({ limit: () => [] });
  const response = await post("/login", account);
  expect(response.status).toBe(401);
  expect(response.headers.getSetCookie()).toEqual([]);
});

it("rejects password recovery if its delivery provider is unavailable", async () => {
  vi.stubEnv("SENDGRID_API_KEY", "");
  const response = await post("/forgot-password", { email: account.email });
  expect(response.status).toBe(503);
  expect(set).not.toHaveBeenCalled();
});

it("allows legacy email-code owners, but not Google-only accounts, to recover by email", async () => {
  where
    .mockReturnValueOnce({
      limit: () => [
        { id: 8, role: "owner", loginMethod: "otp", password: null },
      ],
    })
    .mockReturnValueOnce({
      limit: () => [
        { id: 9, role: "owner", loginMethod: "google", password: null },
      ],
    });
  const legacy = await post("/forgot-password", {
    email: "legacy@example.org",
  });
  const social = await post("/forgot-password", {
    email: "social@example.org",
  });
  expect(await legacy.json()).toEqual(await social.json());
  expect(mail.send).toHaveBeenCalledTimes(1);
  expect(mail.send.mock.calls[0][0].to).toBe("legacy@example.org");
});

it("uses the configured HTTPS host and stores only the link digest", async () => {
  where
    .mockReturnValueOnce({ limit: () => [{ id: 7, password: "present" }] })
    .mockReturnValueOnce({ limit: () => [] });
  const request = await post("/forgot-password", { email: account.email });
  const other = await post("/forgot-password", {
    email: "unknown@example.org",
  });
  const message = await request.json();
  expect(message).toMatchObject({ success: true, message: expect.any(String) });
  expect(message).toEqual(await other.json());
  const dialect = new MySqlDialect();
  expect(
    dialect.sqlToQuery(set.mock.calls[0][0].resetTokenExpiry).sql
  ).toContain("INTERVAL 1 HOUR");
  expect(mail.send).toHaveBeenCalledTimes(1);
  const token = mail.send.mock.calls[0][0].text.match(
    /https:\/\/school\.example\.org\/reset-password\?token=([a-f0-9]{64})/
  )[1];
  expect(set.mock.calls[0][0].resetToken).toBe(
    createHash("sha256").update(token).digest("hex")
  );
  const reset = await post("/reset-password", {
    token,
    newPassword: "new-test-password",
  });
  expect(reset.ok).toBe(true);
  const query = dialect.sqlToQuery(updateWhere.mock.calls[1][0]);
  expect(query.sql).toContain("CURRENT_TIMESTAMP");
  expect(query.params).toContain(set.mock.calls[0][0].resetToken);
  expect(query.params).not.toContain(token);
  expect(set.mock.calls[1][0]).toMatchObject({
    resetToken: null,
    resetTokenExpiry: null,
  });
  updateWhere.mockResolvedValueOnce([{ affectedRows: 0 }]);
  const stale = await post("/reset-password", {
    token,
    newPassword: "another-test-password",
  });
  expect(stale.status).toBe(400);
});

it("retires mocked OTP entry points without generating codes or contacting providers", async () => {
  const caller = ownerAuthRouter.createCaller({} as TrpcContext);
  await expect(caller.signup(account)).rejects.toMatchObject({
    code: "PRECONDITION_FAILED",
  });
  await expect(
    caller.requestLoginCode({ email: account.email })
  ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  await expect(
    caller.verifyCode({ identifier: account.email, code: "123456" })
  ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  await expect(
    caller.login({ email: account.email, code: "123456" })
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(mail.send).not.toHaveBeenCalled();
  expect(getDb).not.toHaveBeenCalled();
});

it("still signs in existing owner clients with the shared cookie format", async () => {
  const { default: bcrypt } = await import("bcryptjs");
  const user = {
    ...account,
    id: 7,
    password: await bcrypt.hash(account.password, 4),
    role: "owner",
    openId: "known-owner",
  };
  where
    .mockReturnValueOnce({ limit: () => [user] })
    .mockResolvedValueOnce([
      { organizationId: 11, organizationName: "Main Dojo", isPrimary: 1 },
    ]);
  const cookie = vi.fn();
  const caller = ownerAuthRouter.createCaller({
    req: { headers: {}, protocol: "https" },
    res: { cookie },
  } as unknown as TrpcContext);
  const result = await caller.login(account);
  expect(result).toMatchObject({
    success: true,
    organizationId: 11,
    organizationName: "Main Dojo",
  });
  expect(result.user).not.toHaveProperty("password");
  expect(cookie.mock.calls[0][0]).toBe(COOKIE_NAME);
  expect((await sdk.verifySession(cookie.mock.calls[0][1]))?.openId).toBe(
    user.openId
  );
  expect(cookie.mock.calls[1][0]).toBe("session");
});
