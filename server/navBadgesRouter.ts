import {z} from 'zod';
import {and,count,eq,isNull,lt,ne,notInArray,or} from 'drizzle-orm';
import {leads,organizations} from '../drizzle/schema';
import {orgScopedProcedure,router} from './_core/trpc';
import {schoolDate} from './kaiOverview';

export const navBadgesRouter=router({
 getActionableCounts:orgScopedProcedure.input(z.object({}).optional()).query(async({ctx})=>{
   const org=ctx.currentOrganizationId,db=ctx.db;
   if(!db)throw new Error("School unavailable");
   const [school]=await db.select({zone:organizations.timezone}).from(organizations).where(eq(organizations.id,org));
   const date=schoolDate(new Date(),school.zone);
   const tomorrow=new Date(Date.parse(date+"T12:00:00Z")+86400000).toISOString().slice(0,10);
   const [row]=await db.select({n:count()}).from(leads).where(and(eq(leads.organizationId,org),
     or(isNull(leads.source),ne(leads.source,"Fictitious - Lead Orbit Test")),notInArray(leads.status,["Enrolled","Lost/Winback"]),
     or(lt(leads.nextFollowUpDate,tomorrow),and(isNull(leads.nextFollowUpDate),eq(leads.status,"New Lead")))));
   return {leads:row.n};
 })
});
