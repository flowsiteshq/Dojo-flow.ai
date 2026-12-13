export const WEEKDAYS=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"] as const;
export type Weekday=typeof WEEKDAYS[number];
export const FULL_DAYS=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"] as const;
export const PERIODS=[{id:"morning",label:"Morning",range:"Before 12 PM",start:"09:00",end:"09:45"},{id:"afternoon",label:"Afternoon",range:"12 PM – 5 PM",start:"15:00",end:"15:45"},{id:"evening",label:"Evening",range:"5 PM onwards",start:"18:00",end:"18:45"}] as const;
export type Period=typeof PERIODS[number]["id"];
export interface ScheduleClass {
 id:number;name:string;program?:string|null;type?:string|null;level?:string|null;instructor?:string|null;instructorId?:number|null;dayOfWeek?:string|null;day_of_week?:string|null;schedule?:string|null;startTime?:string|null;endTime?:string|null;start_time?:string|null;end_time?:string|null;time?:string|null;room?:string|null;capacity?:number|null;enrolled?:number|null;is_unlimited_capacity?:boolean|number;createdAt?:string|Date|null;recurringPattern?:string|null;notes?:string|null;monthly_cost?:number|string|null;floorPlanId?:number|null;
}
export function parseClassDays(input:unknown):Weekday[]{
 let values:unknown[];
 if(Array.isArray(input))values=input;
 else if(typeof input==="string"){
  try{const parsed=JSON.parse(input);values=Array.isArray(parsed)?parsed:[parsed];}catch{values=input.split(/[,/;|\s]+/);}
 }else return [];
 const days=new Set<Weekday>();
 for(const raw of values){const item=String(raw).trim().toLowerCase();
  const idx=FULL_DAYS.findIndex(d=>d.toLowerCase()===item||d.slice(0,3).toLowerCase()===item);
  if(idx>=0)days.add(WEEKDAYS[idx]);
  else if(/^[0-6]$/.test(item))days.add(WEEKDAYS[(Number(item)+6)%7]);
 }
 return WEEKDAYS.filter(d=>days.has(d));
}
export function classDays(c:ScheduleClass){return parseClassDays(c.dayOfWeek||c.day_of_week||c.schedule);}
export function to24h(value:unknown):string{
 if(typeof value!=="string")return "";
 const m=value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);if(!m)return "";
 let h=Number(m[1]);const min=Number(m[2]);if(min>59)return "";
 if(m[3]){if(h<1||h>12)return "";h=h%12+(m[3].toUpperCase()==="PM"?12:0);}else if(h>23)return "";
 return String(h).padStart(2,"0")+":"+String(min).padStart(2,"0");
}
export function readClassTimes(c:ScheduleClass){
 const parts=(c.time||"").split(/\s*[-–—]\s*/);
 return {start:to24h(c.startTime||c.start_time)||to24h(parts[0]),end:to24h(c.endTime||c.end_time)||to24h(parts[1])};
}
export function prettyTime(value:string){const t=to24h(value);if(!t)return "";const [h,m]=t.split(":").map(Number);return `${h%12||12}:${String(m).padStart(2,"0")} ${h<12?"AM":"PM"}`;}
export function classTimeLabel(c:ScheduleClass){const t=readClassTimes(c);return t.start?(t.end?`${prettyTime(t.start)} – ${prettyTime(t.end)}`:prettyTime(t.start)):c.time||"Time not set";}
export function classProgram(c:ScheduleClass){return c.program||c.type||"Unassigned";}
export function buildWeeklyPlan(classes:ScheduleClass[]){
 const slots:Record<string,ScheduleClass[]>={};for(const day of WEEKDAYS)for(const p of PERIODS)slots[day+":"+p.id]=[];
 const unplaced:ScheduleClass[]=[];
 for(const c of classes){
  const days=classDays(c),time=readClassTimes(c);
  if(!days.length||!time.start||(c.recurringPattern&&c.recurringPattern!=="weekly")){unplaced.push(c);continue;}
  const hour=Number(time.start.slice(0,2));const period=hour<12?"morning":hour<17?"afternoon":"evening";
  for(const day of days)slots[day+":"+period].push(c);
 }
 for(const items of Object.values(slots))items.sort((a,b)=>readClassTimes(a).start.localeCompare(readClassTimes(b).start)||a.name.localeCompare(b.name));
 return {slots,unplaced};
}
export function scheduleStats(classes:ScheduleClass[]){
 const enrollments=classes.reduce((n,c)=>n+Math.max(0,Number(c.enrolled)||0),0);
 const capped=classes.filter(c=>!c.is_unlimited_capacity&&(Number(c.capacity)||0)>0);
 const capacity=capped.reduce((n,c)=>n+Number(c.capacity),0);
 const booked=capped.reduce((n,c)=>n+Math.min(Number(c.capacity),Math.max(0,Number(c.enrolled)||0)),0);
 return {total:classes.length,enrollments,average:classes.length?Math.round(enrollments/classes.length):0,capacityPercent:capacity?Math.round(booked/capacity*100):null};
}
export function programTone(name:string){let n=0;for(const c of name)n=(n*31+c.charCodeAt(0))|0;return Math.abs(n)%5;}

export function classConflicts(classes: ScheduleClass[], draft: ScheduleClass) {
 const days=classDays(draft),slot=readClassTimes(draft);
 const normalize=(value?:string|null)=>value?.trim().toLowerCase();
 return classes.flatMap(c=>{
  if (c.id===draft.id || (c.recurringPattern&&c.recurringPattern!=="weekly") || !days.some(day=>classDays(c).includes(day))) return [];
  const other=readClassTimes(c);
  if (!other.start||!other.end||!slot.start||!slot.end||slot.start>=other.end||slot.end<=other.start) return [];
  const instructor=(draft.instructorId&&c.instructorId)?draft.instructorId===c.instructorId:
    !!normalize(draft.instructor)&&normalize(draft.instructor)===normalize(c.instructor);
  const room=(draft.floorPlanId&&c.floorPlanId)?draft.floorPlanId===c.floorPlanId:
    !!normalize(draft.room)&&normalize(draft.room)===normalize(c.room);
  return instructor||room?[{id:c.id,reason:room&&instructor?"Instructor and room":instructor?"Instructor":"Room",name:c.name,time:classTimeLabel(c)}]:[];
 });
}
