import { buildOrbit, ORBIT_COLORS, ORBIT_TILT, ORB_RADIUS, positionNode, orbitFit, nodeClock, focusedParticleGeometry, type FocusClock, satelliteTypes, ENGAGEMENT_META, type EngagementType, type OrbitNode, type OrbitStatus } from "./leadOrbitModel";
export type OrbitModel=ReturnType<typeof buildOrbit>;
export type Camera={zoom:number;panX:number;panY:number};
export type OrbitAssets={nebula?:CanvasImageSource;sun?:CanvasImageSource;rightInset?:number;showEngagements?:boolean;focus?:FocusClock|null;offsets?:ReadonlyMap<number,number>};
export type Hit={node:OrbitNode,x:number,y:number,r:number,satellites?:{x:number;y:number;r:number;type:EngagementType}[],label?:{x:number;y:number;w:number;h:number}};
const hash=(n:number)=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)};
export function drawOrbit(ctx:CanvasRenderingContext2D,w:number,h:number,model:OrbitModel,camera:Camera,seconds:number,hoverId:number|null,filter:OrbitStatus|"all",assets:OrbitAssets={}): {hits:Hit[],orb:{x:number;y:number;r:number},labels:number} {
 const viewWidth=w-(assets.rightInset||0);
 const cx=viewWidth/2+camera.panX,cy=h/2+camera.panY;
 const fit=orbitFit(w,h,model.extent,assets.rightInset||0);
 const scale=fit*camera.zoom;
 ctx.clearRect(0,0,w,h);
 const bg=ctx.createRadialGradient(w*.52,h*.45,0,w*.52,h*.45,Math.max(w,h)*.72);
 bg.addColorStop(0,"#10243a");bg.addColorStop(.53,"#081422");bg.addColorStop(1,"#050a13");
 ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 if(assets.nebula){const img=assets.nebula as HTMLImageElement;const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height; if(iw&&ih){const factor=Math.max(w/iw,h/ih);ctx.globalAlpha=.94;ctx.drawImage(img,(w-iw*factor)/2,(h-ih*factor)/2,iw*factor,ih*factor);ctx.globalAlpha=1;}}
 const vignette=ctx.createRadialGradient(w*.52,h*.49,Math.min(w,h)*.2,w*.52,h*.49,Math.max(w,h)*.72);vignette.addColorStop(0,'#030a1400');vignette.addColorStop(1,'#02081255');ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);
 // A restrained star field, separate from actual data points.
 for(let i=0;i<Math.min(200,Math.floor(w*h/3800));i++){
  const x=hash(i+1)*w,y=hash(i+401)*h;
  ctx.fillStyle=`rgba(179,203,236,${.07+hash(i+803)*.16})`;
  ctx.beginPath();ctx.arc(x,y,hash(i+1001)>.93?1.3:.65,0,Math.PI*2);ctx.fill();
 }
 const ring=(r:number,color:string,dash:number[]=[])=>{
  ctx.strokeStyle=color;ctx.lineWidth=1.25;ctx.setLineDash(dash);ctx.shadowColor=color;ctx.shadowBlur=7;
  ctx.beginPath();ctx.ellipse(cx,cy,r*scale,r*ORBIT_TILT*scale,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);ctx.shadowBlur=0;
 };
 const radius=Math.max(36,ORB_RADIUS*scale);
 const macroAlpha=assets.focus?Math.max(0,1-Math.max(0,camera.zoom-8)/12):1;
 if(macroAlpha>0){ctx.save();ctx.globalAlpha=macroAlpha;
 // Captured inner orbits and the active engagement zone. The dashed boundary
 // marks the limit of orbit; cold leads are intentionally beyond it.
 for(const r of model.capturedRings)ring(r,"#3dffa16b");
 for(const r of model.engagedRings)ring(r,"#ffd66a9d");
 ring(model.boundary,"#66c7c740",[5,8]);
 // Central captured-lead sun: layered glow and shaded sphere.
 const halo=ctx.createRadialGradient(cx,cy,radius*.4,cx,cy,radius*2.55);
 halo.addColorStop(0,"#2ee88d89");halo.addColorStop(.42,"#22c57539");halo.addColorStop(1,"#22c57500");
 ctx.fillStyle=halo;ctx.beginPath();ctx.arc(cx,cy,radius*2.55,0,Math.PI*2);ctx.fill();
 const sphere=ctx.createRadialGradient(cx-radius*.35,cy-radius*.42,radius*.05,cx,cy,radius);
 sphere.addColorStop(0,"#c9ffe0");sphere.addColorStop(.22,"#54f7a1");sphere.addColorStop(.58,"#13a566");sphere.addColorStop(.88,"#086541");sphere.addColorStop(1,"#0a382d");
 ctx.fillStyle=sphere;ctx.strokeStyle="#88ffc1";ctx.lineWidth=1.2;
 ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
 if(assets.sun){ctx.save();ctx.translate(cx,cy);ctx.rotate(seconds*.035);const size=radius*2.82;ctx.filter='hue-rotate(25deg)';ctx.drawImage(assets.sun,-size/2,-size/2,size,size);ctx.restore();}
 ctx.save();ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.clip();
 ctx.lineWidth=.7;ctx.strokeStyle="#c6ffe02a";
 if(!assets.sun)for(let j=-2;j<=2;j++){ctx.beginPath();ctx.ellipse(cx,cy+j*radius*.26,radius*.95,Math.max(1,radius*.15),-.22,0,Math.PI*2);ctx.stroke();}
 ctx.restore();
 ctx.textAlign="center";ctx.textBaseline="middle";ctx.font=`800 ${Math.max(24,Math.min(88,radius*.67))}px system-ui`;
 ctx.fillStyle="#f2fff7";ctx.shadowColor="#00341c";ctx.shadowBlur=5;ctx.fillText(String(model.counts.captured),cx,cy+radius*.16);
 ctx.shadowBlur=0;ctx.font=`700 ${Math.max(9,Math.min(21,radius*.20))}px system-ui`;ctx.fillStyle="#ecfff3";ctx.shadowColor="#00341c";ctx.shadowBlur=5;ctx.fillText("CAPTURED",cx,cy-radius*.34);ctx.shadowBlur=0;
 ctx.restore();}
 // Each record generates one main lead particle with smaller activity satellites. At high density, place as many
 // names as can fit; zooming, search, filtering or hovering reveals the rest.
 const visible=model.nodes.filter(n=>filter==="all"||n.status===filter);
 const hits:Hit[]=[];
 const offsets=assets.offsets||new Map<number,number>();
 for(const n of visible){
  const localTime=nodeClock(n.lead.id,seconds,assets.focus||null,offsets);
  const {x,y}=positionNode(n,localTime,cx,cy,scale);
  const locked=assets.focus?.id===n.lead.id;
  const geometry=locked?focusedParticleGeometry(camera.zoom,viewWidth,h):null;
  const padding=geometry?geometry.orbitRadius+geometry.ringGap+geometry.moonRadius:18;
  if(x< -padding||x>w+padding||y< -padding||y>h+padding)continue;
  const color=ORBIT_COLORS[n.status],r=geometry?geometry.radius:n.lead.id===hoverId?4:Math.max(1.9,Math.min(4.2,2.7*Math.sqrt(camera.zoom)));
  const focused=n.lead.id===hoverId;
  const satellites:NonNullable<Hit["satellites"]>=[];
  if(assets.showEngagements!==false&&n.engagements.length){
   const types=satelliteTypes(n.engagements,focused||camera.zoom>=3?14:camera.zoom>=1.65?8:4);
   const rings=types.length>8?2:1;
   const orbitRadius=geometry?geometry.orbitRadius:r+Math.min(17,5.8+camera.zoom*1.9)+(focused?2:0);
   const tilt=.72,phase=n.lead.id*2.39996;
   for(let j=0;j<rings;j++){
    const rr=orbitRadius+j*(geometry?geometry.ringGap:7);
    ctx.strokeStyle=focused?"#d5edf57f":"#afcde32b";ctx.lineWidth=geometry?Math.min(1.4,.55+camera.zoom*.03):.55;ctx.beginPath();
    ctx.ellipse(x,y,rr,rr*tilt,phase*.5,0,Math.PI*2);ctx.stroke();
    const group=types.slice(j*8,j*8+8);
    for(let k=0;k<group.length;k++){
     const type=group[k],theta=phase+k*Math.PI*2/group.length+localTime*(j?-.8:1.05);
     const dx=Math.cos(theta)*rr,dy=Math.sin(theta)*rr*tilt,rotation=phase*.5;
     const sx=x+dx*Math.cos(rotation)-dy*Math.sin(rotation),sy=y+dx*Math.sin(rotation)+dy*Math.cos(rotation);
     const sr=geometry?geometry.moonRadius:focused?1.7:Math.min(1.7,.72+camera.zoom*.22),signal=ENGAGEMENT_META[type].color;
     ctx.fillStyle=signal;ctx.shadowColor=signal;ctx.shadowBlur=geometry?Math.min(20,4+sr):focused?6:3;
     ctx.beginPath();ctx.arc(sx,sy,sr,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
     ctx.fillStyle="#ffffffc9";ctx.beginPath();ctx.arc(sx,sy,Math.max(.28,sr*.29),0,Math.PI*2);ctx.fill();
     satellites.push({x:sx,y:sy,r:sr,type});
    }
   }
  }
  ctx.shadowColor=color;ctx.shadowBlur=geometry?Math.min(32,8+r*.6):n.lead.id===hoverId?13:7;
  if(geometry&&camera.zoom>=8){const globe=ctx.createRadialGradient(x-r*.28,y-r*.28,.1,x,y,r);globe.addColorStop(0,"#f4fffc");globe.addColorStop(.26,color);globe.addColorStop(.8,color+"aa");globe.addColorStop(1,"#081822");ctx.fillStyle=globe;}else ctx.fillStyle=color;
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
  ctx.strokeStyle="#fff8";ctx.lineWidth=geometry?Math.min(1.6,.65+r*.025):.65;ctx.stroke();if(!geometry||camera.zoom<8){ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(x,y,Math.max(.5,r*.23),0,Math.PI*2);ctx.fill();}
  if(n.lead.id===hoverId){ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,r+3,0,Math.PI*2);ctx.stroke();}
  hits.push({node:n,x,y,r,satellites});
 }
 const occupied:{x:number;y:number;w:number;h:number}[]=macroAlpha>0?[{x:cx-radius-5,y:cy-radius-5,w:2*radius+10,h:2*radius+10}]:[];
 const hitOverlap=(a:{x:number;y:number;w:number;h:number},b:{x:number;y:number;w:number;h:number})=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
 const ordered=[...hits].sort((a,b)=>Number(b.node.lead.id===hoverId)-Number(a.node.lead.id===hoverId)||a.node.lead.id-b.node.lead.id);
 let labels=0;
 for(const hit of ordered){
  const hover=hit.node.lead.id===hoverId;
  ctx.font=`${hover?"600":"500"} ${hover?14:12}px system-ui`;ctx.textAlign="left";ctx.textBaseline="middle";
  const name=hit.node.name.length>36?hit.node.name.slice(0,34)+"…":hit.node.name;
  const tw=ctx.measureText(name).width+14,th=hover?25:21;
  const offset=hit.r+(hover&&hit.satellites?.length?13:5);
  const candidates=[{x:hit.x+offset,y:hit.y-th/2,w:tw,h:th},{x:hit.x-tw-offset,y:hit.y-th/2,w:tw,h:th},{x:hit.x-tw/2,y:hit.y+offset,w:tw,h:th}];
  const valid=(b:typeof candidates[0])=>b.x>=3&&b.y>=3&&b.x+b.w<=w-3&&b.y+b.h<=h-3;
  let box=candidates.find(b=>valid(b)&&!occupied.some(o=>hitOverlap(b,o))&&!hits.some(p=>p!==hit&&p.x>b.x-3&&p.x<b.x+b.w+3&&p.y>b.y-3&&p.y<b.y+b.h+3));
  if(hover&&!box)box=candidates.find(valid);
  if(!box)continue;
  occupied.push(box);hit.label=box;labels++;
  ctx.fillStyle=hover?"#112c3af5":"#06161bd9";
  ctx.beginPath();ctx.roundRect(box.x,box.y,box.w,box.h,5);ctx.fill();
  ctx.strokeStyle=hover?ORBIT_COLORS[hit.node.status]:ORBIT_COLORS[hit.node.status]+"65";ctx.lineWidth=.8;ctx.stroke();
  ctx.fillStyle=hover?"#fff":"#edf7fb";ctx.fillText(name,box.x+6,box.y+box.h/2);
 }
 ctx.textAlign="left";ctx.textBaseline="alphabetic";
 return {hits,orb:{x:cx,y:cy,r:macroAlpha>0?radius:0},labels};
}
