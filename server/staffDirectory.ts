import type { Express, Request, Response } from "express";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { teamMembers } from "../drizzle/schema";
import { createContext } from "./_core/context";
import { schoolAccess } from "./schoolManagement";

const roles = {
  Instructor: "instructor",
  Manager: "manager",
  "Front Desk": "front_desk",
  Coach: "coach",
  Trainer: "trainer",
  Assistant: "assistant",
  Owner: "owner",
} as const;
const displayRole = Object.fromEntries(
  Object.entries(roles).map(([label, key]) => [key, label])
);
const fields = z.object({
  first_name: z.string().trim().min(1).max(150),
  last_name: z.string().trim().max(104).default(""),
  email: z
    .union([z.string().trim().email().max(320), z.literal("")])
    .default(""),
  phone: z.string().trim().max(20).default(""),
  role: z.enum([
    "Instructor",
    "Manager",
    "Front Desk",
    "Coach",
    "Trainer",
    "Assistant",
    "Owner",
  ]),
  bio: z.string().trim().max(4000).default(""),
  photo_url: z
    .string()
    .trim()
    .max(500)
    .refine(v => !v || /^https?:\/\//i.test(v) || /^\/(?!\/)/.test(v))
    .default(""),
});

function bio(value: string | null) {
  if (!value) return "";
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.join(", ") : value;
  } catch {
    return value;
  }
}

export function registerStaffDirectory(app: Express) {
  const handler =
    (kind: "list" | "stats" | "create" | "update" | "archive" | "restore") =>
    async (req: Request, res: Response) => {
      try {
        const ctx = await createContext({ req, res } as Parameters<
          typeof createContext
        >[0]);
        const { db, org, canManage } = schoolAccess(ctx);
        const active = and(
          eq(teamMembers.isActive, 1),
          eq(teamMembers.organizationId, org)
        );
        res.setHeader("Cache-Control", "private, no-store");
        if (kind === "list" || kind === "stats") {
          const scope =
            canManage && kind === "list" && req.query.includeArchived === "1"
              ? eq(teamMembers.organizationId, org)
              : active;
          const rows = await db
            .select()
            .from(teamMembers)
            .where(scope)
            .orderBy(teamMembers.name);
          if (kind === "stats")
            return res.json({
              total_staff: rows.length,
              instructors: rows.filter(r =>
                ["instructor", "coach", "trainer"].includes(r.role)
              ).length,
              assistants: rows.filter(r => r.role === "assistant").length,
              admin_staff: rows.filter(r =>
                ["manager", "front_desk", "owner"].includes(r.role)
              ).length,
            });
          res.setHeader("X-Staff-Manage", canManage ? "1" : "0");
          return res.json(
            rows.map(r => ({
              id: r.id,
              archived: !r.isActive,
              first_name: r.name.split(" ")[0],
              last_name: r.name.split(" ").slice(1).join(" "),
              role: displayRole[r.role] || r.role,
              email: r.email || "",
              phone: r.phone || "",
              bio: bio(r.focusAreas),
              photo_url: r.photoUrl || "",
              addressAs: r.addressAs,
              organizationId: r.organizationId,
            }))
          );
        }
        if (!canManage)
          return res
            .status(403)
            .json({
              error:
                "A school administrator is required to change the directory.",
            });
        const id = Number(req.params.id);
        if (kind !== "create" && (!Number.isSafeInteger(id) || id < 1))
          return res.status(400).json({ error: "Invalid staff member." });
        const target = and(active, eq(teamMembers.id, id));
        if (kind === "restore") {
          const [change] = await db
            .update(teamMembers)
            .set({ isActive: 1 })
            .where(
              and(
                eq(teamMembers.organizationId, org),
                eq(teamMembers.id, id),
                eq(teamMembers.isActive, 0)
              )
            );
          if (!change.affectedRows)
            return res
              .status(404)
              .json({ error: "Archived staff member not found." });
          return res.json({ success: true });
        }
        if (kind === "archive") {
          const [change] = await db
            .update(teamMembers)
            .set({ isActive: 0 })
            .where(target);
          if (!change.affectedRows)
            return res.status(404).json({ error: "Staff member not found." });
          return res.json({ success: true });
        }
        const input = fields.safeParse(req.body);
        if (!input.success)
          return res
            .status(400)
            .json({
              error: "Check the staff name, email, phone, role and photo.",
            });
        const v = input.data,
          values = {
            name: [v.first_name, v.last_name].filter(Boolean).join(" "),
            role: roles[v.role],
            email: v.email || null,
            phone: v.phone || null,
            focusAreas: v.bio ? JSON.stringify([v.bio]) : null,
            photoUrl: v.photo_url || null,
          };
        if (kind === "create") {
          const [created] = await db
            .insert(teamMembers)
            .values({ ...values, organizationId: org, isActive: 1 });
          return res.status(201).json({ success: true, id: created.insertId });
        }
        const [row] = await db
          .select({ focusAreas: teamMembers.focusAreas })
          .from(teamMembers)
          .where(target)
          .limit(1);
        if (!row)
          return res.status(404).json({ error: "Staff member not found." });
        if (bio(row.focusAreas) === v.bio) values.focusAreas = row.focusAreas;
        await db.update(teamMembers).set(values).where(target);
        return res.json({ success: true });
      } catch (error) {
        if (
          error instanceof TRPCError &&
          ["UNAUTHORIZED", "FORBIDDEN"].includes(error.code)
        )
          return res
            .status(error.code === "UNAUTHORIZED" ? 401 : 403)
            .json({ error: error.message });
        return res
          .status(500)
          .json({
            error: "Could not access the staff directory. Please retry.",
          });
      }
    };
  app.get("/api/staff", handler("list"));
  app.get("/api/staff/stats", handler("stats"));
  app.post("/api/staff", handler("create"));
  app.put("/api/staff/:id", handler("update"));
  app.put("/api/staff/:id/restore", handler("restore"));
  app.delete("/api/staff/:id", handler("archive"));
}
