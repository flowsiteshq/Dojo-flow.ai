import { parse } from "cookie";

export type SchoolMembership = {
  organizationId: number;
  role: "owner" | "admin" | "instructor" | "staff" | "read_only";
  isPrimary: number;
};

// Only a server-confirmed membership can select an organization. A client cookie is a preference.
export function activeMembership(userId: number, header: string | undefined, memberships: SchoolMembership[]) {
  const value = parse(header || "").session;
  if (value) {
    try {
      const session = JSON.parse(value);
      if (session.userId != null && Number(session.userId) !== userId) return null;
      if (session.currentOrganizationId != null) {
        return memberships.find(row => row.organizationId === Number(session.currentOrganizationId)) ?? null;
      }
    } catch { return null; }
  }
  return memberships.find(row => row.isPrimary === 1) ?? (memberships.length === 1 ? memberships[0] : null);
}
