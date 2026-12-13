import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {ChevronRight,GraduationCap,Search,X} from 'lucide-react'
import {trpc} from '@/lib/trpc'
import {toast} from 'sonner'

export default function Promotions(){
 const ranks=trpc.workspace.ranks.useQuery(undefined,{refetchOnMount:'always'})
 const [filter,setFilter]=useState('All'),[term,setTerm]=useState(''),[id,setId]=useState<number|null>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const save=trpc.workspace.setRankPlan.useMutation({onSuccess:()=>{setId(null);toast.success('Review requirements saved');ranks.refetch()}})
 const items=ranks.data?.items??[],current=items.find(i=>i.id===id)
 const status=(r:typeof items[number])=>!r.progress?'Needs setup':r.progress.eligible?'Ready for review':'In training'
 const visible=items.filter(r=>(filter==='All'||status(r)===filter)&&[r.first,r.last,r.program,r.current,r.plan?.nextBelt].join(' ').toLowerCase().includes(term.trim().toLowerCase()))
 useEffect(()=>{if(id!=null){dialog.current?.showModal()}else dialog.current?.close()},[id])
 return <div className="df-page"><div className="df-wrap">
  <div className="df-intro"><div><h1>Belt reviews</h1><p>Review attendance since the last promotion. Only an instructor can decide who advances.</p></div><Link to="/students" className="df-btn">Student roster <ChevronRight size={16}/></Link></div>
  <section className="df-paper">
   <div className="df-toolbar"><div>{['All','Ready for review','In training','Needs setup'].map(k=>
     <button key={k} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{k} <b>{k==='All'?items.length:items.filter(r=>status(r)===k).length}</b></button>)}</div>
     <label><Search size={16}/><input type="search" placeholder="Student, program or rank" aria-label="Search belt reviews" value={term} onChange={e=>setTerm(e.target.value)}/></label>
   </div>
   {visible.map(r=><div className="df-rank" key={r.id}>
    <Link to={'/students/'+r.id}><strong>{r.first} {r.last}</strong><small>{r.program}</small></Link>
    <div>{r.current||'Unranked'}{r.plan&&' → '+r.plan.nextBelt}<small>{r.plan?.nextEvaluationDate?'Review '+r.plan.nextEvaluationDate.slice(0,10):'No review date'}</small></div>
    <div>{r.progress&&r.plan?<><strong>{r.progress.qualified} / {r.plan.classesRequired} classes</strong><small>{r.progress.rate==null?'No attendance':r.progress.rate+'% attendance'} · {r.plan.attendanceRequired}% required</small></>:<small>Requirements not set</small>}</div>
    <span data-ready={!!r.progress?.eligible}>{status(r)}</span>
    {ranks.data?.editable&&<button className="df-btn" onClick={()=>{save.reset();setId(r.id)}}>{r.plan?'Edit review':'Set requirements'}</button>}
   </div>)}
   {!visible.length&&<div className="df-empty"><GraduationCap/><strong>{ranks.isLoading?'Reviewing attendance…':ranks.isError?'Couldn’t load belt reviews':items.length?'No matches':'No active students yet'}</strong>
    {ranks.isError?<button onClick={()=>ranks.refetch()}>Try again</button>:items.length?<button onClick={()=>{setFilter('All');setTerm('')}}>Clear filters</button>:!ranks.isLoading&&<Link to="/students">Open roster</Link>}
   </div>}
  </section>
  <p className="df-footnote">Qualified check-ins count toward the class minimum. Attendance is attended classes divided by attended and missed classes. Excused absences don’t count. Without a previous promotion date, all recorded classes count.</p>
  <dialog className="df-review" ref={dialog} aria-label="Review requirements" onCancel={()=>setId(null)}>
   {current&&<form className="df-form" key={current.id} onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget)
    save.mutate({studentId:current.id,currentBelt:String(f.get('current')),nextBelt:String(f.get('target')),classesRequired:Number(f.get('classes')),attendanceRequired:Number(f.get('rate')),review:String(f.get('date'))||null})
   }}>
    <div className="df-heading"><h2>{current.first} {current.last}</h2><button type="button" aria-label="Close" onClick={()=>setId(null)}><X size={19}/></button></div>
    <label>Current rank<input name="current" defaultValue={current.current} readOnly={!!current.rank?.trim()} maxLength={50} required/></label>
    <label>Target rank<input name="target" defaultValue={current.plan?.nextBelt} maxLength={50} required/></label>
    <label>Minimum qualified classes<input name="classes" type="number" min="1" max="10000" defaultValue={current.plan?.classesRequired} required/></label>
    <label>Minimum attendance (%)<input name="rate" type="number" min="0" max="100" defaultValue={current.plan?.attendanceRequired} required/></label>
    <label>Review date (optional)<input name="date" type="date" defaultValue={current.plan?.nextEvaluationDate?.slice(0,10)}/></label>
    {save.isError&&<p role="alert">{save.error.message}</p>}
    <button className="df-btn df-red" disabled={save.isPending}>{save.isPending?'Saving…':'Save requirements'}</button>
   </form>}
  </dialog>
 </div></div>
}
