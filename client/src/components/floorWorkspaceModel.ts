import { calculateMaxCapacity, getDefaultProfileForTemplate, isValidPosition, clampToValidBounds,type EquipmentProfile } from "@/lib/equipmentProfiles";
export type Preset="grid"|"staggered"|"perimeter"|"wall";
export type Spot={id:number;spotNumber:number;spotLabel:string;positionX:number|null;positionY:number|null;spotType:"bag"|"mat"|"rank_position";rowPosition?:string;beltRank?:string;isAvailable?:number};
export type Room={id:number;roomName:string;widthFeet:number|null;lengthFeet:number|null;squareFeet:number|null;templateType:string;safetySpacingFeet?:number|null;matRotation?:"horizontal"|"vertical"|null;backgroundImageUrl?:string|null;backgroundOpacity?:number|null;spots:Spot[]};
export const validDimensions=(width:number|null,depth:number|null)=>typeof width==="number"&&typeof depth==="number"&&Number.isFinite(width)&&Number.isFinite(depth)&&width>0&&depth>0;
export function profileFor(room:Room):EquipmentProfile{
 const base=getDefaultProfileForTemplate(room.templateType);
 const clearance=Math.max(base.recommendedClearance,Number(room.safetySpacingFeet)||0);
 return {...base,recommendedClearance:clearance,effectiveStationDiameter:base.baseDiameter+2*clearance,effectiveStationRadius:base.baseDiameter/2+clearance};
}
export function fitRoom(viewWidth:number,viewHeight:number,width:number,depth:number,padding=58){
 const pxPerFoot=Math.max(.05,Math.min(Math.max(1,viewWidth-padding*2)/width,Math.max(1,viewHeight-padding*2)/depth));
 return {width:width*pxPerFoot,height:depth*pxPerFoot,pxPerFoot};
}
export function pointerToRoom(clientX:number,clientY:number,rect:{left:number;top:number;width:number;height:number},offset:{x:number;y:number}={x:0,y:0}){
 return {x:Math.max(0,Math.min(100,(clientX-rect.left-offset.x)/rect.width*100)),y:Math.max(0,Math.min(100,(clientY-rect.top-offset.y)/rect.height*100))};
}
export function positioned(s:Spot):s is Spot &{positionX:number;positionY:number}{return typeof s.positionX==="number"&&typeof s.positionY==="number"&&Number.isFinite(s.positionX)&&Number.isFinite(s.positionY);}
export const roundPosition=(n:number)=>Math.max(0,Math.min(100,Math.round(n)));
export function reviewLayout(room:Room,spots:Spot[]){
 if(!validDimensions(room.widthFeet,room.lengthFeet))return {capacity:null,invalid:new Map<number,string>(),unplaced:spots.filter(s=>!positioned(s)).length};
 const width=room.widthFeet!,depth=room.lengthFeet!,profile=profileFor(room),placed=spots.filter(positioned);
 const capacity=calculateMaxCapacity(width,depth,profile);
 const invalid=new Map<number,string>();
 for(let i=0;i<placed.length;i++){const s=placed[i];const result=isValidPosition(s.positionX,s.positionY,width,depth,profile,placed.map(p=>({x:p.positionX,y:p.positionY})),i);if(!result.valid)invalid.set(s.id,result.reason||"Clearance requires review");}
 return {capacity,invalid,unplaced:spots.length-placed.length};
}
export function dragPosition(room:Room,x:number,y:number,snap:boolean){
 if(!validDimensions(room.widthFeet,room.lengthFeet))return {x:roundPosition(x),y:roundPosition(y)};
 const width=room.widthFeet!,depth=room.lengthFeet!,profile=profileFor(room);
 if(snap){x=Math.round(x/100*width)/width*100;y=Math.round(y/100*depth)/depth*100;}
 const margin=profile.wallPadding+profile.effectiveStationRadius;
 if(width<2*margin||depth<2*margin)return {x:roundPosition(x),y:roundPosition(y)};
 const p=clampToValidBounds(x,y,width,depth,profile);
 return {x:roundPosition(p.x),y:roundPosition(p.y)};
}
export function generatePreset(room:Room,spots:Spot[],preset:Preset):{positions:Spot[]|null;message?:string}{
 if(!validDimensions(room.widthFeet,room.lengthFeet))return {positions:null,message:"Enter room dimensions first."};
 if(!spots.length)return {positions:null,message:"No stations to arrange."};
 const width=room.widthFeet!,depth=room.lengthFeet!,profile=profileFor(room);
 const cap=calculateMaxCapacity(width,depth,profile);
 if(spots.length>cap.maxCapacity)return {positions:null,message:`The configured spacing fits ${cap.maxCapacity} stations, but the room has ${spots.length}. Adjust station count or dimensions first.`};
 const m=profile.wallPadding+profile.effectiveStationRadius+Math.max(width,depth)/100,spacing=profile.effectiveStationDiameter;
 // Full spans with margin; place centers in real feet before converting to coordinates.
 const distributed=(min:number,max:number,n:number)=>n<=1?[(min+max)/2]:Array.from({length:n},(_,i)=>min+i*(max-min)/(n-1));
 let candidates:{x:number;y:number}[]=[];
 if(preset==="wall"){
  if(spots.length>cap.maxColumns)return {positions:null,message:"The front wall cannot fit every station with the current clearance."};
  candidates=distributed(m,width-m,spots.length).map(x=>({x,y:m}));
 }else if(preset==="perimeter"){
  const xs=distributed(m,width-m,cap.maxColumns),ys=distributed(m,depth-m,cap.maxRows);
  const perimeter=[...xs.map(x=>({x,y:ys[0]})),...ys.slice(1).map(y=>({x:xs[xs.length-1],y})),...xs.slice(0,-1).reverse().map(x=>({x,y:ys[ys.length-1]})),...ys.slice(1,-1).reverse().map(y=>({x:xs[0],y}))];
  const unique=perimeter.filter((p,i)=>perimeter.findIndex(q=>q.x===p.x&&q.y===p.y)===i);
  if(unique.length<spots.length)return {positions:null,message:"The perimeter cannot fit all stations with the current clearance."};
  candidates=Array.from({length:spots.length},(_,i)=>unique[Math.floor(i*unique.length/spots.length)]);
 }else{
  const cols=Math.min(cap.maxColumns,Math.max(1,Math.ceil(Math.sqrt(spots.length*width/depth)),Math.ceil(spots.length/cap.maxRows)));
  const rows=Math.ceil(spots.length/cols);
  const ys=distributed(m,depth-m,rows);
  for(let r=0;r<rows;r++){
   const n=Math.min(cols,spots.length-candidates.length);
   if(preset==="staggered"&&r%2===1&&n>1){
    const xs=distributed(m,width-m,n),shift=Math.min(spacing/2,(width-2*m)/(n-1)/3);
    // Shift alternating rows only when the width can accommodate the existing count.
    const stagger=distributed(m+shift,width-m,n);
    candidates.push(...stagger.map(x=>({x,y:ys[r]})));
   }else candidates.push(...distributed(m,width-m,n).map(x=>({x,y:ys[r]})));
  }
 }
 const next=[...spots].sort((a,b)=>a.spotNumber-b.spotNumber||a.id-b.id).map((spot,i)=>({...spot,positionX:roundPosition(candidates[i].x/width*100),positionY:roundPosition(candidates[i].y/depth*100)}));
 const review=reviewLayout(room,next);
 if(review.invalid.size)return {positions:null,message:"This preset cannot preserve the configured clearance at the stored coordinate precision. Try another arrangement."};
 return {positions:next};
}
export function findOpenStation(room:Room,spots:Spot[]){
 if(!validDimensions(room.widthFeet,room.lengthFeet))return null;
 const W=room.widthFeet!,L=room.lengthFeet!,profile=profileFor(room);
 const cap=calculateMaxCapacity(W,L,profile);
 if(spots.length>=cap.maxCapacity)return null;
 // Search the integer-coordinate grid closest to the room center, avoiding all recorded stations.
 const existing=spots.filter(positioned).map(s=>({x:s.positionX,y:s.positionY}));
 const margin=profile.wallPadding+profile.effectiveStationRadius;
 const xmin=Math.ceil(margin/W*100),xmax=Math.floor((W-margin)/W*100),ymin=Math.ceil(margin/L*100),ymax=Math.floor((L-margin)/L*100);
 let best:{x:number;y:number;metric:number}|null=null;
 for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++){
  const metric=(x-50)**2+(y-50)**2;
  if(best&&metric>=best.metric)continue;
  if(isValidPosition(x,y,W,L,profile,existing).valid)best={x,y,metric};
 }
 return best&&{x:best.x,y:best.y};
}
