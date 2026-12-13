import {useMemo,useRef,useState} from "react";
import {Box,ChevronDown,ChevronRight,Check,AlertTriangle,ArrowUpRight,Grid3x3,Layers,MapPin,Maximize,MousePointer2,Move,Plus,Redo2,RotateCcw,Ruler,Save,Square,Trash2,Undo2,ZoomIn,ZoomOut,Eye,EyeOff,Package,ScrollText} from "lucide-react";
import {reviewLayout,positioned,type Preset} from "./floorWorkspaceModel";
import {addDraftSpot,arrangeDraft,changeCount,createDraft,draftKey,moveSpot,roomDimensions,spotType,templateNames,validateDraft,type StudioDraft,type Template,type Tool,type View} from "./floorStudioModel";
import FloorStudioScene from "./FloorStudioScene";
import FloorStudioPlan from "./FloorStudioPlan";
import "./FloorStudio.css";
type Theme="light"|"dark"|"cinematic";
export type StudioPlanList={id:number;roomName:string;templateType:string;locationId:number|null;widthFeet:number|null;lengthFeet:number|null};
export type StudioLocation={id:number;name:string};
type Props={theme:Theme;initialDraft:StudioDraft;plans:StudioPlanList[];locations:StudioLocation[];onLoadRoom:(id:number)=>void;onNewRoom:()=>void;onSave:(draft:StudioDraft,base:StudioDraft|null)=>Promise<StudioDraft>;onDeleteRoom:(id:number)=>Promise<void>;onPreview?:()=>void};
const TOOLS=[{id:"select",label:"Select",icon:MousePointer2},{id:"move",label:"Move",icon:Move},{id:"measure",label:"Measure",icon:Ruler},{id:"equipment",label:"Equipment",icon:Package},{id:"orbit",label:"Orbit / pan",icon:RotateCcw}] as const;
const PRESETS:[Preset,string][]=[["grid","Grid"],["staggered","Staggered"],["perimeter","Perimeter"],["wall","Wall"]];
const EQUIPMENT:[Template,string,string][]=[["kickboxing_bags","Freestanding bag","WaveMaster-style"],["yoga_grid","Training mat","Yoga / fitness"],["karate_lines","Karate position","Group training"]];
function MiniEquipment({type}:{type:Template}){return <span className={`fs-equipment-preview fs-mini-${type}`}><i/><b/></span>;}
const fmt=(n:number|null|undefined)=>n==null?"—":n.toLocaleString("en-US");
export default function FloorStudioWorkspace(p:Props){
 const [draft,setDraft]=useState(p.initialDraft),[baseline,setBaseline]=useState<StudioDraft|null>(p.initialDraft.id>0?p.initialDraft:null);
 const [past,setPast]=useState<StudioDraft[]>([]),[future,setFuture]=useState<StudioDraft[]>([]),[view,setView]=useState<View>("3d"),[tool,setTool]=useState<Tool>("select"),[tab,setTab]=useState<"dimensions"|"equipment">(p.initialDraft.id>0?"equipment":"dimensions");
 const [selected,setSelected]=useState<number|null>(null),[clearance,setClearance]=useState(true),[snap,setSnap]=useState(true),[resetKey,setResetKey]=useState(0),[zoomCommand,setZoomCommand]=useState<{count:number;direction:number}|undefined>();
 const [measure,setMeasure]=useState<number|null>(null),[saving,setSaving]=useState(false),[message,setMessage]=useState<{text:string;kind:"error"|"info"|"success"}|null>(null);
 const [countInput,setCountInput]=useState(String(p.initialDraft.spots.length)),[webglAvailable,setWebglAvailable]=useState(true);
 const current=useRef(draft);current.current=draft;const dragBase=useRef<StudioDraft|null>(null);
 const review=useMemo(()=>reviewLayout(draft,draft.spots),[draft]),capacity=review.capacity?.maxCapacity??0,{width:W,length:L}=roomDimensions(draft);
 const dirty=!baseline||draftKey(draft)!==draftKey(baseline);
 const station=draft.spots.find(s=>s.id===selected);
 const notify=(text:string,kind:"error"|"info"|"success"="info")=>setMessage({text,kind});
 const assign=(next:StudioDraft)=>{current.current=next;setDraft(next);setCountInput(String(next.spots.length));if(selected!==null&&!next.spots.some(s=>s.id===selected))setSelected(null);};
 const edit=(next:StudioDraft)=>{if(draftKey(next)===draftKey(current.current))return;const before=current.current;setPast(v=>[...v.slice(-49),before]);setFuture([]);assign(next);setMessage(null);};
 const field=<K extends keyof StudioDraft>(key:K,value:StudioDraft[K])=>edit({...current.current,[key]:value});
 const undo=()=>{if(!past.length)return;const prev=past[past.length-1];const before=current.current;setFuture(v=>[before,...v]);setPast(v=>v.slice(0,-1));assign(prev);setMessage(null);};
 const redo=()=>{if(!future.length)return;const before=current.current;setPast(v=>[...v,before]);assign(future[0]);setFuture(v=>v.slice(1));setMessage(null);};
 const navigate=(id:number|null)=>{if(dirty&&baseline&& !window.confirm("Discard unsaved room changes?"))return;if(dirty&&!baseline&&past.length&&!window.confirm("Discard this unsaved room draft?"))return;if(id===null)p.onNewRoom();else p.onLoadRoom(id);};
 const openPreview=()=>{if(dirty&&!window.confirm("Open the saved room preview and discard unsaved changes?"))return;p.onPreview?.();};
 const save=async()=>{if(saving)return;const error=validateDraft(draft,baseline);if(error){notify(error,"error");return;}setSaving(true);setMessage(null);try{const saved=await p.onSave(draft,baseline);assign(saved);setBaseline(saved);setPast([]);setFuture([]);notify("Room saved successfully.","success");}catch(error:any){notify(error?.message||"Unable to save room.","error");}finally{setSaving(false);}};
 const changeTemplate=(template:Template)=>{if(template===draft.templateType)return;if(draft.id>0&&draft.spots.length){notify("Remove existing stations before changing the equipment template.","error");return;}const candidate={...draft,templateType:template,spots:draft.spots.map(s=>({...s,spotType:spotType(template)}))};const max=reviewLayout(candidate,candidate.spots).capacity?.maxCapacity??0;const limited={...candidate,spots:candidate.spots.slice(0,max)};const result=limited.spots.length?arrangeDraft(limited,"grid"):{draft:limited};if(result.message){edit({...limited,spots:[]});notify("Equipment changed. Add stations to the new template.","info");}else{edit(result.draft);if(limited.spots.length!==draft.spots.length)notify("New equipment requires more clearance, so the draft count was adjusted.","info");}};
 const add=(point?:{x:number;y:number})=>{const result=addDraftSpot(current.current,point);if(result.message){notify(result.message,"error");return;}edit(result.draft);setSelected(result.draft.spots[result.draft.spots.length-1].id);};
 const applyCount=()=>{const n=Number(countInput);if(draft.id>0&&n<draft.spots.length&&!window.confirm(`Remove ${draft.spots.length-n} stations from the draft? Assigned stations cannot be removed on save.`)){setCountInput(String(draft.spots.length));return;}const result=changeCount(draft,n);if(result.message){notify(result.message,"error");setCountInput(String(draft.spots.length));return;}edit(result.draft);};
 const removeStation=()=>{if(!station)return;if(station.id>0&&!window.confirm(`Remove station ${station.spotNumber} from this draft? Assigned stations cannot be removed on save.`))return;edit({...draft,spots:draft.spots.filter(s=>s.id!==station.id)});};
 const arrange=(preset:Preset)=>{const result=arrangeDraft(draft,preset);if(result.message)notify(result.message,"error");else edit(result.draft);};
 const dragStart=()=>{dragBase.current=current.current;};
 const move=(id:number,x:number,y:number)=>{assign(moveSpot(current.current,id,x,y,snap));};
 const dragEnd=(cancel=false)=>{const before=dragBase.current;dragBase.current=null;if(!before)return;if(cancel){assign(before);return;}if(draftKey(before)!==draftKey(current.current)){setPast(v=>[...v.slice(-49),before]);setFuture([]);}};
 const changeView=(v:View)=>{if(v==="3d"&&!webglAvailable){notify("WebGL is not available on this device. Use 2D plan view.","error");return;}setView(v);setResetKey(k=>k+1);};
 const goTool=(t:Tool)=>{setTool(t);if(t==="equipment")setTab("equipment");if(t!=="measure")setMeasure(null);};
 const zoom=(direction:number)=>setZoomCommand(v=>({count:(v?.count||0)+1,direction}));
 const setSelectedFeet=(axis:"x"|"y",value:string)=>{if(!station)return;const n=Number(value);if(!Number.isFinite(n))return;const x=axis==="x"?n/W*100:station.positionX??50,y=axis==="y"?n/L*100:station.positionY??50;edit(moveSpot(draft,station.id,x,y,snap));};
 const sceneProps={draft,tool,selectedId:selected,clearance,resetKey,zoomCommand,onSelect:setSelected,onMoveStart:dragStart,onMove:move,onMoveEnd:dragEnd,onPlace:(x:number,y:number)=>add({x,y}),onMeasure:setMeasure};
 return <section className="fs-studio" data-studio-theme={p.theme}>
  <header className="fs-topbar">
   <div className="fs-studio-brand"><Layers size={24}/><div><h1>Floor Studio</h1><span>{draft.id>0?"Room editor":"New room draft"}</span></div></div>
   <div className="fs-title"><span className="fs-title-dot" data-dirty={dirty}/><strong>{draft.roomName||"Untitled room"}</strong><small>{dirty?"Unsaved changes":"Saved"}</small></div>
   <div className="fs-top-actions"><div className="fs-view-toggle" role="group" aria-label="View mode"><button type="button" aria-pressed={view==="2d"} onClick={()=>changeView("2d")}>2D</button><button type="button" aria-pressed={view==="3d"} onClick={()=>changeView("3d")}>3D</button></div><div className="fs-history"><button type="button" title="Undo" aria-label="Undo" onClick={undo} disabled={!past.length}><Undo2 size={19}/></button><button type="button" title="Redo" aria-label="Redo" onClick={redo} disabled={!future.length}><Redo2 size={19}/></button></div><button type="button" className="fs-primary" onClick={save} disabled={saving||!dirty}><Save size={18}/><span>{saving?"Saving…":"Save"}</span></button></div>
  </header>
  <div className="fs-editor-grid">
   <aside className="fs-left">
    <div className="fs-section-heading"><span><Layers size={19}/> Training spaces</span><button type="button" title="New room" aria-label="New room" className="fs-icon" onClick={()=>navigate(null)}><Plus size={19}/></button></div>
    <div className="fs-room-list">
     {!draft.id&&<div className="fs-room-item is-active"><Box size={20}/><span><b>{draft.roomName||"New room"}</b><small>Unsaved room</small></span><span className="fs-room-dot"/></div>}
     {p.plans.map(room=><button type="button" className={`fs-room-item ${room.id===draft.id?"is-active":""}`} key={room.id} onClick={()=>{if(room.id!==draft.id)navigate(room.id);}}><Box size={20}/><span><b>{room.roomName}</b><small>{room.widthFeet&&room.lengthFeet?`${room.widthFeet} × ${room.lengthFeet} ft`:"Dimensions not set"}</small></span><ChevronRight size={15}/></button>)}
     {p.plans.length===0&&<span className="fs-sidebar-note">Create and save your first training space.</span>}
    </div>
    <div className="fs-section-heading fs-tool-heading"><span>Tools</span></div>
    <div className="fs-tools" role="group" aria-label="Floor planning tools">{TOOLS.map(t=><button type="button" key={t.id} aria-pressed={tool===t.id} onClick={()=>goTool(t.id)}><t.icon size={22}/><span>{t.label}</span></button>)}</div>
    <div className="fs-left-bottom">{p.onPreview&&<button className="fs-plain" type="button" onClick={openPreview}><ArrowUpRight size={17}/> Kiosk & live views</button>}<button className="fs-plain" type="button" aria-pressed={snap} onClick={()=>setSnap(v=>!v)}><Grid3x3 size={17}/> Grid snap <span className={`fs-switch ${snap?"on":""}`}/></button><button type="button" className="fs-plain" aria-pressed={clearance} onClick={()=>setClearance(v=>!v)}>{clearance?<Eye size={17}/>:<EyeOff size={17}/>} Clearances <span className={`fs-switch ${clearance?"on":""}`}/></button><small>Planning model · not a structural or safety certification</small></div>
   </aside>
   <div className="fs-center">
    <div className="fs-canvas-top"><span><span className="fs-live-dot"/>{view==="3d"?"3D workspace":"Overhead plan"}</span><span className="fs-canvas-size">{W} × {L} ft · {fmt(W*L)} sq ft · {draft.spots.length}/{capacity} stations</span></div>
    {view==="3d"?<FloorStudioScene {...sceneProps} theme={p.theme} view={view} onReady={ready=>{if(!ready){setWebglAvailable(false);setView("2d");notify("3D is unavailable on this device. The measured plan remains editable.","info");}}}/>:<FloorStudioPlan {...sceneProps}/>}
    <div className="fs-canvas-footer"><div className="fs-canvas-guide">{measure!==null?<><Ruler size={15}/>{measure.toFixed(2)} ft</>:tool==="measure"?"Select two points to measure":tool==="equipment"?"Click an open area to place a station":tool==="orbit"?"Drag to rotate / pan · scroll to zoom":"Select or drag a station · scroll to zoom"}</div><div className="fs-camera-controls"><button type="button" aria-label="Zoom out" title="Zoom out" onClick={()=>zoom(-1)}><ZoomOut size={18}/></button><button type="button" aria-label="Fit room" title="Fit room" onClick={()=>setResetKey(k=>k+1)}><Maximize size={17}/></button><button type="button" aria-label="Zoom in" title="Zoom in" onClick={()=>zoom(1)}><ZoomIn size={18}/></button></div></div>
    {message&&<div data-kind={message.kind} className="fs-message" role={message.kind==="error"?"alert":"status"}>{message.kind==="error"?<AlertTriangle size={17}/>:message.kind==="success"?<Check size={17}/>:<ScrollText size={17}/>}<span>{message.text}</span><button type="button" onClick={()=>setMessage(null)} aria-label="Dismiss message">×</button></div>}
   </div>
   <aside className="fs-right">
    <div className="fs-inspector-header"><h2>Room setup</h2><p>{draft.id>0?"Edit your training space":"Build your training space"}</p></div>
    <div className="fs-inspector-tabs" role="group" aria-label="Room setup tabs"><button type="button" aria-pressed={tab==="dimensions"} onClick={()=>setTab("dimensions")}>Dimensions</button><button type="button" aria-pressed={tab==="equipment"} onClick={()=>setTab("equipment")}>Equipment</button></div>
    <div className="fs-inspector-scroll">
     {tab==="dimensions"&&<div className="fs-inspector-section">
      <label className="fs-field-label">Room name<input value={draft.roomName} placeholder="Main Dojo" onChange={e=>field("roomName",e.target.value)}/></label>
      <label className="fs-field-label">Location<select value={draft.locationId??""} onChange={e=>field("locationId",e.target.value?Number(e.target.value):null)}><option value="">{p.locations.length?"Create a new location":"New location"}</option>{p.locations.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}</select></label>
      {!draft.locationId&&<label className="fs-field-label">Location name<input placeholder="e.g. Houston Studio" value={draft.newLocationName} onChange={e=>field("newLocationName",e.target.value)}/></label>}
      <div className="fs-divider"/>
      <h3>Room dimensions</h3>
      <label className="fs-measure-field"><span>Width</span><span><input aria-label="Room width" type="number" step="1" min="1" max="1000" value={draft.widthFeet??""} onChange={e=>field("widthFeet",e.target.value?Math.min(1000,Math.max(1,Number(e.target.value))):null)}/> ft</span></label>
      <label className="fs-measure-field"><span>Length</span><span><input aria-label="Room length" type="number" step="1" min="1" max="1000" value={draft.lengthFeet??""} onChange={e=>field("lengthFeet",e.target.value?Math.min(1000,Math.max(1,Number(e.target.value))):null)}/> ft</span></label>
      <label className="fs-measure-field"><span>Clearance</span><span><input aria-label="Clearance setting" type="number" min="0" max="30" step="1" value={draft.safetySpacingFeet} onChange={e=>field("safetySpacingFeet",Math.max(0,Math.min(30,Number(e.target.value))))}/> ft</span></label>
      <div className="fs-dimension-summary"><span>Floor area</span><strong>{fmt(W*L)} sq ft</strong></div>
      <p className="fs-subtext">Room finishes are illustrative. Measurements use the entered room dimensions.</p>
      <label className="fs-field-label">Notes<textarea rows={2} placeholder="Optional room notes" value={draft.notes} onChange={e=>field("notes",e.target.value)}/></label>
      <div className="fs-divider"/><h3>Equipment</h3><div className="fs-equipment-grid">{EQUIPMENT.slice(0,2).map(([type,name,desc])=><button key={type} type="button" className="fs-equipment-card" aria-pressed={draft.templateType===type} onClick={()=>{changeTemplate(type);setTab("equipment");}}><MiniEquipment type={type}/><b>{name}</b><small>{desc}</small>{draft.templateType===type&&<span className="fs-equip-check"><Check size={12}/></span>}</button>)}</div><button type="button" className="fs-secondary fs-next" onClick={()=>setTab("equipment")}>Set up equipment <ChevronRight size={17}/></button>
     </div>}
     {tab==="equipment"&&<div className="fs-inspector-section">
      <h3>Equipment</h3><div className="fs-equipment-grid">{EQUIPMENT.map(([type,name,desc])=><button key={type} type="button" className="fs-equipment-card" aria-pressed={draft.templateType===type} onClick={()=>changeTemplate(type)}><MiniEquipment type={type}/><b>{name}</b><small>{desc}</small>{draft.templateType===type&&<span className="fs-equip-check"><Check size={12}/></span>}</button>)}</div>
      {draft.templateType==="yoga_grid"&&<label className="fs-field-label">Mat orientation<select value={draft.matRotation} onChange={e=>field("matRotation",e.target.value as StudioDraft["matRotation"])}><option value="horizontal">Horizontal</option><option value="vertical">Vertical</option></select></label>}
      <label className="fs-measure-field"><span>Station count</span><span><input aria-label="Station count" type="number" step="1" min="0" max="500" value={countInput} onChange={e=>setCountInput(e.target.value)}/><button type="button" className="fs-small-button" onClick={applyCount}>Set</button></span></label>
      <button type="button" className="fs-secondary fs-add-station" onClick={()=>add()} disabled={draft.spots.length>=capacity}><Plus size={16}/> Add station</button>
      <div className="fs-divider"/><h3>Layout presets</h3><div className="fs-preset-grid">{PRESETS.map(([id,label])=><button key={id} type="button" className="fs-secondary" onClick={()=>arrange(id)} disabled={!draft.spots.length}>{label}</button>)}</div>
      {station&&<div className="fs-selection-box"><div className="fs-selection-title"><b>Station {station.spotNumber}</b><button type="button" className="fs-icon fs-danger" onClick={removeStation} aria-label="Remove selected station"><Trash2 size={16}/></button></div><label className="fs-measure-field"><span>X position</span><span><input aria-label="Station X position" type="number" min="0" max={W} step=".1" key={station.id+":"+station.positionX} defaultValue={station.positionX==null?"":(station.positionX*W/100).toFixed(1)} onBlur={e=>setSelectedFeet("x",e.target.value)}/> ft</span></label><label className="fs-measure-field"><span>Y position</span><span><input aria-label="Station Y position" type="number" min="0" max={L} step=".1" key={station.id+":"+station.positionY} defaultValue={station.positionY==null?"":(station.positionY*L/100).toFixed(1)} onBlur={e=>setSelectedFeet("y",e.target.value)}/> ft</span></label>{review.invalid.has(station.id)&&<p className="fs-danger-text">{review.invalid.get(station.id)}</p>}</div>}
      {draft.spots.some(s=>!positioned(s))&&<div className="fs-unplaced"><b>Unpositioned stations</b>{draft.spots.filter(s=>!positioned(s)).map(s=><button key={s.id} type="button" className="fs-secondary" onClick={()=>setSelected(s.id)}>Station {s.spotNumber}</button>)}</div>}
     </div>}
     <section className="fs-capacity"><div><h3>Capacity</h3><b>{draft.spots.length} of {capacity} stations</b></div><div className="fs-capacity-track"><i data-over={draft.spots.length>capacity||review.invalid.size>0} style={{width:`${capacity?Math.min(100,draft.spots.length/capacity*100):0}%`}}/></div><small>{review.invalid.size? <><AlertTriangle size={14}/>{review.invalid.size} stations need clearance review</>:<><Check size={14}/> Planning estimate</>}</small>{draft.spots.length>capacity&&<p className="fs-danger-text">Existing stations exceed the modeled capacity. Review placement before use.</p>}</section>
    </div>
    <div className="fs-inspector-bottom"><button type="button" className="fs-primary fs-save-room" onClick={save} disabled={saving||!dirty}><Save size={18}/> {saving?"Saving…":"Save room"}</button>{draft.id>0&&<button type="button" className="fs-danger-link" onClick={async()=>{if(window.confirm(`Delete "${draft.roomName}" and its stations? This cannot be undone.`))try{await p.onDeleteRoom(draft.id);}catch(error:any){notify(error.message||"Could not delete room","error");}}}><Trash2 size={14}/> Delete room</button>}</div>
   </aside>
  </div>
 </section>;
}
