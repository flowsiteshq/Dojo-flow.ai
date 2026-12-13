import { useEffect, useRef, useState } from "react";
import { Users, CalendarDays, Layers3, CreditCard, UserRoundX, ChevronRight, MessageSquare, Mic, MicOff, Coins, Calendar } from "lucide-react";
import "./KaiPremiumCommand.css";

type Overview = {activeMembers:number;totalMembers:number;memberShare:number|null;atRisk:number|null;programs:number|null;paidThisMonth:number|null;pastDue:number|null;opportunities:number|null;funnel:number[]|null;schedule:{weeklyClasses:number;todayClasses:number;capacityPercent:number|null;openCapacity:number}|null};
type State = "idle"|"listening"|"thinking"|"speaking";
const fmt=(n:number|null|undefined,suffix="")=>n==null?"—":n.toLocaleString("en-US")+suffix;

export function KaiEnergyOrb({state="idle",compact=false}:{state?:State;compact?:boolean}){
 return <div className={`kai-energy-orb ${compact?"kai-energy-orb--compact":""}`} data-state={state} aria-label={state==="idle"?"KAI ready":`KAI ${state}`}>
  <div className="kai-energy-halo" />
  <img src="/environments/kai-energy-orb.webp" alt="" draggable={false}/>
  {!compact&&<div className="kai-energy-sparks" aria-hidden="true">{Array.from({length:18},(_,i)=><i key={i} style={{left:`${50+Math.cos(i*2.39996)*(44+(i%4)*2)}%`,top:`${50+Math.sin(i*2.39996)*(44+(i%4)*2)}%`,"--delay":`${-(i%7)*.71}s`,"--size":i%5===0?"3px":"1.5px"} as React.CSSProperties}/>)}</div>}
 </div>;
}
export function KaiPremiumSidebar({data,loading,error,onNavigate,onPrompt,onHistory}:{data?:Overview|null;loading:boolean;error:boolean;onNavigate:(path:string)=>void;onPrompt:(text:string)=>void;onHistory:()=>void}){
 const ops=[{icon:Users,label:"Active members",value:data?.activeMembers,action:()=>onNavigate("/students")},{icon:CalendarDays,label:"Classes this week",value:data?.schedule?.weeklyClasses,action:()=>onNavigate("/classes")},{icon:Layers3,label:"Active programs",value:data?.programs,action:()=>onNavigate("/programs")},{icon:CreditCard,label:"Paid tuition this month",value:data?.paidThisMonth,action:()=>onPrompt("Summarize recorded tuition payments this month and identify outstanding balances.")}];
 const alerts=[{icon:UserRoundX,label:"At-risk members",sub:"No attendance in 14+ days",value:data?.atRisk,action:()=>onPrompt("Identify active members with no recorded attendance in the past 14 days. Suggest a personal follow-up plan."),tone:"red"},{icon:Calendar,label:"Open class capacity",sub:"Today's classes under 60% full",value:data?.schedule?.openCapacity,action:()=>onPrompt("Which of today's classes are under 60% capacity? Suggest how to fill them."),tone:"amber"},{icon:CreditCard,label:"Past due payments",sub:"Recorded overdue tuition",value:data?.pastDue,action:()=>onPrompt("Review overdue tuition records and recommend a respectful collection plan. Do not contact anyone yet."),tone:"red"}];
 return <div className="kai-premium-sidebar">
  <section className="kai-premium-glass kai-premium-ops"><h2>Operations</h2>{ops.map(row=><button className="kai-premium-row" key={row.label} onClick={row.action}><row.icon size={21}/><span>{row.label}</span><b>{fmt(row.value)}</b><ChevronRight size={15}/></button>)}</section>
  <section className="kai-premium-glass kai-premium-alerts"><h2>Priority alerts</h2>{alerts.map(row=><button className="kai-premium-row kai-premium-alert" key={row.label} onClick={row.action}><row.icon className={row.tone} size={22}/><span>{row.label}<small>{row.sub}</small></span><b className={`kai-premium-alert-count ${row.value?row.tone:"quiet"}`}>{fmt(row.value)}</b><ChevronRight size={15}/></button>)}</section>
  <button className="kai-premium-history" onClick={onHistory}><MessageSquare size={16}/> Conversation history <ChevronRight size={14}/></button>
  {(loading||error)&&<p className="kai-premium-data-status" role="status">{error?"Overview unavailable — you can still ask KAI.":"Loading your dojo overview…"}</p>}
 </div>;
}
export function KaiPremiumHome({data,loading,error,state,onPrompt}:{data?:Overview|null;loading:boolean;error:boolean;state:State;onPrompt:(s:string)=>void}){
 const share=data?.memberShare;
 const capacity=data?.schedule?.capacityPercent;
 const funnel=data?.funnel;
 const largest=Math.max(1,...(funnel||[]));
 const cards=[
  {icon:Users,title:"Member health",value:fmt(share,"%"),sub:data?.totalMembers?`${fmt(data.activeMembers)} of ${fmt(data.totalMembers)} members active`:"Active membership share",action:"Review our member health and recommend ways to improve retention.",viz:<div className="kai-premium-member-bars" aria-label="Active membership share"><div className="kai-premium-member-track"><span style={{width:`${share||0}%`}}/></div><small>{share==null?"No members yet":"Active roster"}</small></div>},
  {icon:Coins,title:"Revenue opportunities",value:fmt(data?.opportunities),sub:"Engaged prospects · test leads excluded",action:"Review our engaged leads and identify realistic enrollment opportunities. Exclude all fictional test leads.",viz:<div className="kai-premium-funnel" aria-label="Lead counts by pipeline stage">{(funnel||[0,0,0,0,0,0]).map((value,i)=><i key={i} title={[`New: ${value}`,`Attempting contact: ${value}`,`Contact made: ${value}`,`Intro scheduled: ${value}`,`Offer presented: ${value}`,`Nurture: ${value}`][i]} style={{height:`${Math.max(3,value/largest*100)}%`}}/>)}</div>},
  {icon:CalendarDays,title:"Today's classes",value:fmt(data?.schedule?.todayClasses),sub:"Classes scheduled",action:"Show today's class schedule, capacity, and any important operational priorities.",viz:<div className="kai-premium-capacity" aria-label={capacity==null?"Capacity not available":`${capacity}% of scheduled class capacity`} style={{"--capacity":`${capacity||0}%`} as React.CSSProperties}><span><b>{fmt(capacity,"%")}</b><small>Full</small></span></div>}
 ];
 return <section className="kai-premium-home">
  <div className="kai-premium-hero"><KaiEnergyOrb state={state}/><h1>KAI COMMAND</h1><p>{state==="listening"?"Listening to you…":state==="thinking"?"Analyzing your request…":state==="speaking"?"Responding…":"How can I help you today?"}</p></div>
  <div className="kai-premium-cards">{cards.map(card=><button className="kai-premium-glass kai-premium-kpi" onClick={()=>onPrompt(card.action)} key={card.title}><div className="kai-premium-kpi-title"><card.icon size={23}/><h2>{card.title}</h2><ChevronRight size={17}/></div><div className="kai-premium-kpi-content"><div><strong>{card.value}</strong><small>{card.sub}</small></div>{card.viz}</div></button>)}</div>
  {(loading||error)&&<p className="kai-premium-data-status" role="status">{error?"Live metrics unavailable":"Loading live metrics…"}</p>}
 </section>;
}

export function KaiVoiceInput({onText,onListening,onError}:{onText:(value:string)=>void;onListening:(listening:boolean)=>void;onError:(message:string)=>void}){
 const recognition=useRef<any>(null);
 const [listening,setListening]=useState(false);
 useEffect(()=>()=>{recognition.current?.abort?.();},[]);
 const toggle=()=>{
  if(listening){recognition.current?.stop?.();return;}
  const browser=window as any,Speech=browser.SpeechRecognition||browser.webkitSpeechRecognition;
  if(!Speech){onError("Voice dictation isn't supported in this browser. You can still type a request.");return;}
  const instance=new Speech();recognition.current=instance;
  instance.lang="en-US";instance.continuous=false;instance.interimResults=false;
  instance.onstart=()=>{setListening(true);onListening(true);};
  instance.onresult=(event:any)=>{const result=Array.from(event.results as any[]).map((r:any)=>r[0]?.transcript||"").join(" ").trim();if(result)onText(result);};
  instance.onerror=(event:any)=>{onError(event.error==="not-allowed"?"Microphone permission was denied.":"Voice dictation could not capture audio.");setListening(false);onListening(false);};
  instance.onend=()=>{setListening(false);onListening(false);recognition.current=null;};
  try{instance.start();}catch{onError("Could not start voice dictation.");setListening(false);onListening(false);}
 };
 return <button type="button" className={`kai-premium-mic ${listening?"is-listening":""}`} onClick={toggle} aria-pressed={listening} title={listening?"Stop dictation":"Dictate a request"} aria-label={listening?"Stop dictation":"Dictate a request"}>{listening?<MicOff size={21}/>:<Mic size={21}/>}</button>;
}
