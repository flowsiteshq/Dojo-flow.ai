import React,{useEffect,useMemo,useRef,useState} from "react";
import { AlertTriangle,Box,Check,ChevronDown,Eye,Grid3x3,Image,Layers,Maximize2,MonitorPlay,Move,Pencil,Plus,RotateCcw,Save,Square, Tv,Upload,X,ZoomIn,ZoomOut } from "lucide-react";
import {trpc} from "@/lib/trpc";
import {toast} from "sonner";
import {fitRoom,dragPosition,pointerToRoom,positioned,profileFor,reviewLayout,generatePreset,findOpenStation,validDimensions,type Room,type Spot,type Preset} from "./floorWorkspaceModel";
import RoomIsometricPreview from "./RoomIsometricPreview";
import "./FloorWorkspace.css";
type ViewMode="design"|"kiosk"|"live"|"wall";
type AssignedStudent={spotId:number;studentName:string;beltRank?:string;initials?:string};
type Theme="light"|"dark"|"cinematic";
type Zone={id:string;name:string;type:string;bounds:{x:number;y:number;width:number;height:number}};
interface Props{floorPlan:Room;assignedStudents?:AssignedStudent[];onSpotClick?:(s:Spot)=>void;onModeChange?:(m:ViewMode)=>void;initialMode?:ViewMode;zones?:Zone[];showModeSwitch?:boolean;theme?:Theme}
const MODES=[{id:"design",label:"Design",icon:Pencil},{id:"kiosk",label:"Kiosk preview",icon:Eye},{id:"live",label:"Live class",icon:MonitorPlay},{id:"wall",label:"Wall display",icon:Tv}] as const;
const PRESETS:[Preset,string][]=[["grid","Grid"],["staggered","Staggered"],["perimeter","Perimeter"],["wall","Bag wall"]];
const same=(a:Spot,b:Spot)=>a.positionX===b.positionX&&a.positionY===b.positionY;
const number=(v:number|null|undefined)=>v==null?"—":v.toLocaleString("en-US");
export function CinematicFloorPlanner({floorPlan,assignedStudents=[],onSpotClick,onModeChange,initialMode="design",zones=[],showModeSwitch=true,theme="dark"}:Props){
 const [mode,setMode]=useState<ViewMode>(initialMode),[view,setView]=useState<"plan"|"iso">("plan"),[spots,setSpots]=useState<Spot[]>(floorPlan.spots);
 const [zoom,setZoom]=useState(100),[pan,setPan]=useState({x:0,y:0}),[panMode,setPanMode]=useState(false),[snap,setSnap]=useState(true),[clearance,setClearance]=useState(false);
 const [selectedId,setSelectedId]=useState<number|null>(null),[dragging,setDragging]=useState<number|null>(null),[size,setSize]=useState({width:900,height:480});
 const [showTools,setShowTools]=useState(false),[showBackground,setShowBackground]=useState(false),[opacity,setOpacity]=useState(floorPlan.backgroundOpacity??30),[preset,setPreset]=useState<Preset>("grid"),[draft,setDraft]=useState(false),[busy,setBusy]=useState(false);
 const [backgroundUrl,setBackgroundUrl]=useState(floorPlan.backgroundImageUrl||null);
 const viewport=useRef<HTMLDivElement>(null),floor=useRef<HTMLDivElement>(null),positions=useRef(spots),drag=useRef<{id:number;original:Spot;offset:{x:number;y:number};moved:boolean}|null>(null),panDrag=useRef<{x:number;y:number;pan:{x:number;y:number}}|null>(null);
 const utils=trpc.useUtils(),addStation=trpc.floorPlans.addSpot.useMutation(),removeStation=trpc.floorPlans.removeSpot.useMutation(),updateSpot=trpc.floorPlans.updateSpotPosition.useMutation(),batch=trpc.floorPlans.batchUpdateSpots.useMutation(),background=trpc.floorPlans.updateBackgroundImage.useMutation(),backgroundOpacity=trpc.floorPlans.updateBackgroundOpacity.useMutation();
 const setLocal=(next:Spot[])=>{positions.current=next;setSpots(next)};
 useEffect(()=>{setLocal(floorPlan.spots);setSelectedId(null);setDraft(false);setPan({x:0,y:0});setZoom(100);setBackgroundUrl(floorPlan.backgroundImageUrl||null);setOpacity(floorPlan.backgroundOpacity??30);},[floorPlan.id]);
 useEffect(()=>{if(!drag.current&&!draft&&!busy)setLocal(floorPlan.spots);},[floorPlan.spots]);
 useEffect(()=>{const el=viewport.current;if(!el)return;const resize=()=>{setSize({width:el.clientWidth,height:el.clientHeight});};resize();const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect();},[view]);
 const measured=validDimensions(floorPlan.widthFeet,floorPlan.lengthFeet),W=floorPlan.widthFeet||1,L=floorPlan.lengthFeet||1;
 const fit=fitRoom(size.width,size.height,W,L,size.width<500?35:57),profile=profileFor(floorPlan);
 const review=useMemo(()=>reviewLayout(floorPlan,spots),[floorPlan,spots]);
 const selected=spots.find(s=>s.id===selectedId);
 const assigned=new Map(assignedStudents.map(s=>[s.spotId,s])),occupied=new Set(assignedStudents.map(s=>s.spotId));
 const refresh=()=>{void utils.floorPlans.getById.invalidate({id:floorPlan.id});};
 const select=(s:Spot)=>{setSelectedId(s.id);onSpotClick?.(s);};
 const fitView=()=>{setZoom(100);setPan({x:0,y:0});};
 const changeMode=(m:ViewMode)=>{setMode(m);onModeChange?.(m);if(m!=="design"){setShowTools(false);setShowBackground(false);}};
 const startSpot=(s:Spot,e:React.PointerEvent<HTMLButtonElement>)=>{
  if(mode!=="design"||panMode||busy||!measured||!positioned(s))return;
  e.stopPropagation();e.preventDefault();const rect=floor.current?.getBoundingClientRect();if(!rect)return;
  select(s);drag.current={id:s.id,original:{...s},offset:{x:e.clientX-(rect.left+rect.width*s.positionX/100),y:e.clientY-(rect.top+rect.height*s.positionY/100)},moved:false};setDragging(s.id);e.currentTarget.setPointerCapture(e.pointerId);
 };
 const startPan=(e:React.PointerEvent<HTMLDivElement>)=>{if(!panMode||drag.current)return;panDrag.current={x:e.clientX,y:e.clientY,pan};e.currentTarget.setPointerCapture(e.pointerId);};
 const pointerMove=(e:React.PointerEvent<HTMLDivElement>)=>{
  if(drag.current){const rect=floor.current?.getBoundingClientRect();if(!rect)return;const d=drag.current,raw=pointerToRoom(e.clientX,e.clientY,rect,d.offset),p=dragPosition(floorPlan,raw.x,raw.y,snap);
   if(p.x!==d.original.positionX||p.y!==d.original.positionY)d.moved=true;
   if(d.moved)setLocal(positions.current.map(s=>s.id===d.id?{...s,positionX:p.x,positionY:p.y}:s));return;
  }
  if(panDrag.current){const p=panDrag.current;setPan({x:p.pan.x+e.clientX-p.x,y:p.pan.y+e.clientY-p.y});}
 };
 const persistSpot=async(next:Spot,original:Spot)=>{
  if(!positioned(next))return;
  setBusy(true);
  try{await updateSpot.mutateAsync({spotId:next.id,positionX:next.positionX,positionY:next.positionY});refresh();toast.success(`Station ${next.spotNumber} position saved`);}
  catch{setLocal(positions.current.map(s=>s.id===original.id?original:s));toast.error("Unable to save station position. Previous position restored.");}finally{setBusy(false);}
 };
 const pointerUp=()=>{panDrag.current=null;const d=drag.current;drag.current=null;setDragging(null);if(!d||!d.moved)return;const next=positions.current.find(s=>s.id===d.id);if(next&&!same(next,d.original)&&!draft)void persistSpot(next,d.original);};
 const pointerCancel=()=>{panDrag.current=null;const d=drag.current;drag.current=null;setDragging(null);if(d)setLocal(positions.current.map(s=>s.id===d.id?d.original:s));};
 const nudge=(s:Spot,e:React.KeyboardEvent<HTMLButtonElement>)=>{
  if(mode!=="design"||busy||!measured||!positioned(s)||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;e.preventDefault();
  const step=e.shiftKey ? .25 : 1,p=dragPosition(floorPlan,s.positionX+(e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0)/W*100,s.positionY+(e.key==="ArrowUp"?-step:e.key==="ArrowDown"?step:0)/L*100,snap&&!e.shiftKey);
  const next={...s,positionX:p.x,positionY:p.y};setLocal(positions.current.map(p=>p.id===s.id?next:p));select(next);if(!draft)void persistSpot(next,s);
 };
 const applyPreset=()=>{const result=generatePreset(floorPlan,spots,preset);if(!result.positions){toast.error(result.message||"This layout cannot fit the room.");return;}setLocal(result.positions);setDraft(true);};
 const savePreset=async()=>{if(!draft)return;setBusy(true);try{await batch.mutateAsync({floorPlanId:floorPlan.id,spots:positions.current.filter(positioned).map(s=>({spotId:s.id,positionX:s.positionX,positionY:s.positionY}))});setDraft(false);refresh();toast.success("Layout saved. Existing station IDs were preserved.");}catch{toast.error("Could not save layout. Your preview remains open.");}finally{setBusy(false);}};
 const discardPreset=()=>{setLocal(floorPlan.spots);setDraft(false);};
 const saveBackground=async(url:string|null)=>{try{await background.mutateAsync({floorPlanId:floorPlan.id,backgroundImageUrl:url,backgroundOpacity:opacity});setBackgroundUrl(url);refresh();toast.success(url?"Room background saved":"Room background removed");}catch{toast.error("Could not save room background");}};
 const upload=async(file:File)=>{if(!file.type.startsWith("image/")){toast.error("Choose an image file");return;}try{const form=new FormData();form.append("file",file);const res=await fetch("/api/upload",{method:"POST",body:form});if(!res.ok)throw Error("Upload failed");const data=await res.json();if(!data.url)throw Error("No image URL");await saveBackground(data.url);}catch{toast.error("Unable to upload room image");}};

 const createStation=async()=>{if(draft||busy)return;const point=findOpenStation(floorPlan,spots);if(!point){toast.error("No open position satisfies the current modeled clearance.");return;}setBusy(true);try{await addStation.mutateAsync({floorPlanId:floorPlan.id,positionX:point.x,positionY:point.y});await utils.floorPlans.getById.invalidate({id:floorPlan.id});const plan=await utils.floorPlans.getById.fetch({id:floorPlan.id});setLocal(plan.spots);toast.success("Station added");}catch(error:any){toast.error(error.message||"Unable to add station");}finally{setBusy(false);}};
 const deleteStation=async()=>{if(!selected||draft||busy)return;if(!window.confirm(`Remove station ${selected.spotNumber}? Existing assigned stations cannot be removed.`))return;setBusy(true);try{await removeStation.mutateAsync({floorPlanId:floorPlan.id,spotId:selected.id});setLocal(positions.current.filter(s=>s.id!==selected.id));setSelectedId(null);refresh();toast.success("Station removed");}catch(error:any){toast.error(error.message||"Unable to remove station");}finally{setBusy(false);}};
 const capacity=review.capacity?.maxCapacity,over=capacity!=null&&spots.length>capacity,unavailable=spots.filter(s=>s.isAvailable===0).length;
 return <section className="df-floor-planner" data-floor-theme={theme} aria-label="Floor planner">
  <div className="df-floor-planner-heading"><div><h2>{floorPlan.roomName}</h2><p>{measured?`${W} × ${L} ft · ${number(W*L)} sq ft`:"Room dimensions not recorded"} · {spots.length} stations</p></div><div className="df-floor-badge"><span/>{mode==="design"?"Design workspace":"Preview mode"}</div></div>
  {(over||review.invalid.size>0||review.unplaced>0)&&<div className="df-floor-warning" role="status"><AlertTriangle size={21}/><div><strong>{over?`Layout exceeds the configured planning capacity`:review.invalid.size?`${review.invalid.size} station${review.invalid.size===1?"":"s"} require clearance review`:"Some stations have no saved position"}</strong><p>{over?`${spots.length} stations placed · ${capacity} estimated with current spacing. `:""}{review.invalid.size?`${review.invalid.size} placements are outside the modeled clearances. `:""}{review.unplaced?`${review.unplaced} unpositioned. `:""}Existing stations are preserved. This is a layout estimate, not an occupancy or safety certification.</p></div></div>}
  <div className="df-floor-toolbar"><div className="df-floor-segmented" role="group" aria-label="Usage mode">{showModeSwitch&&MODES.map(m=><button key={m.id} type="button" className={mode===m.id?"active":""} aria-pressed={mode===m.id} onClick={()=>changeMode(m.id)}><m.icon size={16}/><span>{m.label}</span></button>)}</div><div className="df-floor-segmented df-floor-view-select" role="group" aria-label="Drawing view"><button type="button" aria-pressed={view==="plan"} onClick={()=>{setView("plan");fitView();}}><Square size={16}/> Plan</button><button type="button" aria-pressed={view==="iso"} onClick={()=>setView("iso")}><Box size={16}/> 3D preview</button></div></div>
  <div className="df-floor-controls"><div className="df-floor-control-group">{mode==="design"&&<><button type="button" className="df-floor-primary" onClick={createStation} disabled={busy||draft||!measured||over||spots.length===(capacity??-1)}><Plus size={16}/> Add station</button><button type="button" className="df-floor-button" aria-pressed={showTools} onClick={()=>setShowTools(v=>!v)}><Layers size={16}/> Layout <ChevronDown size={13}/></button><button type="button" className="df-floor-button" aria-pressed={showBackground} onClick={()=>setShowBackground(v=>!v)}><Image size={16}/> Background</button></>}</div><div className="df-floor-control-group">{view==="plan"&&<><div className="df-floor-zoom"><button type="button" onClick={()=>setZoom(z=>Math.max(50,z-25))} aria-label="Zoom out" disabled={zoom<=50}><ZoomOut size={17}/></button><span>{zoom}%</span><button type="button" onClick={()=>setZoom(z=>Math.min(300,z+25))} aria-label="Zoom in" disabled={zoom>=300}><ZoomIn size={17}/></button></div><button type="button" className="df-floor-button" onClick={fitView} title="Fit room to view"><Maximize2 size={16}/> Fit</button><button type="button" className="df-floor-button" onClick={()=>setPanMode(v=>!v)} aria-pressed={panMode} title="Pan mode"><Move size={16}/></button>{mode==="design"&&<><button type="button" className="df-floor-button" onClick={()=>setSnap(v=>!v)} aria-pressed={snap} title="Snap to one-foot grid"><Grid3x3 size={16}/> Snap</button><button type="button" className="df-floor-button" onClick={()=>setClearance(v=>!v)} aria-pressed={clearance} title="Show modeled clearance zones">Clearances</button></>}</>}</div></div>
  {showTools&&mode==="design"&&<div className="df-floor-tool-panel"><div><strong>Arrange existing stations</strong><small>Preview a preset without changing station IDs. Save when satisfied.</small></div><div className="df-floor-preset-buttons">{PRESETS.map(([id,label])=><button key={id} type="button" aria-pressed={preset===id} className="df-floor-button" onClick={()=>setPreset(id)}>{label}</button>)}</div><button type="button" className="df-floor-button" onClick={applyPreset} disabled={busy||!spots.length}>Preview layout</button>{draft&&<><button className="df-floor-primary" onClick={savePreset} disabled={busy}><Save size={15}/> Save layout</button><button className="df-floor-button" onClick={discardPreset} disabled={busy}>Discard</button></>}</div>}
  {draft&&!showTools&&<div className="df-floor-tool-panel"><strong>Unsaved layout preview</strong><button className="df-floor-primary" onClick={savePreset} disabled={busy}><Save size={15}/> Save layout</button><button className="df-floor-button" onClick={discardPreset} disabled={busy}>Discard</button></div>}
  {showBackground&&mode==="design"&&<div className="df-floor-tool-panel"><strong>Room background</strong><label className="df-floor-button df-floor-upload"><Upload size={15}/> {backgroundUrl?"Replace image":"Upload image"}<input type="file" accept="image/*" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value="";}}/></label>{backgroundUrl&&<><label className="df-floor-opacity">Opacity <input type="range" min="0" max="80" value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/>{opacity}%</label><button className="df-floor-button" onClick={async()=>{try{await backgroundOpacity.mutateAsync({floorPlanId:floorPlan.id,backgroundOpacity:opacity});refresh();toast.success("Opacity saved");}catch{toast.error("Unable to save opacity");}}}>Save opacity</button><button className="df-floor-button" onClick={()=>void saveBackground(null)}>Remove image</button></>}<button className="df-floor-button" onClick={()=>setShowBackground(false)} aria-label="Close background tools"><X size={16}/></button></div>}
  {!measured?<div className="df-floor-empty"><AlertTriangle size={28}/><h3>Room dimensions required</h3><p>Edit room settings to enter measured width and length before planning equipment.</p></div>:view==="iso"?<RoomIsometricPreview room={floorPlan} spots={spots} theme={theme} invalid={review.invalid} selected={selectedId} occupied={occupied}/>:<div ref={viewport} className={`df-floor-viewport ${panMode?"pan-enabled":""}`} onPointerDown={startPan} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel} onWheel={e=>{if(e.ctrlKey||e.metaKey)setZoom(z=>Math.max(50,Math.min(300,z+(e.deltaY>0?-25:25))));}}>
    <div className="df-floor-room-wrap" style={{transform:`translate(-50%,-50%) translate(${pan.x}px,${pan.y}px) scale(${zoom/100})`,width:fit.width,height:fit.height}}>
     <div className="df-floor-ruler df-floor-ruler-x"><i/><span>{W} ft</span><i/></div><div className="df-floor-ruler df-floor-ruler-y"><i/><span>{L} ft</span><i/></div>
     <div className="df-floor-room" ref={floor} style={{"--grid-size":`${fit.pxPerFoot*2}px`} as React.CSSProperties}>
      {backgroundUrl&&<div className="df-floor-room-image" style={{backgroundImage:`url(${JSON.stringify(backgroundUrl)})`,opacity:opacity/100}}/>}
      <div className="df-floor-front"><span>FRONT OF CLASS</span></div>
      {zones.map(z=><div key={z.id} className="df-floor-zone" style={{left:z.bounds.x+"%",top:z.bounds.y+"%",width:z.bounds.width+"%",height:z.bounds.height+"%"}}>{z.name}</div>)}
      {spots.filter(positioned).map(spot=>{
       const bad=review.invalid.has(spot.id),chosen=spot.id===selectedId,isBag=spot.spotType==="bag"||floorPlan.templateType==="kickboxing_bags",isRank=spot.spotType==="rank_position"&&!isBag;
       const visualW=(isBag?profile.baseDiameter:isRank?2.5:floorPlan.matRotation==="horizontal"?5.67:2)*fit.pxPerFoot,visualH=(isBag?profile.baseDiameter:isRank?2.5:floorPlan.matRotation==="horizontal"?2:5.67)*fit.pxPerFoot;
       const assignment=assigned.get(spot.id);
       return <div className="df-floor-station" key={spot.id} style={{left:`${spot.positionX}%`,top:`${spot.positionY}%`,zIndex:chosen?6:3}}>
        {mode==="design"&&(clearance||chosen||dragging===spot.id)&&<div className={`df-floor-clearance ${bad?"invalid":""}`} style={{width:profile.effectiveStationDiameter*fit.pxPerFoot,height:profile.effectiveStationDiameter*fit.pxPerFoot}}/>}
        <button type="button" className={`df-floor-spot ${isBag?"bag":isRank?"rank":"mat"} ${bad?"invalid":""} ${chosen?"selected":""} ${assignment?"occupied":""} ${spot.isAvailable===0?"unavailable":""}`} style={{width:Math.max(10,visualW),height:Math.max(10,visualH),"--marker-font":`${Math.min(13,Math.max(8,visualW*.37))}px`} as React.CSSProperties} onClick={()=>select(spot)} onPointerDown={e=>startSpot(spot,e)} onKeyDown={e=>nudge(spot,e)} aria-label={`Station ${spot.spotNumber}${bad?", review clearance":""}`} title={review.invalid.get(spot.id)||spot.spotLabel}><span>{spot.spotNumber}</span></button>
        {assignment&&mode!=="design"&&<span className="df-floor-assignee">{assignment.studentName}</span>}
       </div>;
      })}
     </div>
    </div><div className="df-floor-canvas-caption">Overhead view · 2 ft grid{panMode?" · Drag to pan":mode==="design"?" · Drag a station or use arrow keys":""}</div>
  </div>}
  <div className="df-floor-inspector"><div className="df-floor-inspector-info"><span><i className="available"/> Available</span><span><i className="occupied"/> Occupied</span><span><i className="review"/> Review clearance</span>{unavailable>0&&<span>{unavailable} unavailable</span>}</div>{selected&&positioned(selected)?<div className="df-floor-selected"><strong>Station {selected.spotNumber}</strong>{mode==="design"&&<button type="button" className="df-floor-remove" disabled={busy||draft} onClick={deleteStation}>Remove</button>}<span>{(selected.positionX*W/100).toFixed(1)} ft X · {(selected.positionY*L/100).toFixed(1)} ft Y</span>{review.invalid.has(selected.id)&&<span className="df-floor-review-text">{review.invalid.get(selected.id)}</span>}</div>:<span>{mode==="design"?"Select a station to inspect it.":assignedStudents.length?"Assignments shown":"No session assignments connected · preview only"}</span>}<b>{spots.length} stations · {assignedStudents.length} assigned</b></div>
 </section>;
}
