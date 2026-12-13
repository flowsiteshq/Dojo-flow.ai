import {useEffect,useRef,useState} from "react";
import {ChevronLeft,ChevronRight,RotateCcw} from "lucide-react";
import {positioned,profileFor,type Room,type Spot} from "./floorWorkspaceModel";
type Theme="light"|"dark"|"cinematic";
type P={x:number;y:number};
export function drawIsometric(ctx:CanvasRenderingContext2D,w:number,h:number,room:Room,spots:Spot[],angle:number,theme:Theme,invalid:ReadonlyMap<number,string>,selected:number|null,occupied:ReadonlySet<number>=new Set()){
 const W=room.widthFeet||1,L=room.lengthFeet||1,profile=profileFor(room),a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a),tilt=.58;
 const projectRaw=(x:number,y:number,z=0):P=>({x:(x-W/2)*c-(y-L/2)*s,y:((x-W/2)*s+(y-L/2)*c)*tilt-z*.87});
 const corners=[[0,0],[W,0],[W,L],[0,L]] as const;
 const bounds=corners.flatMap(([x,y])=>[projectRaw(x,y),projectRaw(x,y,profile.height+1.5)]);
 const xx=bounds.map(p=>p.x),yy=bounds.map(p=>p.y);
 const minX=Math.min(...xx)-2,maxX=Math.max(...xx)+2,minY=Math.min(...yy)-1,maxY=Math.max(...yy)+1;
 const scale=Math.min((w-28)/Math.max(1,maxX-minX),(h-24)/Math.max(1,maxY-minY));
 if(!Number.isFinite(scale)||scale<=0)return;
 const ox=w/2-(minX+maxX)/2*scale,oy=h/2-(minY+maxY)/2*scale;
 const p=(x:number,y:number,z=0):P=>{const raw=projectRaw(x,y,z);return {x:ox+raw.x*scale,y:oy+raw.y*scale}};
 const poly=(points:P[],fill:string|CanvasGradient,stroke?:string)=>{ctx.beginPath();points.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke()}};
 const line=(a:P,b:P,color:string,width=1)=>{ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();};
 const dark=theme!=="light",warm=theme==="cinematic";ctx.clearRect(0,0,w,h);
 const bg=ctx.createRadialGradient(w*.5,h*.38,20,w*.5,h*.5,Math.max(w,h)*.72);bg.addColorStop(0,dark?(warm?"#342a23":"#2b3540"):"#f9faf9");bg.addColorStop(1,dark?(warm?"#171310":"#141a21"):"#e9eeec");ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 const floor=ctx.createLinearGradient(0,h*.25,w,h*.85);floor.addColorStop(0,warm?"#91735a":dark?"#65747a":"#d8d6cb");floor.addColorStop(1,warm?"#544336":dark?"#46575e":"#b9beb5");
 // Draw the visible platform edges and top plane.
 const floorPoints=corners.map(([x,y])=>p(x,y));const lower=corners.map(([x,y])=>p(x,y,-.45));
 ctx.save();ctx.shadowColor="#0005";ctx.shadowBlur=18;poly(lower,dark?"#131518":"#7f8985");ctx.restore();
 for(let i=0;i<4;i++){const j=(i+1)%4;poly([floorPoints[i],floorPoints[j],lower[j],lower[i]],warm?"#4a3528":"#5b6462","#0002");}
 poly(floorPoints,floor,dark?"#acb5b477":"#6e7f78");
 // A measured tile grid, not a photographed representation of this room.
 for(let x=2;x<W;x+=2)line(p(x,0),p(x,L),dark?"#14212a3a":"#7a8d852d",.8);
 for(let y=2;y<L;y+=2)line(p(0,y),p(W,y),dark?"#14212a3a":"#7a8d852d",.8);
 const front=[p(0,0),p(W,0),p(W,Math.min(1,L)),p(0,Math.min(1,L))];poly(front,warm?"#d69f568f":"#359eab77");line(p(0,0),p(W,0),warm?"#ffc993":"#3cbfc6",2);
 const label=p(W/2,Math.min(.5,L*.08));ctx.font="600 11px system-ui";ctx.textAlign="center";ctx.fillStyle=dark?"#e9f3f3":"#33413e";ctx.fillText("FRONT",label.x,label.y-5);
 const ordered=spots.filter(positioned).map(spot=>({spot,x:spot.positionX/100*W,y:spot.positionY/100*L})).sort((a,b)=>projectRaw(a.x,a.y).y-projectRaw(b.x,b.y).y);
 const cyl=(x:number,y:number,z:number,height:number,diameter:number,color:string)=>{
  const b=p(x,y,z),t=p(x,y,z+height),rx=diameter*scale/2,ry=rx*tilt;
  const g=ctx.createLinearGradient(t.x-rx,t.y,t.x+rx,t.y);g.addColorStop(0,"#15191c");g.addColorStop(.33,color);g.addColorStop(.58,"#444b4d");g.addColorStop(1,"#121518");
  ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(b.x,b.y,rx,ry,0,0,Math.PI);ctx.lineTo(t.x-rx,t.y);ctx.ellipse(t.x,t.y,rx,ry,0,Math.PI,0,true);ctx.closePath();ctx.fill();
  ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(t.x,t.y,rx,ry,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#87908b66";ctx.lineWidth=.6;ctx.stroke();
 };
 for(const {spot,x,y} of ordered){
  const bad=invalid.has(spot.id),chosen=selected===spot.id,assigned=occupied.has(spot.id),color=bad?"#db4d4d":chosen?"#f7b46f":assigned?"#df9c40":"#62ceab";
  const at=p(x,y),isBag=spot.spotType==="bag"||room.templateType==="kickboxing_bags";
  const rx=profile.baseDiameter/2*scale,ry=rx*tilt;
  ctx.fillStyle="#202c2d33";ctx.beginPath();ctx.ellipse(at.x+4,at.y+3,rx*1.25,ry*1.2,0,0,Math.PI*2);ctx.fill();
  if(isBag){cyl(x,y,0,.65,profile.baseDiameter,"#343b3e");cyl(x,y,.65,profile.height-.65,profile.equipmentDiameter,"#343a3c");}
  else{const hw=room.matRotation==="vertical"?1:2.83,hd=room.matRotation==="vertical"?2.83:1;poly([p(x-hw,y-hd,.04),p(x+hw,y-hd,.04),p(x+hw,y+hd,.04),p(x-hw,y+hd,.04)],dark?"#315d59":"#568c80",color);}
  ctx.strokeStyle=color;ctx.lineWidth=chosen?2.2:1;ctx.beginPath();ctx.ellipse(at.x,at.y,rx+2,ry+1,0,0,Math.PI*2);ctx.stroke();
  const top=p(x,y,isBag?profile.height+.18:.08);const badgeR=Math.min(10,Math.max(6,scale*.37));
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(top.x,top.y,badgeR,0,Math.PI*2);ctx.fill();
  ctx.font=`700 ${Math.max(8,Math.min(12,badgeR*1.2))}px system-ui`;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle=bad?"#fff":"#14231d";ctx.fillText(String(spot.spotNumber),top.x,top.y);
 }
}
export default function RoomIsometricPreview({room,spots,theme,invalid,selected,occupied}:{room:Room;spots:Spot[];theme:Theme;invalid:ReadonlyMap<number,string>;selected:number|null;occupied:ReadonlySet<number>}){
 const [angle,setAngle]=useState(-35),canvas=useRef<HTMLCanvasElement>(null),drag=useRef<{x:number;angle:number}|null>(null);
 useEffect(()=>{const el=canvas.current;if(!el)return;const render=()=>{const rect=el.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);if(rect.width<10||rect.height<10)return;el.width=Math.round(rect.width*dpr);el.height=Math.round(rect.height*dpr);const ctx=el.getContext("2d");if(!ctx)return;ctx.setTransform(dpr,0,0,dpr,0,0);drawIsometric(ctx,rect.width,rect.height,room,spots,angle,theme,invalid,selected,occupied);};render();const observer=new ResizeObserver(render);observer.observe(el);return()=>observer.disconnect();},[room,spots,angle,theme,invalid,selected,occupied]);
 return <div className="df-floor-iso"><canvas ref={canvas} aria-label="Rotatable isometric floor plan preview" onPointerDown={e=>{drag.current={x:e.clientX,angle};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(drag.current)setAngle(drag.current.angle+(e.clientX-drag.current.x)*.35);}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}/><div className="df-floor-iso-controls"><button type="button" onClick={()=>setAngle(a=>a-45)} title="Rotate left" aria-label="Rotate left"><ChevronLeft size={17}/></button><button type="button" onClick={()=>setAngle(-35)} title="Reset angle" aria-label="Reset angle"><RotateCcw size={15}/></button><button type="button" onClick={()=>setAngle(a=>a+45)} title="Rotate right" aria-label="Rotate right"><ChevronRight size={17}/></button></div><span className="df-floor-iso-caption">Isometric preview · drag to rotate</span></div>;
}
