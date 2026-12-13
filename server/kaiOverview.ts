import {and, count, eq, gte, isNull, lt, lte, max, ne, or} from "drizzle-orm";
import {classes, classSessions, leads, organizations, programs, studentAttendance, students, studentTuition} from "../drizzle/schema";
import {getDb} from "./db";

type Course = {id:number; dayOfWeek:string|null; startDate:Date|string|null; endDate:Date|string|null; recurringPattern:string|null; enrolled:number; capacity:number};
type Session = {classId:number;sessionDate:string|Date;status:string};
const DAYS=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
const DAY=86400000;
function dateKey(value:Date|string|null|undefined):string {
 if (!value) return "";
 return value instanceof Date ? value.toISOString().slice(0,10) : String(value).slice(0,10);
}
function plusDays(key:string,n:number){return new Date(Date.parse(key+"T12:00:00Z")+n*DAY).toISOString().slice(0,10);}
export function schoolDate(now:Date,timezone:string){
 try {const parts=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);const get=(type:string)=>parts.find(p=>p.type===type)?.value;return `${get("year")}-${get("month")}-${get("day")}`;}catch{return dateKey(now);}
}
function daysOf(value:string|null):number[]{
 if(!value)return [];
 let list:unknown[];try{const parsed=JSON.parse(value);list=Array.isArray(parsed)?parsed:[parsed];}catch{list=value.split(/[,;|\s]+/);}
 return [...new Set(list.map(item=>{const key=String(item).toLowerCase().trim();return /^[0-6]$/.test(key)?Number(key):DAYS.findIndex(day=>day.startsWith(key)&&key.length>=3);}).filter(i=>i>=0))];
}
export function scheduledOccurrences<T extends Course>(courses:T[],sessions:Session[],today:string){
 const day=new Date(today+"T12:00:00Z").getUTCDay();
 const monday=plusDays(today,-((day+6)%7)),last=plusDays(monday,6);
 const byCourse=new Map(courses.map(c=>[c.id,c]));
 const occurrences=new Map<string,T>();
 for(let i=0;i<7;i++){
  const date=plusDays(monday,i),weekday=new Date(date+"T12:00:00Z").getUTCDay();
  for(const c of courses){
   const start=dateKey(c.startDate),end=dateKey(c.endDate);
   if(start&&date<start||end&&date>end)continue;
   let occurs=false;
   if(c.recurringPattern==="one_time")occurs=start===date;
   else if(c.recurringPattern==="monthly")occurs=!!start&&start.slice(8)===date.slice(8);
   else if(daysOf(c.dayOfWeek).includes(weekday)){
    occurs=c.recurringPattern!=="biweekly"||!!start&&Math.floor((Date.parse(date)-Date.parse(start))/(7*DAY))%2===0;
   }
   if(occurs)occurrences.set(date+":"+c.id,c);
  }
 }
 for(const row of sessions){
  const date=dateKey(row.sessionDate),c=byCourse.get(row.classId);
  if(!c||date<monday||date>last)continue;
  const key=date+":"+c.id;
  if(row.status==="cancelled")occurrences.delete(key);else occurrences.set(key,c);
 }
 const todayClasses=[...occurrences].filter(([key])=>key.startsWith(today+":")).map(([,c])=>c);
 return {todayClasses,weeklyClasses:occurrences.size};
}
export function scheduledClasses(courses:Course[],sessions:Session[],today:string){
 const {todayClasses,weeklyClasses}=scheduledOccurrences(courses,sessions,today);
 const capacity=todayClasses.reduce((n,c)=>n+Math.max(0,c.capacity),0);
 const enrolled=todayClasses.reduce((n,c)=>n+Math.max(0,c.enrolled),0);
 return {weeklyClasses,todayClasses:todayClasses.length,capacityPercent:capacity?Math.min(100,Math.round(enrolled/capacity*100)):null,openCapacity:todayClasses.filter(c=>c.capacity>0&&c.enrolled/c.capacity<.6).length};
}
export async function getKaiOverview(orgId:number|null|undefined){
 if(!orgId)return null;
 const db=await getDb();if(!db)throw new Error("Database unavailable");
 const safe=async<T>(promise:PromiseLike<T>):Promise<T|null>=>{try{return await promise;}catch{return null;}};
 const [org]=await db.select({timezone:organizations.timezone}).from(organizations).where(eq(organizations.id,orgId)).limit(1);
 const today=schoolDate(new Date(),org?.timezone||"America/New_York");
 const cutoff=plusDays(today,-14),monthStart=today.slice(0,7)+"-01",nextMonth=new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7)),1)).toISOString().slice(0,10);
 const [members,attendanceRows,courses,activePrograms,leadRows,paidRows,overdueRows]=await Promise.all([
  db.select({id:students.id,status:students.status,createdAt:students.createdAt}).from(students).where(eq(students.organizationId,orgId)),
  safe(db.select({studentId:studentAttendance.studentId,last:max(studentAttendance.classDate)}).from(studentAttendance).innerJoin(students,eq(studentAttendance.studentId,students.id)).where(and(eq(students.organizationId,orgId),eq(studentAttendance.status,"attended"))).groupBy(studentAttendance.studentId)),
  safe(db.select({id:classes.id,dayOfWeek:classes.dayOfWeek,startDate:classes.startDate,endDate:classes.endDate,recurringPattern:classes.recurringPattern,enrolled:classes.enrolled,capacity:classes.capacity}).from(classes).where(and(eq(classes.organizationId,orgId),eq(classes.isActive,1)))),
  safe(db.select({n:count()}).from(programs).where(and(eq(programs.organizationId,orgId),eq(programs.isActive,1)))),
  safe(db.select({status:leads.status,n:count()}).from(leads).where(and(eq(leads.organizationId,orgId),or(isNull(leads.source),ne(leads.source,"Fictitious - Lead Orbit Test")))).groupBy(leads.status)),
  safe(db.select({n:count()}).from(studentTuition).innerJoin(students,eq(studentTuition.studentId,students.id)).where(and(eq(students.organizationId,orgId),eq(studentTuition.status,"paid"),gte(studentTuition.paidDate,monthStart),lt(studentTuition.paidDate,nextMonth)))),
  safe(db.select({n:count()}).from(studentTuition).innerJoin(students,eq(studentTuition.studentId,students.id)).where(and(eq(students.organizationId,orgId),or(eq(studentTuition.status,"overdue"),and(eq(studentTuition.status,"pending"),lt(studentTuition.dueDate,today)))))),
 ]);
 const active=members.filter(m=>m.status==="Active");
 const last=new Map((attendanceRows||[]).map(r=>[r.studentId,dateKey(r.last)]));
 const atRisk=attendanceRows===null?null:active.filter(m=>{const latest=last.get(m.id)||dateKey(m.createdAt);return !!latest&&latest<=cutoff;}).length;
 const day=new Date(today+"T12:00:00Z").getUTCDay(),monday=plusDays(today,-((day+6)%7));
 const sessionRows=courses===null?null:await safe(db.select({classId:classSessions.classId,sessionDate:classSessions.sessionDate,status:classSessions.status}).from(classSessions).innerJoin(classes,eq(classSessions.classId,classes.id)).where(and(eq(classes.organizationId,orgId),gte(classSessions.sessionDate,monday),lt(classSessions.sessionDate,plusDays(monday,7)))));
 const schedule=courses===null?null:scheduledClasses(courses,sessionRows||[],today);
 const stages=["New Lead","Attempting Contact","Contact Made","Intro Scheduled","Offer Presented","Nurture"];
 const funnel=leadRows===null?null:stages.map(status=>Number(leadRows.find(r=>r.status===status)?.n||0));
 return {activeMembers:active.length,totalMembers:members.length,memberShare:members.length?Math.round(active.length/members.length*100):null,atRisk,programs:activePrograms===null?null:Number(activePrograms[0]?.n||0),paidThisMonth:paidRows===null?null:Number(paidRows[0]?.n||0),pastDue:overdueRows===null?null:Number(overdueRows[0]?.n||0),opportunities:funnel===null?null:funnel.reduce((n,c,i)=>n+(i>0?c:0),0),funnel,schedule};
}
