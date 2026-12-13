import {lazy,Suspense,useRef,useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import {Building2,ChevronRight,Coins,CreditCard,Landmark,Mail,Palette,User,Wallet} from 'lucide-react'
import {useTheme} from '@/contexts/ThemeContext'
import {useAuth} from '@/_core/hooks/useAuth'
import {trpc} from '@/lib/trpc'
import {toast} from 'sonner'

const School=lazy(()=>import('@/components/settings/SchoolProfileSettingsTab').then(m=>({default:m.SchoolProfileSettingsTab})))
const Credits=lazy(()=>import('@/components/settings/CreditsCard').then(m=>({default:m.CreditsCard})))
const Payments=lazy(()=>import('@/components/settings/PaymentsSettingsTab'))
const Billing=lazy(()=>import('@/components/settings/BillingTab').then(m=>({default:m.BillingTab})))
const Bank=lazy(()=>import('@/components/settings/PCBankCardOnboarding'))
const sections=[
 ['profile','My profile',User],['personalization','Appearance',Palette],['usage','Kai credits',Coins],
 ['mail','Messaging',Mail],['school','School profile',Building2],['billing','Subscription',CreditCard],
 ['payments','Payment providers',Wallet],['pc-bank-card','PC Bank Card',Landmark],
] as const
function Profile(){
 const {user}=useAuth(),api=trpc.useUtils(),file=useRef<HTMLInputElement>(null)
 const patch=trpc.auth.updateProfile.useMutation(),upload=trpc.auth.uploadProfilePicture.useMutation(),remove=trpc.auth.deleteProfilePicture.useMutation()
 const [saving,setSaving]=useState(false)
 const apply=async(action:()=>Promise<unknown>)=>{
  setSaving(true)
  try{await action();await Promise.all([api.auth.me.invalidate(),api.auth.getCurrentUser.invalidate()]);toast.success('Profile updated')}
  catch{toast.error('Could not save the profile. Check the details and try again.')}
  finally{setSaving(false)}
 }
 if(!user)return null
 return <form className="df-form" onSubmit={e=>{
   e.preventDefault();const f=new FormData(e.currentTarget)
   apply(()=>patch.mutateAsync({name:String(f.get('name')).trim(),phone:String(f.get('phone')).trim(),bio:String(f.get('bio')).trim()}))
 }}>
   <div className="df-hero-links">
    {user.photoUrl&&<img src={user.photoUrl} alt="Your profile" style={{height:64,width:64,objectFit:'cover',borderRadius:50}}/>}
    <input hidden type="file" accept="image/png,image/jpeg,image/webp" ref={file} onChange={e=>{
     const photo=e.target.files?.[0];e.target.value=''
     if(!photo)return
     if(!['image/jpeg','image/png','image/webp'].includes(photo.type)||photo.size>5*1024*1024){toast.error('Choose a JPEG, PNG or WebP photo under 5 MB.');return}
     const reader=new FileReader()
     reader.onerror=()=>toast.error('Couldn’t open this image.')
     reader.onload=()=>apply(()=>upload.mutateAsync({imageData:String(reader.result),mimeType:photo.type}))
     reader.readAsDataURL(photo)
    }}/>
    <button className="df-btn" type="button" disabled={saving} onClick={()=>file.current?.click()}>Upload photo</button>
    {user.photoUrl&&<button className="df-btn" disabled={saving} type="button" onClick={()=>{if(window.confirm('Remove your profile photo?'))apply(()=>remove.mutateAsync())}}>Remove</button>}
   </div>
   <label>Full name<input defaultValue={user.name??''} name="name" maxLength={100} required/></label>
   <label>Sign-in email<input value={user.email??''} readOnly/></label>
   <label>Phone<input type="tel" defaultValue={user.phone??''} maxLength={20} name="phone"/></label>
   <label>Bio<textarea rows={3} defaultValue={user.bio??''} name="bio" maxLength={160}/></label>
   <button disabled={saving} className="df-btn df-red">{saving?'Saving…':'Save changes'}</button>
 </form>
}
export default function WorkspaceSettings(){
 const [params,set]=useSearchParams(),{theme,setTheme}=useTheme(),{user}=useAuth()
 const owner=['admin','owner'].includes(user?.organizationRole??'')
 const tabs=sections.slice(0,owner?sections.length:4)
 const current=tabs.find(t=>t[0]===params.get('tab'))||tabs[0],tab=current[0]
 return <div className="df-page"><div className="df-wrap">
  <div className="df-intro"><h1>Settings</h1><Link className="df-btn" to="/select-organization">Switch school <ChevronRight size={16}/></Link></div>
  <div className="df-settings-grid">
   <nav className="df-paper" aria-label="Settings sections">
    {tabs.map(([key,name,Icon])=><button key={key} aria-current={key===tab?'page':undefined} onClick={()=>set({tab:key},{replace:true})}><Icon size={17}/>{name}</button>)}
   </nav>
   <section className="df-paper"><div className="df-heading"><h2>{current[1]}</h2></div>
    <Suspense fallback={<div className="df-empty">Loading settings…</div>}>
     {tab==='profile'?<Profile/>:tab==='personalization'?<div className="df-themes">
      {(['light','dark','cinematic'] as const).map((t,i)=><button aria-pressed={t===theme} key={t} onClick={()=>setTheme(t)}><span/>{['Light','Night','Cinema'][i]}</button>)}
     </div>:tab==='mail'?<div className="df-form">{[['Member inbox','/conversations'],['Communication settings','/settings/communication'],['Inquiry links and webhooks','/settings/webhooks'],['Follow-up rules','/automation']].map(([name,to])=><Link key={to} className="df-btn" to={to}>{name}<ChevronRight size={15}/></Link>)}</div>:
      <div className={tab==="usage"||tab==="billing"?"df-form":"df-settings-body"}>{tab==='school'?<School/>:tab==='billing'?<Billing/>:tab==='payments'?<Payments/>:tab==='pc-bank-card'?<Bank/>:<Credits/>}</div>}
    </Suspense>
   </section>
  </div>
 </div></div>
}
