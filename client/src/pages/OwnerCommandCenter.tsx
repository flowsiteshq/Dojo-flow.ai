import { Link } from 'react-router-dom'
import { CalendarDays,Users,ArrowUpRight,ChevronRight,GraduationCap,UserPlus,Contact,ClipboardCheck,Wallet,Inbox,ArrowRight,Layers,BookOpen,RotateCw,Sparkles } from 'lucide-react'
import {trpc} from '@/lib/trpc'
import {useAuth} from '@/_core/hooks/useAuth'

const shortcuts=[
  {name:'Add student',icon:UserPlus,to:'/students?action=add'},
  {name:'Add lead',icon:Contact,to:'/leads?action=add'},
  {name:'Schedule class',icon:CalendarDays,to:'/classes?action=add'},
  {name:'Check attendance',icon:ClipboardCheck,to:'/classes'},
  {name:'Belt reviews',icon:GraduationCap,to:'/promotions'},
  {name:'Floor Studio',icon:Layers,to:'/floor-plans'},
  {name:'Inbox',icon:Inbox,to:'/conversations'},
  {name:'Programs',icon:BookOpen,to:'/programs'}
]
function time(value:string|null,raw:string){
 const m=/^(\d{1,2}):(\d{2})$/.exec(value||'')
 return m?(Number(m[1])%12||12)+':'+m[2]+(Number(m[1])>=12?' PM':' AM'):value||raw
}
export function OwnerCommandCenter(){
 const {user}=useAuth()
 const daily=trpc.workspace.today.useQuery(undefined,{refetchInterval:60000,refetchOnMount:'always'})
 const stats=trpc.dashboard.getKaiOverview.useQuery(undefined,{refetchInterval:60000,refetchOnMount:'always'})
 const data=daily.data,d=stats.data
 const date=data?new Date(data.date+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}):'Today'
 const metrics=[
  {name:'Active students',value:d?.activeMembers,icon:Users,to:'/students'},
  {name:'Classes today',value:data?.lessons.length,icon:CalendarDays,to:'/classes'},
  {name:'14+ days absent',value:d?.atRisk,icon:ClipboardCheck,to:'/students?filter=at-risk'},
  {name:'Overdue invoices',value:d?.pastDue,icon:Wallet,to:'/billing?filter=overdue'}]
 return <div className="df-page"><div className="df-wrap">
  <section className="df-welcome"><div><p>{date}</p><h1>{data?.school||'Your school'}</h1>
    <div className="df-hero-links"><Link className="df-btn df-red" to="/classes">View schedule <ArrowRight size={16}/></Link><Link className="df-btn df-glass" to="/kai"><Sparkles size={16}/> Ask Kai</Link></div>
  </div></section>
  {(daily.isError||stats.isError)&&<div className="df-warning" role="alert">Some school records didn’t refresh. <button onClick={()=>{daily.refetch();stats.refetch()}}><RotateCw size={15}/> Retry</button></div>}
  <section className="df-numbers">{metrics.filter(m=>m.icon!==Wallet||["owner","admin"].includes(user?.organizationRole||"")).map(({name,value,icon:Icon,to})=><Link key={to} to={to}><span><Icon size={17}/>{name}</span><b>{value??'—'}</b><ArrowUpRight size={16}/></Link>)}</section>
  <div className="df-daily-grid">
   <section className="df-paper"><div className="df-heading"><h2>On the mat</h2><Link to="/classes">All classes <ChevronRight size={15}/></Link></div>
    {data?.lessons.map(c=><Link key={c.id} to={'/classes?classId='+c.id} className="df-line">
      <time>{time(c.startTime,c.time)}</time><div><strong>{c.name}</strong><small>{[c.instructor,c.room].filter(Boolean).join(' · ')}</small></div>
      <span>{c.enrolled} / {c.capacity}</span><ChevronRight size={15}/></Link>)}
    {!data?.lessons.length&&<div className="df-empty"><CalendarDays/><strong>{daily.isLoading?'Checking the schedule…':daily.isError?'Schedule unavailable':'No classes today'}</strong>{data&&<Link to="/classes">See the week <ArrowRight size={15}/></Link>}</div>}
   </section>
   <section className="df-paper"><div className="df-heading"><h2>Follow up</h2><Link to="/leads?filter=due">Due leads <ChevronRight size={15}/></Link></div>
    {data?.followups.map(p=><Link key={p.id} to={'/leads?leadId='+p.id} className="df-line">
      <b className="df-monogram">{p.first[0]}{p.last[0]}</b><div><strong>{p.first} {p.last}</strong><small>{p.status}</small></div>
      <span>{!p.due?'First contact':p.due.slice(0,10)===data.date?'Today':p.due.slice(0,10)}</span><ChevronRight size={15}/></Link>)}
    {!data?.followups.length&&<div className="df-empty"><Inbox/><strong>{daily.isLoading?'Checking follow-ups…':daily.isError?'Follow-ups unavailable':'No follow-ups due'}</strong>{data&&<Link to="/settings/webhooks">Share an inquiry form <ArrowRight size={15}/></Link>}</div>}
   </section>
   <section className="df-paper df-shortcuts"><div className="df-heading"><h2>Quick actions</h2></div><div>
    {shortcuts.slice(user?.organizationRole==='read_only'?3:0).map(({name,icon:Icon,to})=><Link key={to} to={to}><Icon size={17}/>{name}<ArrowUpRight size={14}/></Link>)}
   </div></section>
  </div>
 </div></div>
}
