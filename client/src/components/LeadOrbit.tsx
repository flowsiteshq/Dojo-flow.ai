import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Minus, Plus, Pause, Play, Orbit, ArrowUpRight, Users, Move } from "lucide-react";
import { buildOrbit, clampZoom, getOrbitStatus, leadName, ORBIT_COLORS, stageName, type OrbitLead, type OrbitStatus } from "./leadOrbitModel";
import { drawOrbit, type Camera, type Hit } from "./leadOrbitScene";

const GROUPS:{id:OrbitStatus;label:string;description:string}[]=[
 {id:"captured",label:"Captured",description:"Enrolled / converted"},
 {id:"engaged",label:"Engaged",description:"In contact or follow-up"},
 {id:"cold",label:"Cold / new",description:"Uncontacted or lost"},
];
type Point={x:number;y:number};
export default function LeadOrbit({leads,onLeadClick,onAddLead}:{leads:OrbitLead[];onLeadClick:(lead:OrbitLead)=>void;onAddLead:()=>void}) {
 const model=useMemo(()=>buildOrbit(leads),[leads]);
 const [filter,setFilter]=useState<OrbitStatus|"all">("all");
 const [zoom,setZoom]=useState(1);
 const [paused,setPaused]=useState(()=>typeof window!=="undefined"&&window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
 const [hovered,setHovered]=useState<number|null>(null);
 const [showRoster,setShowRoster]=useState(true);
 const canvas=useRef<HTMLCanvasElement>(null);
 const camera=useRef<Camera>({zoom:1,panX:0,panY:0});
 const time=useRef(0);
 const hits=useRef<Hit[]>([]);
 const orb=useRef({x:0,y:0,r:0});
 const hover=useRef<number|null>(null);
 const pointers=useRef(new Map<number,Point>());
 const drag=useRef({distance:0,pinch:false});
 const latest=useRef({model,filter,paused});
 latest.current={model,filter,paused};
 const frameRef=useRef(0);
 const setHover=(id:number|null)=>{if(hover.current!==id){hover.current=id;setHovered(id);}};
 const changeZoom=useCallback((factor:number,anchor?:Point)=>{
   const el=canvas.current;if(!el)return;
   const c=camera.current,old=c.zoom,next=clampZoom(old*factor);
   const p=anchor||{x:el.clientWidth/2,y:el.clientHeight/2};
   const centerX=el.clientWidth/2+c.panX,centerY=el.clientHeight/2+c.panY;
   c.panX=p.x+(centerX-p.x)*(next/old)-el.clientWidth/2;
   c.panY=p.y+(centerY-p.y)*(next/old)-el.clientHeight/2;
   c.zoom=next;setZoom(next);
 },[]);
 const reset=()=>{camera.current={zoom:1,panX:0,panY:0};setZoom(1);setHover(null);};
 useEffect(()=>{
  const el=canvas.current;if(!el)return;
  const ctx=el.getContext("2d");if(!ctx)return;
  let w=0,h=0,last=performance.now(),lastDraw=0,active=true;
  let previousSignature = ""; let previousModel: typeof model | null = null;
  const resize=()=>{
   w=el.clientWidth;h=el.clientHeight;
   const dpr=Math.min(window.devicePixelRatio||1,2);
   el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);previousSignature="";
  };
  const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(resize):null;
  observer?.observe(el);window.addEventListener("resize",resize);resize();
  const draw=(now:number)=>{
   if(!active)return;frameRef.current=requestAnimationFrame(draw);
   if(document.hidden){last=now;return;}
   if(now-lastDraw<1000/30)return;
   const dt=Math.min(.08,(now-last)/1000);last=now;lastDraw=now;
   const l=latest.current;
   if(!l.paused&&pointers.current.size===0&&hover.current===null)time.current+=dt;
   const c=camera.current;
   const signature=[w,h,c.zoom,c.panX,c.panY,time.current,hover.current,l.filter].join(":");
   if(w>0&&h>0&&(signature!==previousSignature||l.model!==previousModel)){
    const drawn=drawOrbit(ctx,w,h,l.model,c,time.current,hover.current,l.filter);hits.current=drawn.hits;orb.current=drawn.orb;previousSignature=signature;previousModel=l.model;
   }
  };
  frameRef.current=requestAnimationFrame(draw);
  const wheel=(e:WheelEvent)=>{e.preventDefault();const r=el.getBoundingClientRect();changeZoom(Math.exp(-e.deltaY*.0015),{x:e.clientX-r.left,y:e.clientY-r.top});};
  el.addEventListener("wheel",wheel,{passive:false});
  const media=window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const motion=()=>{if(media?.matches)setPaused(true);};media?.addEventListener?.("change",motion);
  return()=>{active=false;cancelAnimationFrame(frameRef.current);observer?.disconnect();window.removeEventListener("resize",resize);el.removeEventListener("wheel",wheel);media?.removeEventListener?.("change",motion);};
 },[changeZoom]);
 const point=(e:React.PointerEvent<HTMLCanvasElement>):Point=>{const r=e.currentTarget.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
 const findHit=(p:Point)=>[...hits.current].reverse().find(h=>Math.hypot(h.x-p.x,h.y-p.y)<Math.max(12,h.r+5)||(h.label&&p.x>=h.label.x&&p.x<=h.label.x+h.label.w&&p.y>=h.label.y&&p.y<=h.label.y+h.label.h));
 const onDown=(e:React.PointerEvent<HTMLCanvasElement>)=>{
   if(e.pointerType==="mouse"&&e.button!==0)return;
   if(!pointers.current.size)drag.current={distance:0,pinch:false};
   pointers.current.set(e.pointerId,point(e));if(pointers.current.size>1)drag.current.pinch=true;
   e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.style.cursor="grabbing";
 };
 const onMove=(e:React.PointerEvent<HTMLCanvasElement>)=>{
   const p=point(e),before=pointers.current.get(e.pointerId);
   if(!before){if(!pointers.current.size)setHover(findHit(p)?.node.lead.id??null);return;}
   if(pointers.current.size>1){
    const other=[...pointers.current.entries()].find(([id])=>id!==e.pointerId)?.[1];
    if(other){const oldDist=Math.hypot(before.x-other.x,before.y-other.y),newDist=Math.hypot(p.x-other.x,p.y-other.y);if(oldDist>3)changeZoom(newDist/oldDist,{x:(other.x+p.x)/2,y:(other.y+p.y)/2});}
   } else {const dx=p.x-before.x,dy=p.y-before.y;camera.current.panX+=dx;camera.current.panY+=dy;drag.current.distance+=Math.hypot(dx,dy);}
   pointers.current.set(e.pointerId,p);
 };
 const onUp=(e:React.PointerEvent<HTMLCanvasElement>)=>{
   const before=pointers.current.get(e.pointerId),p=point(e);pointers.current.delete(e.pointerId);
   if(!pointers.current.size)e.currentTarget.style.cursor="grab";
   if(!before||drag.current.pinch||drag.current.distance>5)return;
   const found=findHit(p);if(found){onLeadClick(found.node.lead);return;}
   if(Math.hypot(p.x-orb.current.x,p.y-orb.current.y)<orb.current.r)setFilter(f=>f==="captured"?"all":"captured");
 };
 const visibleNodes=useMemo(()=>model.nodes.filter(n=>filter==="all"||n.status===filter),[model,filter]);
 const active=visibleNodes.find(n=>n.lead.id===hovered);
 const buttonStyle={display:"inline-flex",alignItems:"center",justifyContent:"center",gap:7,minHeight:36,padding:"7px 11px",border:"1px solid #35465d",borderRadius:9,background:"#132238",color:"#e0e9f5",fontSize:12,fontWeight:600,cursor:"pointer"} as const;
 return <section aria-label="Interactive lead orbit" style={{border:"1px solid #23334b",borderRadius:18,overflow:"hidden",background:"#0a1423",color:"#e5edf7",boxShadow:"0 16px 45px #03081030"}}>
  <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:12,padding:"14px 16px",borderBottom:"1px solid #26354b",background:"#0d192a"}}>
   <div style={{display:"flex",gap:10,alignItems:"center"}}><Orbit size={23} color="#7bd7b6"/><div><div style={{fontWeight:750,fontSize:17,color:"#f0f6ff"}}>Lead Orbit</div><div style={{fontSize:12,color:"#91a6bc"}}>{model.nodes.length} lead{model.nodes.length===1?"":"s"} · Select a particle to open its record</div></div></div>
   <div role="group" aria-label="Filter orbit" style={{display:"flex",flexWrap:"wrap",gap:7}}>
    <button type="button" onClick={()=>setFilter("all")} aria-pressed={filter==="all"} style={{...buttonStyle,background:filter==="all"?"#263b56":"#132238"}}>All {model.nodes.length}</button>
    {GROUPS.map(g=><button key={g.id} type="button" title={g.description} aria-pressed={filter===g.id} onClick={()=>setFilter(f=>f===g.id?"all":g.id)} style={{...buttonStyle,borderColor:filter===g.id?ORBIT_COLORS[g.id]:"#35465d",color:ORBIT_COLORS[g.id],background:filter===g.id?"#23354a":"#132238"}}><span style={{width:8,height:8,borderRadius:99,background:ORBIT_COLORS[g.id],boxShadow:`0 0 8px ${ORBIT_COLORS[g.id]}`}}/>{g.label} {model.counts[g.id]}</button>)}
   </div>
  </div>
  <div className={showRoster?"grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_250px]":"grid grid-cols-1"} style={{minWidth:0}}>
   <div style={{position:"relative",minWidth:0,background:"#07111f"}}>
    <canvas ref={canvas} tabIndex={0} aria-label="Orbital lead map. Use arrows to pan, plus or minus to zoom. Use the lead roster to select a record with a keyboard." onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={e=>{pointers.current.delete(e.pointerId);if(!pointers.current.size)e.currentTarget.style.cursor="grab";}} onPointerLeave={()=>{if(!pointers.current.size)setHover(null);}} onLostPointerCapture={e=>{pointers.current.delete(e.pointerId);if(!pointers.current.size)e.currentTarget.style.cursor="grab";}} onKeyDown={e=>{const c=camera.current;if(e.key==="+"||e.key==="="){e.preventDefault();changeZoom(1.25);}else if(e.key==="-"){e.preventDefault();changeZoom(.8);}else if(e.key==="Home"){e.preventDefault();reset();}else if(e.key.startsWith("Arrow")){e.preventDefault();c.panX+=e.key==="ArrowLeft"?-40:e.key==="ArrowRight"?40:0;c.panY+=e.key==="ArrowUp"?-40:e.key==="ArrowDown"?40:0;}}} style={{width:"100%",height:"clamp(440px, 66vh, 780px)",display:"block",touchAction:"none",cursor:"grab",outlineOffset:-3}}/>
    <div style={{position:"absolute",top:12,left:12,right:12,display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,pointerEvents:"none"}}>
     <div style={{display:"flex",flexWrap:"wrap",gap:6,pointerEvents:"auto"}}>
      <button type="button" style={buttonStyle} onClick={()=>changeZoom(1.25)} aria-label="Zoom in"><Plus size={16}/></button><button type="button" style={buttonStyle} onClick={()=>changeZoom(.8)} aria-label="Zoom out"><Minus size={16}/></button>
      <button type="button" style={buttonStyle} onClick={reset} title="Reset view"><Crosshair size={15}/> {Math.round(zoom*100)}%</button>
      <button type="button" style={buttonStyle} onClick={()=>setPaused(v=>!v)} aria-label={paused?"Play orbital motion":"Pause orbital motion"} aria-pressed={paused}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>
     </div>
     <button type="button" style={{...buttonStyle,pointerEvents:"auto"}} onClick={()=>setShowRoster(v=>!v)} aria-pressed={showRoster}><Users size={15}/> {showRoster?"Hide roster":"Show roster"}</button>
    </div>
    {!model.nodes.length&&<div style={{position:"absolute",left:"50%",bottom:"12%",transform:"translateX(-50%)",width:"min(88%,320px)",textAlign:"center",background:"#0c1a2bea",border:"1px solid #34445b",borderRadius:12,padding:16}}><strong style={{color:"#f0f5fa"}}>No leads to display</strong><p style={{fontSize:12,color:"#a3b7cd",margin:"6px 0 12px"}}>Add a lead or adjust your search and filters.</p><button onClick={onAddLead} style={{...buttonStyle,background:"#c53045",borderColor:"#e15460",color:"#fff"}}><Plus size={15}/> Add Lead</button></div>}
    {active&&<div style={{position:"absolute",bottom:43,left:12,maxWidth:"calc(100% - 24px)",pointerEvents:"none",padding:"10px 14px",borderRadius:10,background:"#101e32ed",border:`1px solid ${ORBIT_COLORS[active.status]}70`}}><strong style={{color:ORBIT_COLORS[active.status],fontSize:13}}>{active.name}</strong><div style={{fontSize:11,color:"#b6c7db",marginTop:3}}>{stageName(active.lead.status)}{active.lead.source?` · ${active.lead.source}`:""}</div></div>}
    <div style={{position:"absolute",bottom:12,left:12,right:12,display:"flex",alignItems:"center",gap:7,color:"#9eb3ca",fontSize:11,pointerEvents:"none"}}><Move size={13}/> Drag to navigate · Scroll or pinch to zoom · Click a particle</div>
   </div>
   {showRoster&&<aside style={{background:"#0d192a",borderLeft:"1px solid #273951",minWidth:0,padding:14}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}><strong style={{fontSize:14,color:"#f1f5fc"}}>Lead roster</strong><span style={{fontSize:12,color:"#9aafc5"}}>{visibleNodes.length}</span></div>
    <div style={{maxHeight:"clamp(260px, 59vh, 720px)",overflowY:"auto",display:"grid",gap:5}}>
     {visibleNodes.map(n=><button key={n.lead.id} type="button" onMouseEnter={()=>setHover(n.lead.id)} onMouseLeave={()=>setHover(null)} onFocus={()=>setHover(n.lead.id)} onBlur={()=>setHover(null)} onClick={()=>onLeadClick(n.lead)} style={{display:"flex",alignItems:"center",gap:9,width:"100%",textAlign:"left",padding:"10px 8px",border:"1px solid "+(hovered===n.lead.id?"#4b6684":"#22334a"),borderRadius:9,background:hovered===n.lead.id?"#1b3047":"#111f32",color:"#e4edf8",cursor:"pointer"}}>
      <span style={{width:9,height:9,borderRadius:99,flexShrink:0,background:ORBIT_COLORS[n.status],boxShadow:`0 0 8px ${ORBIT_COLORS[n.status]}70`}}/>
      <span style={{flex:1,minWidth:0}}><span style={{display:"block",fontSize:13,fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{leadName(n.lead)}</span><span style={{display:"block",fontSize:11,color:"#91a6bc",marginTop:3}}>{stageName(n.lead.status)}</span></span><ArrowUpRight size={14} color="#91a6bc"/>
     </button>)}
     {!visibleNodes.length&&<p style={{color:"#9aafc5",fontSize:12,lineHeight:1.6}}>No leads in this part of the orbit.</p>}
    </div>
   </aside>}
  </div>
  <div style={{display:"flex",flexWrap:"wrap",gap:12,padding:"11px 16px",borderTop:"1px solid #26354b",fontSize:11,color:"#a2b5ca",background:"#0d192a"}}>{GROUPS.map(g=><span key={g.id} style={{display:"inline-flex",alignItems:"center",gap:6}}><span style={{width:7,height:7,borderRadius:99,background:ORBIT_COLORS[g.id]}}/>{g.description}</span>)}<span style={{marginLeft:"auto"}}>Zoom to reveal crowded labels.</span></div>
 </section>;
}
