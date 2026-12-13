import {lazy,Suspense} from 'react'
import { Link,useLocation } from 'react-router-dom'
import { useTheme } from '@/contexts/ThemeContext'
import { useEnvironment } from '@/contexts/EnvironmentContext'
import { useModal } from '@/contexts/ModalContext'
import { useFocusMode } from '@/contexts/FocusModeContext'
import { useAuth } from '@/_core/hooks/useAuth'
import { DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuTrigger,DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Coins,Sun,Moon,Clapperboard,LogOut,Settings,Building2,Palette,Search,Maximize,House,User,ChevronDown } from 'lucide-react'
import { BrandLogo } from '@/components/BrandLogo'
import { destinations,today } from './DestinationFinder'
import { trpc } from '@/lib/trpc'
import { toast } from 'sonner'
const SettingsPortalModal=lazy(()=>import('./modals/SettingsPortalModal'))
export default function CommandHeader({find,title}:{find?:()=>void;title?:string;isDarkMode?:boolean;stats?:unknown}){
 const {theme,setTheme}=useTheme(),{openModal}=useEnvironment(),{settingsOpen,openSettings}=useModal()
 const {user,logout}=useAuth(),{toggleFocusMode}=useFocusMode(),{pathname}=useLocation()
 const {data:balance}=trpc.credits.getBalance.useQuery(undefined,{enabled:!!user?.activeOrgId,staleTime:60000,retry:false})
 const label=destinations.find(d=>d.href===pathname)?.name??(pathname.startsWith('/students/')?'Student profile':title)
 const image=user?.photoUrlSmall||user?.photoUrl
 return <><header className="df-top">
   <Link aria-label="DojoFlow today" to={today}><BrandLogo size="sm"/></Link>
   {label&&pathname!=="/floor-plans"&&<strong className="df-section">{label}</strong>}
   {pathname!==today&&<Link className="df-home" to={today}><House size={16}/> Today</Link>}
   <div className="df-top-space"/>
   {find&&<button type="button" className="df-launch" onClick={find} aria-label="Search and quick actions"><Search size={16}/><span>Search</span><kbd>{/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl'} K</kbd></button>}
   <div className="df-top-space"/>
   {["owner","admin"].includes(user?.organizationRole||"")&&balance?.creditsRemaining!=null&&<Link className="df-coins" to="/billing/credits" title="Credit history"><Coins size={16}/>{Number(balance.creditsRemaining).toLocaleString()} <span>credits</span></Link>}
   <div className="df-mode" aria-label="Appearance" role="group">
    {([['light','Light',Sun],['dark','Night',Moon],['cinematic','Cinema',Clapperboard]] as const).map(([id,name,Icon])=>
     <button type="button" key={id} title={name} aria-label={name} aria-pressed={theme===id} onClick={()=>setTheme(id)}><Icon size={15}/><span>{name}</span></button>)}
   </div>
   {theme==='cinematic'&&<button className="df-backdrop" onClick={()=>openModal()} title="Change backdrop" aria-label="Change backdrop"><Palette size={18}/></button>}
   <button className="df-expand" onClick={toggleFocusMode} title="Enter focus mode" aria-label="Enter focus mode"><Maximize size={17}/></button>
   <DropdownMenu><DropdownMenuTrigger asChild><button className="df-profile" aria-label="Account and settings">
     {image?<img src={image} alt=""/>:<b>{user?.name?.split(' ').map((n:string)=>n[0]).slice(0,2).join('')||<User size={15}/>}</b>}<ChevronDown size={13}/>
   </button></DropdownMenuTrigger>
   <DropdownMenuContent align="end" className="df-account w-60">
     <div className="px-2 py-2 truncate"><strong>{user?.name||'Account'}</strong><div className="text-xs opacity-75">{user?.email}</div></div>
     <DropdownMenuSeparator/>
     <DropdownMenuItem asChild><Link to={today}><House/> Today</Link></DropdownMenuItem>
     <DropdownMenuItem onSelect={()=>openSettings('profile')}><User/> My profile</DropdownMenuItem>
     <DropdownMenuItem onSelect={()=>openSettings(['owner','admin'].includes(user?.organizationRole||'')?'school':'profile')}><Settings/> Settings</DropdownMenuItem>
     <DropdownMenuItem asChild><Link to="/security"><User/> Account access</Link></DropdownMenuItem>
     <DropdownMenuItem asChild><Link to="/select-organization"><Building2/> Switch school</Link></DropdownMenuItem>
     {theme==='cinematic'&&<DropdownMenuItem onSelect={()=>openModal()}><Palette/> Backdrop</DropdownMenuItem>}
     <DropdownMenuItem onSelect={toggleFocusMode}><Maximize/> Focus mode</DropdownMenuItem>
     <DropdownMenuSeparator/>
     <DropdownMenuItem onSelect={async()=>{try{await logout();window.location.replace('/owner')}catch{toast.error('Sign out failed. Please retry.')}}}><LogOut/> Sign out</DropdownMenuItem>
   </DropdownMenuContent></DropdownMenu>
 </header>{settingsOpen&&<Suspense fallback={<div role="status">Opening settings…</div>}><SettingsPortalModal/></Suspense>}</>
}
