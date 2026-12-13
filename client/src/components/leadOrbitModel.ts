export type OrbitStatus = "captured" | "engaged" | "cold";
export const ENGAGEMENT_TYPES = ["call","sms","email","meeting","note","task","status_change"] as const;
export type EngagementType = typeof ENGAGEMENT_TYPES[number];
export type EngagementCount = {type:EngagementType;count:number};
export const ENGAGEMENT_META: Record<EngagementType,{label:string;color:string}> = {
 call:{label:"Phone call",color:"#72baff"},sms:{label:"SMS",color:"#7ce8eb"},
 email:{label:"Email",color:"#c29bff"},meeting:{label:"Meeting",color:"#ff92cb"},
 note:{label:"Note",color:"#ffc79a"},task:{label:"Task",color:"#82eac1"},
 status_change:{label:"Status change",color:"#c2d1e8"}
};
export interface OrbitLead {
  id:number; first_name?:string|null; last_name?:string|null; status?:string;
  email?:string|null; phone?:string|null; source?:string|null; created_at?:string|Date|null;
  updated_at?:string|Date|null; pipeline_value?:number|null; notes?:string|null; engagementCounts?: EngagementCount[]; [key:string]:unknown;
}
export interface OrbitNode {
  lead:OrbitLead; name:string; status:OrbitStatus; radius:number; angle:number; rate:number; engagements:EngagementCount[]; demoEngagements:boolean;
}
export const ORBIT_TILT=.57;
export const ORB_RADIUS=116;
export const ORBIT_COLORS:Record<OrbitStatus,string>={captured:"#55eda4",engaged:"#ffda68",cold:"#ff5d70"};
const ENGAGED=new Set(["attempting_contact","contact_made","contacted","intro_scheduled","offer_presented","trial_presented","nurture","engaged"]);
const CAPTURED=new Set(["enrolled","converted","captured","won"]);
export function getOrbitStatus(status?:string):OrbitStatus {
 const key=(status||"").trim().toLowerCase().replace(/[\s/]+/g,"_");
 return CAPTURED.has(key)?"captured":ENGAGED.has(key)?"engaged":"cold";
}
export function leadName(lead:OrbitLead):string {
 return [lead.first_name,lead.last_name].filter(Boolean).join(" ").trim()||"Lead #"+lead.id;
}
export function stageName(status?:string):string {
 return (status||"unclassified").replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase());
}
// Only the explicitly labeled fictional test batch gets simulated visual activity.
export function engagementProfile(lead:OrbitLead):{engagements:EngagementCount[];demoEngagements:boolean} {
 const actual=ENGAGEMENT_TYPES.map(type=>({type,count:(lead.engagementCounts||[]).filter(a=>a.type===type).reduce((n,a)=>n+Math.max(0,Math.floor(Number(a.count)||0)),0)})).filter(a=>a.count>0);
 if(actual.length)return {engagements:actual,demoEngagements:false};
 if(lead.source!=="Fictitious - Lead Orbit Test"||!lead.notes?.startsWith("DF_ORBIT_TEST_"))return {engagements:[],demoEngagements:false};
 const status=getOrbitStatus(lead.status),id=lead.id;
 if(lead.status==="new_lead")return {engagements:[],demoEngagements:false};
 const count=status==="captured"?5+id%4:status==="engaged"?2+id%5:1+id%2;
 const types:EngagementType[]=["call","sms","email","meeting","note","task"];
 const available=status==="captured"?types:status==="engaged"?types.slice(0,5):types.slice(0,3);
 const buckets=new Map<EngagementType,number>();
 for(let i=0;i<count;i++){const type=available[(id+i*5+i%2)%available.length];buckets.set(type,(buckets.get(type)||0)+1);}
 return {engagements:[...buckets].map(([type,count])=>({type,count})),demoEngagements:true};
}
export function satelliteTypes(engagements:EngagementCount[],limit:number):EngagementType[] {
 const remaining=engagements.map(e=>({...e})),result:EngagementType[]=[];
 while(result.length<limit&&remaining.some(e=>e.count>0)){
  for(const e of remaining)if(e.count>0&&result.length<limit){result.push(e.type);e.count--;}
 }
 return result;
}
export function buildOrbit(leads:OrbitLead[]) {
 const groups:Record<OrbitStatus,OrbitLead[]>={captured:[],engaged:[],cold:[]};
 const unique=new Map<number,OrbitLead>();
 for(const l of leads)if(l&&Number.isFinite(l.id))unique.set(l.id,l);
 for(const l of unique.values())groups[getOrbitStatus(l.status)].push(l);
 const nodes:OrbitNode[]=[];
 function allocate(group:OrbitStatus,start:number,gap:number,spacing:number,rate:number) {
   const list=groups[group].sort((a,b)=>a.id-b.id);
   let radius=start,index=0,ring=0;
   const radii:number[]=[];
   while(index<list.length) {
     const capacity=Math.max(5,Math.floor(2*Math.PI*radius*ORBIT_TILT/spacing));
     const count=Math.min(capacity,list.length-index);
     radii.push(radius);
     for(let j=0;j<count;j++){
       const l=list[index+j];
       const angle=(j/count)*Math.PI*2+ring*.43+(.16*(l.id%7)/7);
       nodes.push({lead:l,name:leadName(l),status:group,radius,angle,rate:rate*(ring%2===0?1:-.75),...engagementProfile(l)});
     }
     index+=count;ring++;radius+=gap;
   }
   return {radii,last:radii.length?radii[radii.length-1]:start};
 }
 const captured=allocate("captured",223,33,35,.025);
 const engagedStart=Math.max(280,captured.last+65);
 const engaged=allocate("engaged",engagedStart,46,40,.018);
 const boundary=Math.max(engaged.last+45,engagedStart+70);
 const cold=allocate("cold",boundary+60,39,33,0);
 const extent=Math.max(470,cold.last+47,boundary+110);
 return {nodes,capturedRings:captured.radii,engagedRings:engaged.radii.length?engaged.radii:[engagedStart,engagedStart+42],boundary,extent,
 counts:{captured:groups.captured.length,engaged:groups.engaged.length,cold:groups.cold.length}};
}
export function positionNode(node:OrbitNode,seconds:number,centerX:number,centerY:number,scale:number) {
 const angle=node.angle+seconds*node.rate;
 return {x:centerX+Math.cos(angle)*node.radius*scale,y:centerY+Math.sin(angle)*node.radius*ORBIT_TILT*scale};
}
export const MAX_ORBIT_ZOOM=64;
export const MIN_ORBIT_ZOOM=.65;
export function clampZoom(value:number) {return Math.max(MIN_ORBIT_ZOOM,Math.min(MAX_ORBIT_ZOOM,value))}

export const ORBIT_TIME_SCALE=.35;
export function orbitFit(width:number,height:number,extent:number,rightInset=0){
 return Math.min(Math.max(120,width-rightInset-60)/(extent*2),Math.max(140,height-65)/(extent*2*ORBIT_TILT));
}
export function focusCamera(node:OrbitNode,seconds:number,width:number,height:number,extent:number,rightInset=0,zoom=3.5){
 const scale=orbitFit(width,height,extent,rightInset)*zoom;
 const center=positionNode(node,seconds,0,0,scale);
 return {zoom,panX:-center.x,panY:-center.y};
}
export type FocusClock={id:number;seconds:number};
export function nodeClock(id:number,seconds:number,focus:FocusClock|null,offsets:ReadonlyMap<number,number>){
 return focus?.id===id?focus.seconds:seconds+(offsets.get(id)||0);
}

export function focusedParticleGeometry(zoom:number,viewWidth:number,viewHeight:number){
 const detail=Math.max(1,zoom/3.5);
 const radius=Math.min(42,5.5*Math.pow(detail,.73));
 const moonRadius=Math.min(13,1.65*Math.pow(detail,.73));
 const available=Math.max(25,Math.min(viewWidth,viewHeight)*.30);
 const orbitRadius=Math.max(radius+8,Math.min(available,radius+13*detail));
 const ringGap=Math.min(52,Math.max(7,7*detail),available*.35);
 return {radius,moonRadius,orbitRadius,ringGap};
}
