import { useEffect,useRef,useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight,Building2,BookOpen,CalendarDays,ChartColumn,ClipboardList,Coins,Contact,GraduationCap,House,
  Inbox,Layers,LayoutGrid,Mail,Monitor,Package,Plus,Radio,Search,Settings,ShoppingBag,Sparkles,UserCog,UserPlus,Users,Wallet,Wand2,Workflow,X,type LucideIcon } from 'lucide-react'
import { trpc } from '@/lib/trpc'
import { useModal } from '@/contexts/ModalContext'
import { useAuth } from '@/_core/hooks/useAuth'

type Entry={name:string;href:string;icon:LucideIcon;group:string;words?:string}
function entry(name:string,href:string,icon:LucideIcon,group='Workspace',words=''):Entry{return {name,href,icon,group,words}}
export const today='/dashboard/command-center'
export const dock=[
 entry('Students','/students',Users,'Workspace','members roster attendance'),
 entry('Leads','/leads',Contact,'Workspace','orbit CRM contacts prospects'),
 entry('Kai','/kai',Sparkles,'Workspace','AI assistant chat command'),
 entry('Classes','/classes',CalendarDays,'Workspace','schedule waitlist calendar check-in'),
 entry('Floor Studio','/floor-plans',Layers,'Workspace','3d rooms planner floor plans'),
 entry('Operations','/operations',Package),entry('Kiosk','/kiosk-studio',Monitor),
 entry('Staff','/staff',UserCog,'Workspace','team coaches instructors'),entry('Programs','/programs',BookOpen),
 entry('Reports','/reports',ChartColumn,'Workspace','analytics metrics'),entry('Creative','/kai/creative',Wand2)]
const actions=[entry('Add student','/students?action=add',UserPlus,'Quick actions','new enroll'),entry('Add lead','/leads?action=add',Plus,'Quick actions','new inquiry'),entry('Schedule class','/classes?action=add',CalendarDays,'Quick actions','new add')]
export const destinations=[
 entry('Today',today,House,'Workspace','dashboard home schedule follow up'),
 entry('Belt reviews','/promotions',GraduationCap,'Workspace','rank testing promotions eligibility'),
 entry('Inbox','/conversations',Inbox,'Workspace','messages'),
 entry('Billing','/billing',Wallet,'Workspace','payments invoices overdue'),
 ...dock,
 entry('Front desk','/receptionist',Monitor,'Workspace','reception arrivals'),
 entry('Marketing','/marketing',Radio,'Growth'),entry('Campaigns','/campaigns',Mail,'Growth','broadcasts'),
 entry('Automations','/automation',Workflow,'Growth','sequences reminders'),
 entry('Lead forms','/settings/webhooks',ClipboardList,'Growth','integrations webhook capture'),
 entry('Communication','/settings/communication',Mail,'Growth'),
 entry('Events','/events',CalendarDays,'School','camp special class'),entry('Waiver register','/operations?view=waivers',ClipboardList,'School','waivers signature'),
 entry('School setup','/setup-wizard',Building2,'School','start getting started'),
 entry('Merchandise','/operations/merchandise',ShoppingBag,'School','inventory'),
 entry('Kiosk manager','/kiosk-manager',Monitor,'School','devices'),
 entry('Billing setup','/billing/structure',Wallet,'School','plans fees'),
 entry('Subscription','/subscription',Coins,'School'),entry('Credit history','/billing/credits',Coins,'School'),
 entry('Account access','/security',UserCog,'School','security roles password'),entry('Settings','#settings',Settings,'School','profile preferences school appearance')]
export function DestinationFinder({close}:{close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null)
 const [text,setText]=useState(''),[q,setQ]=useState(''),[cursor,setCursor]=useState(0)
 const navigate=useNavigate(),{openSettings}=useModal(),{user}=useAuth()
 useEffect(()=>{const node=ref.current!;node.showModal();input.current?.focus();return ()=>node.close()},[])
 useEffect(()=>{const t=setTimeout(()=>setQ(text.trim()),220);return()=>clearTimeout(t)},[text])
 const search=trpc.workspace.find.useQuery({q},{enabled:q.length>=2,retry:false,staleTime:10000})
 const data=q===text.trim()&&q.length>=2?search.data:undefined
 const items=[...(user?.organizationRole==='read_only'?[]:actions),...destinations].filter(x=>['owner','admin'].includes(user?.organizationRole||'')||!['/billing','/billing/credits','/subscription','/billing/structure'].includes(x.href)).filter(x=>[x.name,x.group,x.words].join(' ').toLowerCase().includes(text.trim().toLowerCase()))
 const matches=data?[
   ...data.people.map(p=>entry(p.first+' '+p.last,'/students/'+p.id,Users,'Students')),
   ...data.prospects.map(p=>entry(p.first+' '+p.last,'/leads?leadId='+p.id,Contact,'Leads')),
   ...data.courses.map(c=>entry(c.name,'/classes?classId='+c.id,CalendarDays,'Classes'))]:[]
 const results=[...items,...matches]
 const pick=(item:Entry)=>{close();if(item.href==='#settings'){openSettings();return}navigate(item.href)}
 const index=Math.min(cursor,results.length-1)
 useEffect(()=>{ref.current?.querySelector('[data-current=true]')?.scrollIntoView({block:'nearest'})},[index])
 return <dialog ref={ref} className="df-finder" aria-label="Search DojoFlow" onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}>
  <div><div className="df-query"><Search size={20}/><input ref={input} type="search" maxLength={80} aria-label="Find people, classes or tools" placeholder="Search students, leads, classes or tools" value={text}
     onChange={e=>{setText(e.target.value);setCursor(0)}} onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return}
      if(e.nativeEvent.isComposing||!results.length)return
      if(e.key==='Enter'){e.preventDefault();pick(results[index])}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setCursor((index+(e.key==='ArrowDown'?1:-1)+results.length)%results.length)}
     }}/><button aria-label="Close" onClick={close}><X size={19}/></button></div>
   <div className="df-results">
    {results.map(({href,name,icon:Icon,group},i)=><div key={href}>
      {results[i-1]?.group!==group&&<h3>{group}</h3>}
      <button data-current={i===index} onClick={()=>pick(results[i])}><Icon size={18}/><span>{name}</span><ArrowUpRight size={14}/></button>
    </div>)}
    {text.trim().length>=2&&(q!==text.trim()||search.isLoading)?<p role="status">Searching school records…</p>:q.length>=2&&search.isError?<p role="alert">Couldn’t search school records. <button onClick={()=>search.refetch()}>Retry</button></p>:!results.length?<p role="status">{text.trim().length<2?'Type another letter to search names.':'No matches. Try a different name or tool.'}</p>:null}
   </div>
  </div>
 </dialog>
}
