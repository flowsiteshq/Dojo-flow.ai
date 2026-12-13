import { buildOrbit, ORBIT_COLORS, ORBIT_TILT, ORB_RADIUS, positionNode, type OrbitNode, type OrbitStatus } from "./leadOrbitModel";
export type OrbitModel=ReturnType<typeof buildOrbit>;
export type Camera={zoom:number;panX:number;panY:number};
export type Hit={node:OrbitNode,x:number,y:number,r:number,label?:{x:number;y:number;w:number;h:number}};
const hash=(n:number)=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)};
export function drawOrbit(ctx:CanvasRenderingContext2D,w:number,h:number,model:OrbitModel,camera:Camera,seconds:number,hoverId:number|null,filter:OrbitStatus|"all"): {hits:Hit[],orb:{x:number;y:number;r:number},labels:number} {
 const cx=w/2+camera.panX,cy=h/2+camera.panY;
 const fit=Math.min(Math.max(120,w-64)/(model.extent*2),Math.max(140,h-65)/(model.extent*2*ORBIT_TILT));
 const scale=fit*camera.zoom;
 ctx.clearRect(0,0,w,h);
 const bg=ctx.createRadialGradient(w*.52,h*.45,0,w*.52,h*.45,Math.max(w,h)*.72);
 bg.addColorStop(0,"#10243a");bg.addColorStop(.53,"#081422");bg.addColorStop(1,"#050a13");
 ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 // A restrained star field, separate from actual data points.
 for(let i=0;i<Math.min(200,Math.floor(w*h/3800));i++){
  const x=hash(i+1)*w,y=hash(i+401)*h;
  ctx.fillStyle=`rgba(179,203,236,${.07+hash(i+803)*.16})`;
  ctx.beginPath();ctx.arc(x,y,hash(i+1001)>.93?1.3:.65,0,Math.PI*2);ctx.fill();
 }
 const ring=(r:number,color:string,dash:number[]=[])=>{
  ctx.strokeStyle=color;ctx.lineWidth=1;ctx.setLineDash(dash);
  ctx.beginPath();ctx.ellipse(cx,cy,r*scale,r*ORBIT_TILT*scale,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
 };
 // Captured inner orbits and the active engagement zone. The dashed boundary
 // marks the limit of orbit; cold leads are intentionally beyond it.
 for(const r of model.capturedRings)ring(r,"#43d88a30");
 for(const r of model.engagedRings)ring(r,"#ffd15d3d");
 ring(model.boundary,"#9ab0cd35",[5,7]);
 // Central captured-lead sun: layered glow and shaded sphere.
 const radius=Math.max(27,ORB_RADIUS*scale);
 const halo=ctx.createRadialGradient(cx,cy,radius*.4,cx,cy,radius*2.55);
 halo.addColorStop(0,"#2ee88d43");halo.addColorStop(.45,"#22c57520");halo.addColorStop(1,"#22c57500");
 ctx.fillStyle=halo;ctx.beginPath();ctx.arc(cx,cy,radius*2.55,0,Math.PI*2);ctx.fill();
 const sphere=ctx.createRadialGradient(cx-radius*.35,cy-radius*.42,radius*.05,cx,cy,radius);
 sphere.addColorStop(0,"#c9ffe0");sphere.addColorStop(.22,"#54f7a1");sphere.addColorStop(.58,"#13a566");sphere.addColorStop(.88,"#086541");sphere.addColorStop(1,"#0a382d");
 ctx.fillStyle=sphere;ctx.strokeStyle="#88ffc1";ctx.lineWidth=1.2;
 ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
 ctx.save();ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.clip();
 ctx.lineWidth=.7;ctx.strokeStyle="#c6ffe02a";
 for(let j=-2;j<=2;j++){ctx.beginPath();ctx.ellipse(cx,cy+j*radius*.26,radius*.95,Math.max(1,radius*.15),-.22,0,Math.PI*2);ctx.stroke();}
 ctx.restore();
 ctx.textAlign="center";ctx.textBaseline="middle";ctx.font=`800 ${Math.max(15,Math.min(32,radius*.55))}px system-ui`;
 ctx.fillStyle="#f2fff7";ctx.shadowColor="#00341c";ctx.shadowBlur=5;ctx.fillText(String(model.counts.captured),cx,cy-3);
 ctx.shadowBlur=0;ctx.font=`600 ${Math.max(8,Math.min(12,radius*.20))}px system-ui`;ctx.fillStyle="#ecfff3";ctx.fillText("CAPTURED",cx,cy+radius*.39);
 // Each record generates exactly one point. At high density, place as many
 // names as can fit; zooming, search, filtering or hovering reveals the rest.
 const visible=model.nodes.filter(n=>filter==="all"||n.status===filter);
 const hits:Hit[]=[];
 for(const n of visible){
  const {x,y}=positionNode(n,seconds,cx,cy,scale);
  if(x< -18||x>w+18||y< -18||y>h+18)continue;
  const color=ORBIT_COLORS[n.status],r=n.lead.id===hoverId?6.5:Math.max(3.3,Math.min(5.7,4.2*Math.sqrt(camera.zoom)));
  ctx.shadowColor=color;ctx.shadowBlur=n.lead.id===hoverId?18:9;
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
  ctx.strokeStyle="#f8fafc66";ctx.lineWidth=.65;ctx.stroke();
  if(n.lead.id===hoverId){ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,r+5,0,Math.PI*2);ctx.stroke();}
  hits.push({node:n,x,y,r});
 }
 const occupied:{x:number;y:number;w:number;h:number}[]=[{x:cx-radius-5,y:cy-radius-5,w:2*radius+10,h:2*radius+10}];
 const hitOverlap=(a:{x:number;y:number;w:number;h:number},b:{x:number;y:number;w:number;h:number})=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
 const ordered=[...hits].sort((a,b)=>Number(b.node.lead.id===hoverId)-Number(a.node.lead.id===hoverId)||a.node.lead.id-b.node.lead.id);
 let labels=0;
 for(const hit of ordered){
  const hover=hit.node.lead.id===hoverId;
  ctx.font=`${hover?"650":"500"} ${hover?13:11}px system-ui`;ctx.textAlign="left";ctx.textBaseline="middle";
  const name=hit.node.name.length>36?hit.node.name.slice(0,34)+"…":hit.node.name;
  const tw=ctx.measureText(name).width+12,th=hover?24:18;
  const candidates=[{x:hit.x+hit.r+5,y:hit.y-th/2,w:tw,h:th},{x:hit.x-tw-hit.r-5,y:hit.y-th/2,w:tw,h:th},{x:hit.x-tw/2,y:hit.y+hit.r+5,w:tw,h:th}];
  const valid=(b:typeof candidates[0])=>b.x>=3&&b.y>=3&&b.x+b.w<=w-3&&b.y+b.h<=h-3;
  let box=candidates.find(b=>valid(b)&&!occupied.some(o=>hitOverlap(b,o))&&!hits.some(p=>p!==hit&&p.x>b.x-3&&p.x<b.x+b.w+3&&p.y>b.y-3&&p.y<b.y+b.h+3));
  if(hover&&!box)box=candidates.find(valid);
  if(!box)continue;
  occupied.push(box);hit.label=box;labels++;
  ctx.fillStyle=hover?"#162b42f5":"#091624c0";
  ctx.beginPath();ctx.roundRect(box.x,box.y,box.w,box.h,5);ctx.fill();
  if(hover){ctx.strokeStyle=ORBIT_COLORS[hit.node.status];ctx.lineWidth=1;ctx.stroke();}
  ctx.fillStyle=hover?"#fff":"#cbd9e9";ctx.fillText(name,box.x+6,box.y+box.h/2);
 }
 ctx.textAlign="left";ctx.textBaseline="alphabetic";
 return {hits,orb:{x:cx,y:cy,r:radius},labels};
}
