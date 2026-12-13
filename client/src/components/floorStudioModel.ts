import {generatePreset,findOpenStation,reviewLayout,profileFor,positioned,roundPosition,validDimensions,type Room,type Spot,type Preset} from "./floorWorkspaceModel";
import {isValidPosition} from "@/lib/equipmentProfiles";
export type Template="kickboxing_bags"|"yoga_grid"|"karate_lines";
export type StudioDraft=Room & {locationId:number|null;newLocationName:string;notes:string;templateType:Template;matRotation:"horizontal"|"vertical";safetySpacingFeet:number};
export type Tool="select"|"move"|"measure"|"equipment"|"orbit";
export type View="2d"|"3d";
export const templateNames:Record<Template,string>={kickboxing_bags:"Freestanding bag",yoga_grid:"Training mat",karate_lines:"Karate position"};
export function spotType(template:Template):Spot["spotType"]{return template==="kickboxing_bags"?"bag":template==="yoga_grid"?"mat":"rank_position";}
export function createDraft(locationId:number|null=null):StudioDraft{
 const draft:StudioDraft={id:0,roomName:"Main Dojo",locationId,newLocationName:"",widthFeet:30,lengthFeet:40,squareFeet:1200,templateType:"kickboxing_bags",safetySpacingFeet:3,matRotation:"horizontal",notes:"",spots:[]};
 const spots=Array.from({length:12},(_,i)=>({id:-(i+1),spotNumber:i+1,spotLabel:"Bag "+(i+1),positionX:50,positionY:50,spotType:"bag" as const}));
 const layout=generatePreset(draft,spots,"grid");
 return {...draft,spots:layout.positions||[]};
}
export function fromSaved(room:Room & {locationId?:number|null;notes?:string|null}):StudioDraft{return {...room,locationId:room.locationId??null,newLocationName:"",notes:room.notes??"",templateType:room.templateType as Template,matRotation:room.matRotation||"horizontal",safetySpacingFeet:room.safetySpacingFeet??3,spots:room.spots.map(s=>({...s}))};}
export function draftKey(d:StudioDraft){return JSON.stringify({id:d.id,roomName:d.roomName,locationId:d.locationId,newLocationName:d.newLocationName,widthFeet:d.widthFeet,lengthFeet:d.lengthFeet,templateType:d.templateType,safetySpacingFeet:d.safetySpacingFeet,matRotation:d.matRotation,notes:d.notes,spots:d.spots.map(s=>[s.id,s.spotNumber,s.positionX,s.positionY,s.spotType])});}
export function moveSpot(draft:StudioDraft,id:number,x:number,y:number,snap:boolean){
 const W=draft.widthFeet||30,L=draft.lengthFeet||40;
 const nx=roundPosition(snap?Math.round(x/100*W)/W*100:x),ny=roundPosition(snap?Math.round(y/100*L)/L*100:y);
 return {...draft,spots:draft.spots.map(s=>s.id===id?{...s,positionX:nx,positionY:ny}:s)};
}
export function addDraftSpot(d:StudioDraft,point?:{x:number;y:number}):{draft:StudioDraft;message?:string}{
 if(!validDimensions(d.widthFeet,d.lengthFeet))return {draft:d,message:"Enter valid room dimensions first."};
 const profile=profileFor(d),review=reviewLayout(d,d.spots);
 if(d.spots.length>=(review.capacity?.maxCapacity??0))return {draft:d,message:"The room has reached its modeled planning capacity."};
 let p=point?{x:roundPosition(point.x),y:roundPosition(point.y)}:findOpenStation(d,d.spots);
 if(!p||!isValidPosition(p.x,p.y,d.widthFeet!,d.lengthFeet!,profile,d.spots.filter(positioned).map(s=>({x:s.positionX,y:s.positionY}))).valid)return {draft:d,message:"Choose an open position with sufficient modeled clearance."};
 const number=Math.max(0,...d.spots.map(s=>s.spotNumber))+1,id=Math.min(0,...d.spots.map(s=>s.id))-1;
 return {draft:{...d,spots:[...d.spots,{id,spotNumber:number,spotLabel:(d.templateType==="kickboxing_bags"?"Bag ":"Station ")+number,spotType:spotType(d.templateType),positionX:p.x,positionY:p.y}]}};
}
export function arrangeDraft(d:StudioDraft,preset:Preset):{draft:StudioDraft;message?:string}{const result=generatePreset(d,d.spots,preset);return result.positions?{draft:{...d,spots:result.positions}}:{draft:d,message:result.message};}
export function changeCount(d:StudioDraft,count:number):{draft:StudioDraft;message?:string}{
 if(!Number.isInteger(count)||count<0||count>500)return {draft:d,message:"Enter a whole number from 0 to 500."};
 if(count===d.spots.length)return {draft:d};
 if(count<d.spots.length)return {draft:{...d,spots:[...d.spots].sort((a,b)=>a.spotNumber-b.spotNumber).slice(0,count)}};
 if(d.id>0){let next=d;for(let i=d.spots.length;i<count;i++){const added=addDraftSpot(next);if(added.message)return {draft:d,message:added.message};next=added.draft;}return {draft:next};}
 const capacity=reviewLayout(d,d.spots).capacity?.maxCapacity??0;if(count>capacity)return {draft:d,message:`The room's modeled planning capacity is ${capacity} stations.`};
 const spots=[...d.spots];let id=Math.min(0,...spots.map(s=>s.id)),num=Math.max(0,...spots.map(s=>s.spotNumber));
 while(spots.length<count){id--;num++;spots.push({id,spotNumber:num,spotLabel:"Station "+num,spotType:spotType(d.templateType),positionX:50,positionY:50});}
 const result=generatePreset(d,spots,"grid");return result.positions?{draft:{...d,spots:result.positions}}:{draft:d,message:result.message};
}
export function roomDimensions(d:StudioDraft){return {width:d.widthFeet&&d.widthFeet>0?d.widthFeet:30,length:d.lengthFeet&&d.lengthFeet>0?d.lengthFeet:40};}
export function fromWorld(x:number,z:number,width:number,length:number){return {x:(x/width+.5)*100,y:(z/length+.5)*100};}
export function toWorld(x:number,y:number,width:number,length:number){return {x:(x/100-.5)*width,z:(y/100-.5)*length};}
export function validateDraft(d:StudioDraft,base:StudioDraft|null){
 if(!d.roomName.trim())return "Enter a room name.";
 if(!d.locationId&&!d.newLocationName.trim())return "Choose or name a location.";
 if(!validDimensions(d.widthFeet,d.lengthFeet)||!Number.isInteger(d.widthFeet)||!Number.isInteger(d.lengthFeet)||d.widthFeet!>1000||d.lengthFeet!>1000)return "Enter positive whole-foot dimensions.";
 if(!Number.isInteger(d.safetySpacingFeet)||d.safetySpacingFeet<0||d.safetySpacingFeet>30)return "Clearance must be between 0 and 30 ft.";
 const review=reviewLayout(d,d.spots),added=d.spots.filter(s=>s.id<0);
 if((!base||d.spots.length>base.spots.length)&&d.spots.length>(review.capacity?.maxCapacity??0))return "Station count exceeds the modeled planning capacity.";
 if(added.some(s=>!positioned(s)||review.invalid.has(s.id)))return "Move new stations into valid modeled clearance before saving.";
 return null;
}
