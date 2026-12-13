import { bookingSetting, setBooking } from "./booking";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, desc, isNull, lt, lte, ne, notInArray, or, sql } from "drizzle-orm";
import { students, leads, classes, classSessions, organizations, beltProgress, studentAttendance, classEnrollments } from "../drizzle/schema";
import { orgScopedProcedure, router } from "./_core/trpc";
import { waitQueue } from "./waitQueue";
import { evaluateRank } from "./reviewRules";
import { scheduledOccurrences, schoolDate } from "./kaiOverview";

const school=orgScopedProcedure.use(({ctx,next})=>{
  if(!ctx.db) throw new TRPCError({code:"SERVICE_UNAVAILABLE",message:"School records unavailable."});
  return next({ctx:{...ctx,db:ctx.db,org:ctx.currentOrganizationId}});
});
const num=z.number().int().positive();
const queueInput=z.object({studentId:num,classId:num});
const notFound=()=>new TRPCError({code:"NOT_FOUND",message:"No matching record in this school."});
const realLead=or(isNull(leads.source),ne(leads.source,"Fictitious - Lead Orbit Test"));
const activeLead=notInArray(leads.status,["Enrolled","Lost/Winback"]);

export const workspaceRouter=router({
 bookingSetting, setBooking,
 find:school.input(z.object({q:z.string().trim().min(2).max(80)})).query(async({ctx:{db,org},input:{q}})=>{
   const [people,prospects,courses]=await Promise.all([
     db.select({id:students.id,first:students.firstName,last:students.lastName}).from(students)
       .where(and(eq(students.organizationId,org),sql`LOCATE(${q},CONCAT_WS(' ',${students.firstName},${students.lastName})) > 0`)).orderBy(students.lastName).limit(6),
     db.select({id:leads.id,first:leads.firstName,last:leads.lastName}).from(leads)
       .where(and(eq(leads.organizationId,org),sql`LOCATE(${q},CONCAT_WS(' ',${leads.firstName},${leads.lastName})) > 0`)).orderBy(desc(leads.updatedAt)).limit(6),
     db.select({id:classes.id,name:classes.name}).from(classes)
       .where(and(eq(classes.organizationId,org),eq(classes.isActive,1),sql`LOCATE(${q},${classes.name}) > 0`)).limit(5),
   ]);
   return {people,prospects,courses};
 }),
 today:school.query(async({ctx:{db,org}})=>{
   const [school]=await db.select({name:organizations.name,tz:organizations.timezone}).from(organizations).where(eq(organizations.id,org));
   if(!school)throw notFound();
   const date=schoolDate(new Date(),school.tz);
   const tomorrow=new Date(Date.parse(date+"T12:00:00Z")+86400000).toISOString().slice(0,10);
   const [courses,sessions,followups]=await Promise.all([
     db.select({id:classes.id,name:classes.name,startTime:classes.startTime,time:classes.time,room:classes.room,instructor:classes.instructor,
       enrolled:classes.enrolled,capacity:classes.capacity,dayOfWeek:classes.dayOfWeek,startDate:classes.startDate,endDate:classes.endDate,recurringPattern:classes.recurringPattern})
       .from(classes).where(and(eq(classes.organizationId,org),eq(classes.isActive,1))).orderBy(classes.startTime,classes.name),
     db.select({classId:classSessions.classId,sessionDate:classSessions.sessionDate,status:classSessions.status}).from(classSessions).innerJoin(classes,eq(classes.id,classSessions.classId))
       .where(and(eq(classes.organizationId,org),sql`${classSessions.sessionDate} >= ${date} AND ${classSessions.sessionDate} < ${tomorrow}`)),
     db.select({id:leads.id,first:leads.firstName,last:leads.lastName,status:leads.status,due:leads.nextFollowUpDate}).from(leads)
       .where(and(eq(leads.organizationId,org),realLead,activeLead,or(lt(leads.nextFollowUpDate,tomorrow),and(isNull(leads.nextFollowUpDate),eq(leads.status,"New Lead")))))
       .orderBy(sql`${leads.nextFollowUpDate} IS NULL`,asc(leads.nextFollowUpDate),asc(leads.createdAt)).limit(25),
   ]);
   return {school:school.name,date,lessons:scheduledOccurrences(courses,sessions,date).todayClasses,followups};
 }),
 waitlist:school.input(z.object({classId:num})).query(async({ctx:{db,org},input:{classId}})=>{
   const rows=await db.select({studentId:students.id,first:students.firstName,last:students.lastName})
     .from(waitQueue).innerJoin(students,eq(students.id,waitQueue.studentId)).innerJoin(classes,eq(classes.id,waitQueue.classId))
     .leftJoin(classEnrollments,and(eq(classEnrollments.classId,waitQueue.classId),eq(classEnrollments.studentId,students.id),eq(classEnrollments.status,"active")))
     .where(and(eq(waitQueue.organizationId,org),eq(students.organizationId,org),eq(classes.organizationId,org),eq(waitQueue.classId,classId),isNull(classEnrollments.id))).orderBy(waitQueue.id);
   return rows.map(r=>({studentId:r.studentId,name:r.first+" "+r.last}));
 }),
 joinWaitlist:school.input(queueInput).mutation(async({ctx:{db,org},input:{classId,studentId}})=>{
   await db.transaction(async tx=>{
     const [course]=await tx.select({id:classes.id}).from(classes).where(and(eq(classes.id,classId),eq(classes.organizationId,org),eq(classes.isActive,1))).for("update");
     const [student]=await tx.select({id:students.id}).from(students).where(and(eq(students.id,studentId),eq(students.organizationId,org),eq(students.status,"Active")));
     if(!course||!student)throw notFound();
     const [enrolled]=await tx.select({id:classEnrollments.id}).from(classEnrollments).where(and(eq(classEnrollments.classId,classId),eq(classEnrollments.studentId,studentId),eq(classEnrollments.status,"active")));
     if(enrolled)throw new TRPCError({code:"CONFLICT",message:"Already enrolled."});
     await tx.insert(waitQueue).values({organizationId:org,classId,studentId}).onDuplicateKeyUpdate({set:{studentId}});
   });
   return {success:true};
 }),
 leaveWaitlist:school.input(queueInput).mutation(async({ctx:{db,org},input:{classId,studentId}})=>{
   await db.delete(waitQueue).where(and(eq(waitQueue.organizationId,org),eq(waitQueue.classId,classId),eq(waitQueue.studentId,studentId)));
   return {success:true};
 }),
 ranks:school.query(async({ctx:{db,org,organizationRole}})=>{
   const [members,plans,history]=await Promise.all([
    db.select({id:students.id,first:students.firstName,last:students.lastName,rank:students.beltRank,program:students.program}).from(students)
      .where(and(eq(students.organizationId,org),eq(students.status,"Active"))).orderBy(students.lastName,students.firstName),
    db.select({id:beltProgress.id,studentId:beltProgress.studentId,currentBelt:beltProgress.currentBelt,nextBelt:beltProgress.nextBelt,classesRequired:beltProgress.classesRequired,
      attendanceRequired:beltProgress.attendanceRequired,lastPromotionDate:beltProgress.lastPromotionDate,nextEvaluationDate:beltProgress.nextEvaluationDate})
      .from(beltProgress).innerJoin(students,eq(students.id,beltProgress.studentId)).where(and(eq(students.organizationId,org),eq(students.status,"Active"))).orderBy(beltProgress.id),
    db.select({id:studentAttendance.studentId,status:studentAttendance.status,classDate:studentAttendance.classDate,isQualified:studentAttendance.isQualified}).from(studentAttendance)
      .innerJoin(students,eq(students.id,studentAttendance.studentId)).where(and(eq(students.organizationId,org),eq(students.status,"Active"),sql`${studentAttendance.classDate} <= NOW()`)),
   ]);
   const byStudent=new Map(plans.map(p=>[p.studentId,p]));
   const records=new Map<number,typeof history>();
   for(const row of history){const list=records.get(row.id)??[];list.push(row);records.set(row.id,list);}
   return {editable:["owner","admin","instructor"].includes(organizationRole||""),items:members.map(m=>{
     const plan=byStudent.get(m.id)??null;
     const current=m.rank?.trim()||plan?.currentBelt||"";
     // A new rank must never inherit an old test's eligibility.
     const valid=plan?.currentBelt.trim().toLowerCase()===current.toLowerCase()?plan:null;
     return {...m,current,plan:valid,progress:evaluateRank(records.get(m.id)??[],valid)};
   })};
 }),
 setRankPlan:school.input(z.object({studentId:num,currentBelt:z.string().trim().min(1).max(50),nextBelt:z.string().trim().min(1).max(50),
   classesRequired:num.max(10000),attendanceRequired:z.number().int().min(0).max(100),review:z.string().date().nullable()}))
   .mutation(async({ctx:{db,org,organizationRole},input:{review,studentId,...rules}})=>{
    if(!["owner","admin","instructor"].includes(organizationRole||""))throw new TRPCError({code:"FORBIDDEN"});
    if(rules.currentBelt.toLowerCase()===rules.nextBelt.toLowerCase())throw new TRPCError({code:"BAD_REQUEST",message:"Select a different target rank."});
    return db.transaction(async tx=>{
     const [person]=await tx.select({rank:students.beltRank}).from(students).where(and(eq(students.id,studentId),eq(students.organizationId,org),eq(students.status,"Active"))).for("update");
     if(!person)throw notFound();
     if(person.rank?.trim()&&person.rank.trim()!==rules.currentBelt)throw new TRPCError({code:"CONFLICT",message:"Current rank changed. Refresh to continue."});
     const [prev]=await tx.select().from(beltProgress).where(eq(beltProgress.studentId,studentId)).orderBy(desc(beltProgress.id)).limit(1).for("update");
     const lastPromotionDate=prev && prev.currentBelt.toLowerCase()!==rules.currentBelt.toLowerCase()?new Date().toISOString().slice(0,19).replace("T"," "):prev?.lastPromotionDate??null;
     const sessions=await tx.select({classDate:studentAttendance.classDate,isQualified:studentAttendance.isQualified,status:studentAttendance.status})
       .from(studentAttendance).where(and(eq(studentAttendance.studentId,studentId),sql`${studentAttendance.classDate} <= NOW()`));
     const p=evaluateRank(sessions,{...rules,lastPromotionDate})!;
     const values={...rules,studentId,lastPromotionDate,nextEvaluationDate:review?review+" 12:00:00":null,
       qualifiedClasses:p.qualified,qualifiedAttendance:p.rate??0,isEligible:p.eligible?1:0,progressPercent:Math.min(100,Math.floor(100*p.qualified/rules.classesRequired))};
     if(prev)await tx.update(beltProgress).set(values).where(eq(beltProgress.id,prev.id));
     else await tx.insert(beltProgress).values(values);
     return {success:true};
    });
   }),
});
