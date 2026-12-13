import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Minus, Plus, Pause, Play, Orbit, ArrowUpRight, Users, Move, Phone, MessageSquare, Mail, Calendar, FileText, CheckSquare, ArrowRight, Lock, X } from "lucide-react";
import { buildOrbit, clampZoom, focusCamera, nodeClock, positionNode, orbitFit, MAX_ORBIT_ZOOM, MIN_ORBIT_ZOOM, ORBIT_TIME_SCALE, leadName, ORBIT_COLORS, ENGAGEMENT_TYPES, ENGAGEMENT_META, stageName, type OrbitLead, type OrbitStatus, type OrbitNode, type FocusClock } from "./leadOrbitModel";
import { drawOrbit, type Camera, type Hit, type OrbitAssets } from "./leadOrbitScene";
import "./LeadOrbitPremium.css";

const GROUPS:{id:OrbitStatus;label:string;description:string}[]=[
 {id:"captured",label:"Captured",description:"Enrolled / converted"},
 {id:"engaged",label:"Engaged",description:"In contact or follow-up"},
 {id:"cold",label:"Cold / new",description:"Uncontacted or lost"},
];
const ENGAGEMENT_ICONS = {call:Phone,sms:MessageSquare,email:Mail,meeting:Calendar,note:FileText,task:CheckSquare,status_change:ArrowRight};
type Point={x:number;y:number};
export default function LeadOrbit({leads,onLeadClick,onAddLead,activityUnavailable=false,suspended=false}:{suspended?:boolean;leads:OrbitLead[];activityUnavailable?:boolean;onLeadClick:(lead:OrbitLead)=>void;onAddLead:()=>void}) {
 const model=useMemo(()=>buildOrbit(leads),[leads]);
 const [filter,setFilter]=useState<OrbitStatus|"all">("all");
 const [zoom,setZoom]=useState(1);
 const [paused,setPaused]=useState(()=>typeof window!=="undefined"&&window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
 const [hovered,setHovered]=useState<number|null>(null);
 const [focusedId,setFocusedId]=useState<number|null>(null);
 const [showRoster,setShowRoster]=useState(true);
 const [showEngagements,setShowEngagements]=useState(true);
 const canvas=useRef<HTMLCanvasElement>(null);
 const camera=useRef<Camera>({zoom:1,panX:0,panY:0});
 const time=useRef(0);
 const focus=useRef<FocusClock|null>(null);
 const clockOffsets=useRef(new Map<number,number>());
 const transition=useRef<{from:Camera;to:Camera;start:number}|null>(null);
 const hits=useRef<Hit[]>([]);
 const orb=useRef({x:0,y:0,r:0});
 const hover=useRef<number|null>(null);
 const pointers=useRef(new Map<number,Point>());
 const drag=useRef({distance:0,pinch:false});
 const latest=useRef({model,filter,paused,showRoster,showEngagements,suspended});
 latest.current={model,filter,paused,showRoster,showEngagements,suspended};
 const frameRef=useRef(0);
 const setHover=(id:number|null)=>{if(hover.current!==id){hover.current=id;setHovered(id);}};
 const changeZoom=useCallback((factor:number,anchor?:Point)=>{
   const el=canvas.current;if(!el)return;
   transition.current=null;
   const c=camera.current,old=c.zoom,next=clampZoom(old*factor);
   const inset=latest.current.showRoster&&el.clientWidth>=1024?250:0;
   const originX=(el.clientWidth-inset)/2;
   const centerX=originX+c.panX,centerY=el.clientHeight/2+c.panY;
   const locked=focus.current;
   const selected=locked?latest.current.model.nodes.find(n=>n.lead.id===locked.id):null;
   // Once locked, scroll, pinch, and +/- enlarge around the selected lead, not the cursor.
   const p=selected&&locked?positionNode(selected,locked.seconds,centerX,centerY,orbitFit(el.clientWidth,el.clientHeight,latest.current.model.extent,inset)*old):(anchor||{x:originX,y:el.clientHeight/2});
   c.panX=p.x+(centerX-p.x)*(next/old)-originX;
   c.panY=p.y+(centerY-p.y)*(next/old)-el.clientHeight/2;
   c.zoom=next;setZoom(next);
 },[]);
 const releaseFocus=useCallback(()=>{
   const current=focus.current;
   if(current)clockOffsets.current.set(current.id,current.seconds-time.current);
   focus.current=null;transition.current=null;setFocusedId(null);setZoom(camera.current.zoom);
 },[]);
 const focusLead=(node:OrbitNode)=>{
   const el=canvas.current;if(!el)return;
   const localSeconds=nodeClock(node.lead.id,time.current,focus.current,clockOffsets.current);
   if(focus.current?.id!==node.lead.id)releaseFocus();
   focus.current={id:node.lead.id,seconds:localSeconds};setFocusedId(node.lead.id);setHover(null);
   const inset=latest.current.showRoster&&el.clientWidth>=1024?250:0;
   const target=focusCamera(node,localSeconds,el.clientWidth,el.clientHeight,latest.current.model.extent,inset,Math.max(3.5,camera.current.zoom));
   if(latest.current.paused){camera.current=target;transition.current=null;}
   else transition.current={from:{...camera.current},to:target,start:performance.now()};
   setZoom(target.zoom);
 };
 const reset=()=>{releaseFocus();camera.current={zoom:1,panX:0,panY:0};setZoom(1);setHover(null);};
 useEffect(()=>{
   if(focusedId!==null&&!model.nodes.some(n=>n.lead.id===focusedId&&(filter==="all"||n.status===filter)))releaseFocus();
 },[focusedId,model,filter,releaseFocus]);
 useEffect(()=>{
  const el=canvas.current;if(!el)return;
  const ctx=el.getContext("2d");if(!ctx)return;
  let w=0,h=0,last=performance.now(),lastDraw=0,active=true;
  let previousSignature = ""; let previousModel: typeof model | null = null;
  const assets:OrbitAssets={};let assetVersion=0;
  const nebula=new Image(),sun=new Image();
  nebula.onload=()=>{assets.nebula=nebula;assetVersion++;};sun.onload=()=>{assets.sun=sun;assetVersion++;};
  nebula.src="/environments/lead-nebula.webp";sun.src="/environments/emerald-sun.webp";
  const resize=()=>{
   w=el.clientWidth;h=el.clientHeight;
   const dpr=Math.min(window.devicePixelRatio||1,2);
   el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);previousSignature="";
  };
  const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(resize):null;
  observer?.observe(el);window.addEventListener("resize",resize);resize();
  const draw=(now:number)=>{
   if(!active)return;frameRef.current=requestAnimationFrame(draw);
   if(document.hidden||latest.current.suspended){last=now;return;}
   if(now-lastDraw<1000/30)return;
   const dt=Math.min(.08,(now-last)/1000);last=now;lastDraw=now;
   const l=latest.current;
   if(!l.paused&&pointers.current.size===0)time.current+=dt*ORBIT_TIME_SCALE;
   const animation=transition.current;
   if(animation){
    const progress=Math.min(1,(now-animation.start)/520),ease=1-Math.pow(1-Math.max(0,progress),3);
    camera.current={zoom:animation.from.zoom+(animation.to.zoom-animation.from.zoom)*ease,panX:animation.from.panX+(animation.to.panX-animation.from.panX)*ease,panY:animation.from.panY+(animation.to.panY-animation.from.panY)*ease};
    if(progress>=1)transition.current=null;
   }
   const c=camera.current;
   assets.rightInset=l.showRoster&&w>=1024?250:0;
   assets.showEngagements=l.showEngagements;
   assets.focus=focus.current;assets.offsets=clockOffsets.current;
   const signature=[w,h,c.zoom,c.panX,c.panY,time.current,hover.current,focus.current?.id,focus.current?.seconds,l.filter,l.showEngagements,assets.rightInset,assetVersion].join(":");
   if(w>0&&h>0&&(signature!==previousSignature||l.model!==previousModel)){
    const drawn=drawOrbit(ctx,w,h,l.model,c,time.current,focus.current?.id??hover.current,l.filter,assets);hits.current=drawn.hits;orb.current=drawn.orb;previousSignature=signature;previousModel=l.model;
   }
  };
  frameRef.current=requestAnimationFrame(draw);
  const wheel=(e:WheelEvent)=>{e.preventDefault();const r=el.getBoundingClientRect();changeZoom(Math.exp(-e.deltaY*.0015),{x:e.clientX-r.left,y:e.clientY-r.top});};
  el.addEventListener("wheel",wheel,{passive:false});
  const media=window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const motion=()=>{if(media?.matches)setPaused(true);};media?.addEventListener?.("change",motion);
  return()=>{active=false;nebula.onload=null;sun.onload=null;cancelAnimationFrame(frameRef.current);observer?.disconnect();window.removeEventListener("resize",resize);el.removeEventListener("wheel",wheel);media?.removeEventListener?.("change",motion);};
 },[changeZoom]);
 const point=(e:React.PointerEvent<HTMLCanvasElement>):Point=>{const r=e.currentTarget.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
 const findHit=(p:Point)=>{
   const ordered=[...hits.current].reverse();
   return ordered.find(h=>Math.hypot(h.x-p.x,h.y-p.y)<h.r+3||(h.label&&p.x>=h.label.x&&p.x<=h.label.x+h.label.w&&p.y>=h.label.y&&p.y<=h.label.y+h.label.h))
     ||ordered.find(h=>h.satellites?.some(m=>Math.hypot(m.x-p.x,m.y-p.y)<m.r+4))
     ||ordered.find(h=>Math.hypot(h.x-p.x,h.y-p.y)<12);
 };
 const onDown=(e:React.PointerEvent<HTMLCanvasElement>)=>{
   if(e.pointerType==="mouse"&&e.button!==0)return;
   if(!pointers.current.size){drag.current={distance:0,pinch:false};transition.current=null;setZoom(camera.current.zoom);}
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
   const found=findHit(p);if(found){focusLead(found.node);return;}
   if(Math.hypot(p.x-orb.current.x,p.y-orb.current.y)<orb.current.r)setFilter(f=>f==="captured"?"all":"captured");
 };
 const visibleNodes=useMemo(()=>model.nodes.filter(n=>filter==="all"||n.status===filter),[model,filter]);
 const active=visibleNodes.find(n=>n.lead.id===(focusedId??hovered));
 return <section aria-label="Interactive lead orbit" className={`df-orbit ${showRoster?"df-orbit--roster":""}`} onKeyDown={e=>{if(e.key==="Escape"&&focus.current){e.preventDefault();releaseFocus();}}}>
  <div className="df-orbit-stage">
   <canvas ref={canvas} className="df-orbit-canvas" tabIndex={0} aria-label="Orbital lead map. Use arrows to pan, plus or minus to zoom. Select a lead or moon to zoom in and hold it still. Escape releases focus. Use the lead roster to select a lead with a keyboard." onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={e=>{pointers.current.delete(e.pointerId);if(!pointers.current.size)e.currentTarget.style.cursor="grab";}} onPointerLeave={()=>{if(!pointers.current.size)setHover(null);}} onLostPointerCapture={e=>{pointers.current.delete(e.pointerId);if(!pointers.current.size)e.currentTarget.style.cursor="grab";}} onKeyDown={e=>{const c=camera.current;if(e.key==="+"||e.key==="="){e.preventDefault();changeZoom(1.25);}else if(e.key==="-"){e.preventDefault();changeZoom(.8);}else if(e.key==="Escape"){e.preventDefault();releaseFocus();}else if(e.key==="Home"){e.preventDefault();reset();}else if(e.key.startsWith("Arrow")){e.preventDefault();transition.current=null;c.panX+=e.key==="ArrowLeft"?-40:e.key==="ArrowRight"?40:0;c.panY+=e.key==="ArrowUp"?-40:e.key==="ArrowDown"?40:0;}}}/>
   <div className="df-orbit-legend df-orbit-glass">
    <button type="button" className="df-orbit-legend-title" onClick={()=>setFilter("all")} aria-pressed={filter==="all"}><Orbit size={19}/><span>All leads</span><b>{model.nodes.length}</b></button>
    {GROUPS.map(g=><button key={g.id} type="button" title={g.description} aria-pressed={filter===g.id} onClick={()=>setFilter(f=>f===g.id?"all":g.id)} className={`df-orbit-status ${filter===g.id?"df-orbit-status-active":""}`} style={{"--signal":ORBIT_COLORS[g.id]} as React.CSSProperties}><span className="df-orbit-dot"/><span>{g.label}<small>{g.description}</small></span><b>{model.counts[g.id]}</b></button>)}
    <div className="df-orbit-engagement-legend">
     <button type="button" aria-pressed={showEngagements} onClick={()=>setShowEngagements(v=>!v)} className="df-orbit-engagement-toggle"><Orbit size={15}/><span>Engagement moons</span><i className={showEngagements?"df-orbit-switch-on":"df-orbit-switch-off"}/></button>
     {showEngagements&&<><div className="df-orbit-engagement-key">{ENGAGEMENT_TYPES.map(type=>{const Icon=ENGAGEMENT_ICONS[type];const meta=ENGAGEMENT_META[type];return <span key={type} title={meta.label} style={{color:meta.color}}><Icon size={12}/><span>{meta.label}</span></span>})}</div>
      {model.nodes.some(n=>n.demoEngagements)&&<small className="df-orbit-demo-label">Sample moons on fictional leads</small>}
      {activityUnavailable&&<small className="df-orbit-demo-label">Live activity unavailable</small>}
     </>}
    </div>
   </div>
   <div className="df-orbit-controls df-orbit-glass" role="group" aria-label="Orbit controls">
     <button type="button" onClick={()=>changeZoom(.8)} disabled={zoom<=MIN_ORBIT_ZOOM} aria-label="Zoom out"><Minus size={17}/></button>
     <button type="button" onClick={reset} title="Reset view"><Crosshair size={16}/> {Math.round(zoom*100)}%</button>
     <button type="button" onClick={()=>changeZoom(1.25)} disabled={zoom>=MAX_ORBIT_ZOOM} aria-label="Zoom in" title={zoom>=MAX_ORBIT_ZOOM?"Maximum zoom":"Zoom in"}><Plus size={17}/></button>
     <button type="button" onClick={()=>setPaused(v=>!v)} aria-label={paused?"Play orbital motion":"Pause orbital motion"} aria-pressed={paused}>{paused?<Play size={16}/>:<Pause size={16}/>}</button>
     <button type="button" onClick={()=>setShowRoster(v=>!v)} title={showRoster?"Hide roster":"Show roster"} aria-label={showRoster?"Hide roster":"Show roster"} aria-pressed={showRoster}><Users size={17}/></button>
   </div>
   {!model.nodes.length&&<div className="df-orbit-empty df-orbit-glass"><strong>No leads to display</strong><p>Add a lead or adjust your search.</p><button onClick={onAddLead}><Plus size={15}/> Add Lead</button></div>}
   {active&&<div className={`df-orbit-hover df-orbit-glass ${focusedId!==null?"df-orbit-focused-card":""}`}>{focusedId!==null&&<div className="df-orbit-focus-header"><span><Lock size={12}/> FOCUS LOCK</span><button type="button" onClick={releaseFocus} aria-label="Release lead focus" title="Release focus"><X size={15}/></button></div>}<strong style={{color:ORBIT_COLORS[active.status]}}>{active.name}</strong><small>{stageName(active.lead.status)}{active.lead.source? ` · ${active.lead.source}`:""}</small>{showEngagements&&<div className="df-orbit-engagement-detail"><b>{active.engagements.reduce((total,e)=>total+e.count,0)} {active.demoEngagements?"sample engagements":"logged engagements"}</b>{active.engagements.map(e=>{const Icon=ENGAGEMENT_ICONS[e.type];return <span key={e.type} style={{color:ENGAGEMENT_META[e.type].color}}><Icon size={13}/>{ENGAGEMENT_META[e.type].label}<strong>{e.count}</strong></span>})}</div>}{focusedId!==null&&<div className="df-orbit-focus-actions"><button type="button" onClick={()=>onLeadClick(active.lead)}>Open lead <ArrowUpRight size={13}/></button><button type="button" title="Center focused lead" aria-label="Center focused lead" onClick={()=>focusLead(active)}><Crosshair size={15}/></button></div>}</div>}
   <div className="df-orbit-guide"><Move size={13}/> Drag to navigate · Scroll or pinch to zoom · Select a lead to freeze it</div>
  </div>
  {showRoster&&<aside className="df-orbit-roster df-orbit-glass">
   <div className="df-orbit-roster-heading"><div><strong>Lead roster</strong><small>{visibleNodes.length} active signals</small></div><button type="button" aria-label="Hide roster" onClick={()=>setShowRoster(false)}><Users size={17}/></button></div>
   <div className="df-orbit-roster-list">
    {visibleNodes.map(n=><button key={n.lead.id} type="button" onMouseEnter={()=>setHover(n.lead.id)} onMouseLeave={()=>setHover(null)} onFocus={()=>setHover(n.lead.id)} onBlur={()=>setHover(null)} onClick={()=>focusLead(n)} aria-pressed={focusedId===n.lead.id} className={`df-orbit-roster-item ${hovered===n.lead.id||focusedId===n.lead.id?"df-orbit-roster-active":""}`} style={{"--signal":ORBIT_COLORS[n.status]} as React.CSSProperties}><span className="df-orbit-dot"/><span className="df-orbit-roster-name"><strong>{leadName(n.lead)}</strong><small>{stageName(n.lead.status)}{showEngagements&&n.engagements.length>0?` · ${n.engagements.reduce((sum,e)=>sum+e.count,0)} ${n.demoEngagements?"sample":"engagements"}`:""}</small></span><ArrowUpRight size={14}/></button>)}
    {!visibleNodes.length&&<p className="df-orbit-roster-empty">No leads in this part of the orbit.</p>}
   </div>
  </aside>}
 </section>;
}
