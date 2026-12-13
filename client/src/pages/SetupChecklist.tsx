import {Link} from 'react-router-dom'
import {ArrowUpRight,BookOpen,Building2,CalendarDays,ClipboardList,GraduationCap,Layers,UserCog,Users,Wallet} from 'lucide-react'
import {trpc} from '@/lib/trpc'
import {useAuth} from '@/_core/hooks/useAuth'
export default function SetupChecklist(){
 const {user}=useAuth(),stats=trpc.dashboard.getKaiOverview.useQuery(),data=stats.data
 const admin=['owner','admin'].includes(user?.organizationRole||'')
 const items=[
  [Building2,'School profile','Set the name, contact details and local time zone.','/settings?tab=school',true],
  [UserCog,'Team','Check staff access and instructor records.','/staff'],
  [BookOpen,'Programs',data?.programs?data.programs+' active programs':'Define the programs offered at your school.','/programs'],
  [Layers,'Training spaces','Create a room, then place equipment in 2D or 3D.','/floor-plans'],
  [CalendarDays,'Class schedule',data?.schedule?data.schedule.weeklyClasses+' classes this week':'Assign a program, instructor, room and capacity.','/classes'],
  [Users,'Students',data?data.activeMembers+' active students':'Enroll students and review their profiles.','/students'],
  [GraduationCap,'Belt reviews','Set rank goals and attendance thresholds for each student.','/promotions'],
  [Wallet,'Billing','Review tuition records and your payment connection.','/billing',true],
  [ClipboardList,'New inquiries','Share a link to your school’s trial request form.','/settings/webhooks'],
 ] as const
 return <div className="df-page"><div className="df-wrap">
 <div className="df-intro"><h1>School setup</h1><Link className="df-btn" to="/dashboard">Open Today</Link></div>
 <section className="df-paper">{items.map(([Icon,name,detail,to,restricted])=>!restricted||admin?<Link key={to} className="df-line" to={to}>
  <Icon size={20}/><div><strong>{name}</strong><small>{detail}</small></div><ArrowUpRight size={16}/>
 </Link>:null)}</section></div></div>
}
