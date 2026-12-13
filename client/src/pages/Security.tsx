import {Link} from 'react-router-dom'
import {Building2,ChevronRight,KeyRound,LogOut,Users} from 'lucide-react'
import {trpc} from '@/lib/trpc'
import {useAuth} from '@/_core/hooks/useAuth'
import {toast} from 'sonner'
export default function Security(){
 const {user,logout}=useAuth(),account=trpc.auth.getCurrentUser.useQuery()
 return <div className="df-page"><div className="df-wrap">
  <div className="df-intro"><div><h1>Account access</h1><p>{user?.email}</p></div>
    <button className="df-btn" onClick={async()=>{try{await logout();window.location.replace('/owner')}catch{toast.error('Unable to sign out. Try again.')}}}><LogOut size={16}/> Sign out on this device</button>
  </div>
  <section className="df-paper"><div className="df-heading"><h2>Your schools</h2><Link to="/select-organization">Switch school <ChevronRight size={15}/></Link></div>
  {account.isLoading?<div className="df-empty">Loading permissions…</div>:account.isError?<div className="df-empty">Access list unavailable.<button onClick={()=>account.refetch()}>Retry</button></div>:account.data?.organizations.map(org=><div key={org.id} className="df-line"><Building2 size={18}/><div><strong>{org.name}</strong><small>{org.role.replace('_',' ')}</small></div>{org.id===user?.activeOrgId&&<span>Current school</span>}</div>)}
  </section>
  <div className="df-hero-links"><Link className="df-btn" to="/forgot-password"><KeyRound size={16}/> Request password reset</Link>
    <Link className="df-btn" to="/staff"><Users size={16}/> Staff directory</Link>
    <Link className="df-btn" to="/settings?tab=profile">Edit profile</Link></div>
 </div></div>
}
