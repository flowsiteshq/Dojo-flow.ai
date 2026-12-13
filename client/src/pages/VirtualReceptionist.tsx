import {Link} from 'react-router-dom'
import {ArrowUpRight,CalendarDays,ClipboardCheck,Inbox,Monitor,UserPlus,Users} from 'lucide-react'
import {trpc} from '@/lib/trpc'
export default function VirtualReceptionist(){
 const today=trpc.workspace.today.useQuery(undefined,{refetchInterval:60000})
 return <div className="df-page"><div className="df-wrap">
  <div className="df-intro"><div><h1>Front desk</h1><p>{today.data?.school}</p></div><Link className="df-btn df-red" to="/leads?action=add"><UserPlus size={16}/> New inquiry</Link></div>
  <div className="df-daily-grid">
   <section className="df-paper"><div className="df-heading"><h2>Arrivals</h2></div>
    {([['Open class roster','/classes',CalendarDays],['Find a student','/students',Users],['Check-in devices','/kiosk-manager',Monitor],['Share an inquiry form','/settings/webhooks',ClipboardCheck],['Member messages','/conversations',Inbox]] as const).map(([name,path,Icon])=>
     <Link className="df-line" key={path} to={path}><Icon size={18}/><div>{name}</div><ArrowUpRight size={14}/></Link>)}
   </section>
   <section className="df-paper"><div className="df-heading"><h2>Contact queue</h2><Link to="/leads?filter=due">All due</Link></div>
     {today.data?.followups.map(r=><Link className="df-line" key={r.id} to={'/leads?leadId='+r.id}><div><strong>{r.first} {r.last}</strong><small>{r.status}</small></div><span>{r.due?.slice(0,10)||'First contact'}</span><ArrowUpRight size={14}/></Link>)}
     {!today.data?.followups.length&&<div className="df-empty">{today.isLoading?'Checking follow-ups…':today.isError?<button onClick={()=>today.refetch()}>Couldn’t load contacts. Retry</button>:'No follow-ups due.'}</div>}
   </section>
   <section className="df-paper"><div className="df-heading"><h2>Today’s classes</h2></div>
    {today.data?.lessons.map(c=><Link className="df-line" key={c.id} to={'/classes?classId='+c.id}><div><strong>{c.name}</strong><small>{c.time} · {c.enrolled} / {c.capacity}</small></div><ArrowUpRight size={14}/></Link>)}
    {!today.data?.lessons.length&&<div className="df-empty">{today.isLoading?'Loading…':today.isError?'Schedule unavailable':'No classes today.'}<Link to="/classes">View schedule</Link></div>}
   </section>
  </div>
 </div></div>
}
