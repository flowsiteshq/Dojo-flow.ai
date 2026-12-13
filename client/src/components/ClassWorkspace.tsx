import { useMemo,useState } from "react";
import { ArrowDownUp, ArrowRight, CalendarDays, ChevronDown, CircleAlert, Clock3, GraduationCap, LayoutGrid, List, MapPin, Pencil, Plus, Printer, Search, Trash2, Users, UserRound, Eye, X, RotateCcw } from "lucide-react";
import { WEEKDAYS, FULL_DAYS, PERIODS, buildWeeklyPlan, classDays, classProgram,classTimeLabel,readClassTimes,scheduleStats,programTone,type ScheduleClass,type Weekday,type Period } from "./classScheduleModel";
import "./ClassWorkspace.css";
type Props={theme:"light"|"dark"|"cinematic";classes:ScheduleClass[];loading:boolean;error:boolean;instructorCount:number|null;programCount:number|null;onRetry:()=>void;onAdd:(day?:Weekday,period?:Period)=>void;onEdit:(c:ScheduleClass)=>void;onEnroll:(c:ScheduleClass)=>void;onFloor:(c:ScheduleClass)=>void;onDelete:(id:number)=>void;onPrograms:()=>void;selectedIds:number[];selectionMode:boolean;onToggleSelectionMode:()=>void;onToggleClass:(id:number)=>void;onSelectAll:(ids:number[])=>void;onDeleteSelected:(ids:number[])=>void;deleting:boolean;printPanel:React.ReactNode};
const number=(v:number|null|undefined)=>v==null?"—":v.toLocaleString("en-US");
const iconFor=[CalendarDays,Users,GraduationCap,UserRound];
const getToday=()=>WEEKDAYS[(new Date().getDay()+6)%7];
function ClassCard({item,onEdit}:{item:ScheduleClass;onEdit:(c:ScheduleClass)=>void}){
 const program=classProgram(item);
 return <button type="button" className="df-class-event" data-tone={programTone(program)} onClick={()=>onEdit(item)} title={`Edit ${item.name}`}><span className="df-class-event-time">{classTimeLabel(item)}</span><strong>{item.name}</strong><small>{item.instructor||"Instructor unassigned"}</small><span className="df-class-event-bottom"><span>{item.room||"Room unassigned"}</span><span><Users size={12}/>{item.enrolled||0}/{item.is_unlimited_capacity?"∞":item.capacity??"—"}</span></span></button>
}
export default function ClassWorkspace(p:Props){
 const {classes,theme,loading,error}=p;
 const [view,setView]=useState<"week"|"list"|"print"|"day">(()=>typeof window!=="undefined"&&window.innerWidth<760?"day":"week");
 const [search,setSearch]=useState("");
 const [program,setProgram]=useState("all");
 const [sort,setSort]=useState<"name"|"time"|"recent">("time");
 const [descending,setDescending]=useState(false);
 const stats=useMemo(()=>scheduleStats(classes),[classes]);
 const programs=useMemo(()=>[...new Set(classes.map(classProgram))].sort(),[classes]);
 const filtered=useMemo(()=>classes.filter(c=>(program==="all"||classProgram(c)===program)&&[c.name,classProgram(c),c.instructor,c.room,classTimeLabel(c),classDays(c).join(" ")].some(v=>String(v||"").toLowerCase().includes(search.trim().toLowerCase()))),[classes,program,search]);
 const plan=useMemo(()=>buildWeeklyPlan(filtered),[filtered]);
 const sorted=useMemo(()=>[...filtered].sort((a,b)=>{const delta=sort==="name"?a.name.localeCompare(b.name):sort==="recent"?(new Date(b.createdAt||0).getTime()-new Date(a.createdAt||0).getTime()):readClassTimes(a).start.localeCompare(readClassTimes(b).start)||a.name.localeCompare(b.name);return descending?-delta:delta;}),[filtered,sort,descending]);
 const today=getToday();
 const [day,setDay]=useState<Weekday>(today);
 const dayClasses=PERIODS.flatMap(period=>plan.slots[day+":"+period.id]);
 const visibleIds=filtered.map(c=>c.id);
 const selected=visibleIds.filter(id=>p.selectedIds.includes(id));
 const metrics=[{label:"Active classes",value:stats.total,sub:"Class schedules"},{label:"Class enrollments",value:stats.enrollments,sub:"Across active classes"},{label:"Average class size",value:stats.average,sub:"Enrollments per class"},{label:"Available instructors",value:p.instructorCount,sub:"Active teaching staff"}];
 return <section className="df-class-workspace" data-class-theme={theme} aria-label="Class schedule">
  <div className="df-class-shell">
   <header className="df-class-hero">
    <div className="df-class-hero-copy"><h1>Class schedule</h1><p>Manage weekly times, instructors and student rosters.</p><button className="df-class-primary" onClick={()=>p.onAdd()}><Plus size={20}/> Add class</button></div>
    <div className="df-class-hero-date"><CalendarDays size={17}/><span>{new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}</span></div>
   </header>
   <div className="df-class-metrics">{metrics.map((m,i)=>{const Icon=iconFor[i];return <div className="df-class-metric" key={m.label}><div><span>{m.label}</span><strong>{error||loading?"—":number(m.value)}</strong><small>{m.sub}</small></div><div className="df-class-metric-icon" data-tone={i}><Icon size={23}/></div></div>})}</div>
   {error?<section className="df-class-feedback" role="alert"><CircleAlert size={28}/><h2>Unable to load your schedule</h2><p>Your classes have not been deleted. Try refreshing the data.</p><button className="df-class-secondary" onClick={p.onRetry}><RotateCcw size={16}/> Retry</button></section>:loading?<section className="df-class-feedback" role="status"><div className="df-class-spinner"/><p>Loading your schedule…</p></section>:<>
    {p.programCount===0&&classes.length===0&&<div className="df-class-setup"><GraduationCap size={20}/><div><b>Start with a program</b><span>Group class times into a program, or add standalone classes.</span></div><button className="df-class-secondary" onClick={p.onPrograms}>Create program <ArrowRight size={15}/></button></div>}
    <section className="df-class-planner">
     <div className="df-class-toolbar">
      <div><h2>{view==="day"?"Daily agenda":view==="week"?"Weekly timetable":view==="list"?"Class directory":"Print & export"}</h2><p>{view==="day"?dayClasses.length+" weekly classes · "+FULL_DAYS[WEEKDAYS.indexOf(day)]:view==="week"?"Recurring class times · select a slot to add a class":view==="list"?`${filtered.length} of ${classes.length} classes`:"Export the school's recurring timetable"}</p></div>
      <div className="df-class-tabs" role="group" aria-label="Schedule views"><button type="button" aria-pressed={view==="day"} onClick={()=>setView("day")}><Clock3 size={16}/> Day</button><button type="button" aria-pressed={view==="week"} onClick={()=>setView("week")}><CalendarDays size={16}/> Week</button><button type="button" aria-pressed={view==="list"} onClick={()=>setView("list")}><List size={16}/> Classes</button><button type="button" aria-pressed={view==="print"} disabled={!classes.length} onClick={()=>setView("print")}><Printer size={16}/> Print</button></div>
     </div>
     {view!=="print"&&<div className="df-class-filters"><label className="df-class-search"><Search size={17}/><input placeholder="Search classes, instructors, rooms…" aria-label="Search classes" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button type="button" aria-label="Clear search" onClick={()=>setSearch("")}><X size={14}/></button>}</label><label className="df-class-select"><span className="sr-only">Filter by program</span><select aria-label="Filter by program" value={program} onChange={e=>setProgram(e.target.value)}><option value="all">All programs</option>{programs.map(p=><option key={p} value={p}>{p}</option>)}</select><ChevronDown size={15}/></label>
      {view==="list"&&<><label className="df-class-select"><span className="sr-only">Sort classes</span><select aria-label="Sort classes" value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="time">Time</option><option value="name">Class name</option><option value="recent">Recently created</option></select><ChevronDown size={15}/></label><button className="df-class-secondary df-class-sort" onClick={()=>setDescending(v=>!v)} aria-label={descending?"Sort ascending":"Sort descending"} title={descending?"Sort descending":"Sort ascending"}><ArrowDownUp size={16}/></button>{classes.length>0&&<button className="df-class-secondary" onClick={p.onToggleSelectionMode}>{p.selectionMode?"Cancel selection":"Select multiple"}</button>}</>}
      {classes.length>0&&<span className="df-class-count">{filtered.length} {filtered.length===1?"class":"classes"}</span>}
     </div>}
     {view==="day"&&<div className="df-agenda">
       <div className="df-class-tabs" aria-label="Day of week">{WEEKDAYS.map(d=><button key={d} type="button" aria-pressed={day===d} onClick={()=>setDay(d)}>{d}</button>)}</div>
       {dayClasses.map(c=><article key={c.id}>
        <div><strong>{classTimeLabel(c)}</strong><h3>{c.name}</h3><span>{[c.instructor,c.room].filter(Boolean).join(" · ")}</span></div>
        <div><button className="df-class-secondary" onClick={()=>p.onEdit(c)}><Pencil size={15}/> Edit</button>
        <button className="df-class-primary" onClick={()=>p.onEnroll(c)}><Users size={15}/>Roster · {c.enrolled??0}/{c.capacity}</button></div>
       </article>)}
       {!dayClasses.length&&<p>{filtered.length!==classes.length?"No weekly classes match your filters.":"No weekly classes on "+FULL_DAYS[WEEKDAYS.indexOf(day)]+"."}</p>}
       <button className="df-class-secondary" onClick={()=>p.onAdd(day)}><Plus size={16}/>Add class on {FULL_DAYS[WEEKDAYS.indexOf(day)]}</button>
     </div>}
     {view==="week"&&<>
       {classes.length===0&&<div className="df-class-empty-note"><CalendarDays size={19}/><span><b>Your week is ready to plan.</b> Choose any open slot or add a class to get started.</span></div>}
       {!!classes.length&&!filtered.length&&<div className="df-class-empty-note"><Search size={18}/> No matching classes. Clear the filters to see your schedule.</div>}
       <div className="df-class-week-scroll"><div className="df-class-week" role="table" aria-label="Recurring weekly schedule">
        <div className="df-class-week-head" role="row"><div className="df-class-period-heading" role="columnheader">Time of day</div>{WEEKDAYS.map((d,i)=><div role="columnheader" key={d} className={`df-class-day ${d===today?"is-today":""}`}><span>{FULL_DAYS[i]}</span>{d===today&&<small>Today</small>}</div>)}</div>
        {PERIODS.map(period=><div className="df-class-week-row" role="row" key={period.id}><div className="df-class-period" role="rowheader"><Clock3 size={17}/><b>{period.label}</b><small>{period.range}</small></div>{WEEKDAYS.map(d=><div role="cell" key={d} className={`df-class-cell ${d===today?"is-today":""}`}>{plan.slots[d+":"+period.id].map(c=><ClassCard key={c.id} item={c} onEdit={p.onEdit}/>)}<button className="df-class-add-slot" type="button" aria-label={`Add class on ${d} ${period.label.toLowerCase()}`} onClick={()=>p.onAdd(d,period.id)}><Plus size={17}/>{plan.slots[d+":"+period.id].length===0&&<span>Add class</span>}</button></div>)}</div>)}
       </div></div>
       {plan.unplaced.length>0&&<div className="df-class-unplaced"><h3>Other or incomplete schedules</h3><p>Non-weekly classes and classes missing a day or time are listed here.</p><div>{plan.unplaced.map(c=><ClassCard key={c.id} item={c} onEdit={p.onEdit}/>)}</div></div>}
       {programs.length>0&&<div className="df-class-legend">{programs.map(n=><span key={n} data-tone={programTone(n)}><i/>{n}</span>)}</div>}
     </>}
     {view==="list"&&<>
      {p.selectionMode&&<div className="df-class-selection"><span>{selected.length} selected</span><button className="df-class-secondary" disabled={!visibleIds.length} onClick={()=>p.onSelectAll(selected.length===visibleIds.length?[]:visibleIds)}>{selected.length===visibleIds.length?"Deselect all":`Select all ${visibleIds.length} matches`}</button><button className="df-class-danger" disabled={!selected.length||p.deleting} onClick={()=>p.onDeleteSelected(selected)}><Trash2 size={15}/> Delete selected</button></div>}
      {!sorted.length?<div className="df-class-feedback df-class-directory-empty"><CalendarDays size={32}/><h2>{classes.length?"No matching classes":"No classes yet"}</h2><p>{classes.length?"Try another search or program.":"Create your first class to start building a timetable."}</p>{!classes.length&&<button className="df-class-primary" onClick={()=>p.onAdd()}><Plus size={17}/> Add class</button>}</div>:<div className="df-class-list">{sorted.map(c=><article className="df-class-list-card" key={c.id} data-tone={programTone(classProgram(c))}><div className="df-class-list-top">{p.selectionMode&&<label className="df-class-check"><input type="checkbox" checked={p.selectedIds.includes(c.id)} onChange={()=>p.onToggleClass(c.id)}/><span className="sr-only">Select {c.name}</span></label>}<div><span className="df-class-program">{classProgram(c)}</span><h3>{c.name}</h3></div><div className="df-class-list-actions"><button onClick={()=>p.onEdit(c)} aria-label={`Edit ${c.name}`} title="Edit class"><Pencil size={16}/></button><button onClick={()=>p.onDelete(c.id)} aria-label={`Delete ${c.name}`} title="Delete class"><Trash2 size={16}/></button></div></div><div className="df-class-details"><span><CalendarDays size={16}/>{classDays(c).join(", ")||"Days not set"}</span><span><Clock3 size={16}/>{classTimeLabel(c)}</span><span><UserRound size={16}/>{c.instructor||"Instructor unassigned"}</span><span><MapPin size={16}/>{c.room||"Room unassigned"}</span></div><div className="df-class-enrollment"><span>Enrollments</span><b>{c.enrolled||0} / {c.is_unlimited_capacity?"∞":c.capacity??"—"}</b></div><div className="df-class-capacity"><i style={{width:`${c.is_unlimited_capacity||!c.capacity?0:Math.min(100,Math.max(0,(Number(c.enrolled)||0)/c.capacity*100))}%`}}/></div><div className="df-class-card-buttons"><button className="df-class-secondary" onClick={()=>p.onEnroll(c)}><Users size={15}/> Manage enrollments</button>{(classProgram(c).toLowerCase().includes("kickboxing")||c.floorPlanId)&&<><button className="df-class-secondary df-class-icon-btn" aria-label="Configure floor plan" title="Configure floor plan" onClick={()=>p.onFloor(c)}><LayoutGrid size={17}/></button></>}</div></article>)}</div>}
     </>}
     {view==="print"&&<div className="df-class-print-panel">{p.printPanel}</div>}
    </section>
   </>}
  </div>
 </section>
}
