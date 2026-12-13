import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { organizations, schoolProfiles } from "../drizzle/schema";

export interface SchoolProfileData {
  schoolName?: string;
  displayName?: string | null;
  tagline?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  addressStreet?: string | null;
  addressCity?: string | null;
  addressState?: string | null;
  addressPostal?: string | null;
  addressCountry?: string | null;
  logoLightUrl?: string | null;
  logoDarkUrl?: string | null;
  logoIconLightUrl?: string | null;
  logoIconDarkUrl?: string | null;
  logoLightData?: string | null;
  logoDarkData?: string | null;
  brandColorPrimary?: string | null;
  brandColorSecondary?: string | null;
  brandColorTertiary?: string | null;
  timezone?: string | null;
  currency?: string | null;
}

/**
 * Get school profile for an organization
 * Creates empty profile if none exists
 */
export async function getSchoolProfile(organizationId: number) {
  const db = await getDb();
  
  if (!db) {
    console.error('[SchoolProfile] Database not available');
    throw new Error('Database not available');
  }
  
  const [profile] = await db
    .select()
    .from(schoolProfiles)
    .where(eq(schoolProfiles.organizationId, organizationId))
    .limit(1);
  
  if (!profile) {
    // A settings read must never allocate a tenant record or invent a school name.
    const [school]=await db.select().from(organizations).where(eq(organizations.id,organizationId)).limit(1);
    if(!school)throw new Error("School unavailable.");
    return {organizationId,schoolName:school.name,timezone:school.timezone,
      addressStreet:school.address,addressCity:school.city,addressState:school.state,
      addressPostal:school.zipCode,brandColorPrimary:school.brandColor} as typeof schoolProfiles.$inferSelect;
  }

  return profile;
}

/**
 * Upsert school profile for an organization
 */
export async function upsertSchoolProfile(
  organizationId: number,
  data: SchoolProfileData
) {
  const db = await getDb();
  
  if (!db) {
    console.error('[SchoolProfile] Database not available');
    throw new Error('Database not available');
  }
  
  return db.transaction(async tx=>{
    const [school]=await tx.select({name:organizations.name}).from(organizations).where(eq(organizations.id,organizationId)).limit(1).for("update");
    if(!school)throw new Error("School unavailable.");
    const clean=Object.fromEntries(Object.entries(data).filter(([,v])=>v!==undefined));
    if(data.timezone)new Intl.DateTimeFormat('en',{timeZone:data.timezone});
    if(data.schoolName||data.timezone){
      await tx.update(organizations).set({
        ...(data.schoolName?{name:data.schoolName}:{}),
        ...(data.timezone?{timezone:data.timezone}:{}),
      }).where(eq(organizations.id,organizationId));
    }
    await tx.insert(schoolProfiles).values({...clean,schoolName:data.schoolName||school.name,organizationId})
      .onDuplicateKeyUpdate({set:{...clean,organizationId}});
    const [profile]=await tx.select().from(schoolProfiles).where(eq(schoolProfiles.organizationId,organizationId)).limit(1);
    return profile;
  });
}

/**
 * Update logo URL for a school profile
 */
export async function updateSchoolLogo(
  organizationId: number,
  type: "light" | "dark" | "icon-light" | "icon-dark",
  url: string | null
) {
  const db = await getDb();
  
  if (!db) {
    console.error('[SchoolProfile] Database not available');
    throw new Error('Database not available');
  }
  
  const updateData = 
    type === "light" ? { logoLightUrl: url } :
    type === "dark" ? { logoDarkUrl: url } :
    type === "icon-light" ? { logoIconLightUrl: url } :
    { logoIconDarkUrl: url };
  
  return upsertSchoolProfile(organizationId,updateData);
}
