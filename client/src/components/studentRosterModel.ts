export type StudentStatus="Active"|"Inactive"|"On Hold"|"At Risk";
export interface RosterStudent{
 id:number;firstName:string;lastName:string;email?:string|null;phone?:string|null;status?:string|null;beltRank?:string|null;program?:string|null;photoUrl?:string|null;latitude?:string|number|null;longitude?:string|number|null;createdAt?:string|Date|null;dateOfBirth?:string|Date|null;age?:number|null;lastAttendedAt?:string|Date|null;atRisk?:boolean|null;city?:string|null;state?:string|null;zipCode?:string|null;
}
export function birthAge(date:string|Date|null|undefined,now=new Date()):number|null{
 if(!date)return null;
 const value=date instanceof Date?(Number.isNaN(date.getTime())?"":date.toISOString().slice(0,10)):date.slice(0,10);
 const match=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!match)return null;
 const [y,m,d]=match.slice(1).map(Number),check=new Date(Date.UTC(y,m-1,d));
 if(check.getUTCFullYear()!==y||check.getUTCMonth()!==m-1||check.getUTCDate()!==d)return null;
 let age=now.getFullYear()-y;if(now.getMonth()+1<m||(now.getMonth()+1===m&&now.getDate()<d))age--;
 return age>=0&&age<=125?age:null;
}
export function studentCoords(student:RosterStudent):[number,number]|null{
 if(student.latitude==null||student.longitude==null||String(student.latitude).trim()===""||String(student.longitude).trim()==="")return null;
 const lat=Number(student.latitude),lng=Number(student.longitude);
 if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180||(lat===0&&lng===0))return null;
 return [lat,lng];
}
export function initials(s:RosterStudent){return (s.firstName?.[0]||"")+(s.lastName?.[0]||"")||"?";}
export function fullName(s:RosterStudent){return [s.firstName,s.lastName].filter(Boolean).join(" ")||"Unnamed student";}
export function studentDate(value:string|Date|null|undefined){
 if(!value)return "Not recorded";
 const d=value instanceof Date?value:new Date(/^\d{4}-\d{2}-\d{2}$/.test(value)?value+"T12:00:00":value.replace(" ","T"));
 return Number.isNaN(d.getTime())?"Not recorded":d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
}
export function activityShare(active:number,total:number){return total>0?Math.round(active/total*100):null;}
export function beltTone(rank?:string|null){
 if(!rank)return "unknown";
 const r=rank.toLowerCase();
 for(const color of ["black","brown","red","blue","green","orange","yellow","purple","white","gray","grey"])if(r.includes(color))return color;
 return "unknown";
}
