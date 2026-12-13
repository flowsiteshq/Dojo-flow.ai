import {useEffect,useState} from 'react'
import {Link,Navigate,useLocation} from 'react-router-dom'
import {EyeOff,LayoutGrid} from 'lucide-react'
import {DestinationFinder,dock} from './DestinationFinder'
import {useAuth} from '@/_core/hooks/useAuth'
import {useFocusMode} from '@/contexts/FocusModeContext'
import {trpc} from '@/lib/trpc'
import { CinematicFocusOverlay } from '@/components/CinematicFocusOverlay'
import { EscHintLabel } from '@/components/EscHintLabel'
import CommandHeader from '@/components/CommandHeader'
import { KaiBar } from '@/components/KaiBar'
import { KaiBarProvider } from '@/contexts/KaiBarContext'
import { EnvironmentSelectorModal } from '@/components/EnvironmentSelectorModal'
import { KaiTutorialProvider } from '@/contexts/KaiTutorialContext'
import { TutorialLayer } from '@/components/TutorialLayer'

interface AppShellProps {
  children: React.ReactNode
  hideBottomNav?: boolean
  hideHeader?: boolean
}

export default function AppShell({ children, hideBottomNav = false, hideHeader = false }: AppShellProps) {
  const location = useLocation()

  const {user,loading,error,refresh}=useAuth()
  const {isFocusMode,isFullscreen,fullscreenNotice,toggleFocusMode,showOverlay,isEntering,showEscHint}=useFocusMode()
  const [finder,setFinder]=useState(false)
  const counts=trpc.navBadges.getActionableCounts.useQuery({},{enabled:!!user?.activeOrgId,staleTime:60000,retry:false,refetchInterval:90000})
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]:not(.df-finder),[role=dialog][data-state=open]')){e.preventDefault();setFinder(v=>!v)}}
    window.addEventListener('keydown',key)
    return()=>window.removeEventListener('keydown',key)
  },[])
  useEffect(()=>setFinder(false),[location.pathname])
  if(loading)return <div className="df-loading" role="status">Opening your school…</div>
  if(error)return <div className="df-loading" role="alert">Couldn’t connect to your school. <button onClick={()=>refresh()}>Try again</button></div>
  if(!user)return <Navigate to="/owner" state={{from:location.pathname+location.search}} replace/>
  if(!user.activeOrgId)return <Navigate to="/select-organization" replace/>
  const showBottomNav=!hideBottomNav&&!isFocusMode
  return <KaiTutorialProvider><KaiBarProvider>
    <div className={'app-shell df-shell'+(isFocusMode?' df-immersive-focus':'')} data-dock={showBottomNav}>
      <a href="#df-main" className="df-skip">Skip to content</a>
      {!hideHeader&&!isFocusMode&&<CommandHeader find={()=>setFinder(true)}/>}
      <main id="df-main" tabIndex={-1}>{children}</main>
      {showBottomNav&&<nav className="app-shell-bottom-nav df-dock" aria-label="School">
        {dock.map(({name,href,icon:Icon},index)=>{
          const active=location.pathname===href||(href!=='/kai'&&location.pathname.startsWith(href+'/'))
          const anchor=href==='/kiosk-studio'?'kiosk':href.slice(1)
          return <Link key={href} data-nav-anchor={anchor} data-nav={anchor} data-mobile={index<4} to={href} aria-current={active?'page':undefined}>
            <Icon size={20}/><span>{name}</span>
            {href==='/leads'&&!!counts.data?.leads&&<sup title="Due follow-ups and new leads">{counts.data.leads>99?'99+':counts.data.leads}</sup>}
          </Link>
        })}
        <button type="button" onClick={()=>setFinder(true)}><LayoutGrid size={20}/><span>More</span></button>
      </nav>}
      {finder&&<DestinationFinder close={()=>setFinder(false)}/>}
      {/* Cinematic Focus Mode Overlay */}
      <CinematicFocusOverlay 
        isVisible={showOverlay}
        isEntering={isEntering}
        onAnimationComplete={() => {
          // Animation complete, overlay will fade out
        }}
      />

        {/* A reliable escape hatch even on touch devices or blocked native fullscreen. */}
        {isFocusMode && !showOverlay && (
          <div style={{position:'fixed', top:'max(16px, env(safe-area-inset-top))', right:'max(16px, env(safe-area-inset-right))', zIndex:9999, display:'flex', alignItems:'flex-end', flexDirection:'column', gap:6, maxWidth:'calc(100vw - 32px)'}}>
            <button type="button" onClick={toggleFocusMode} aria-label="Exit Focus Mode" title="Exit Focus Mode (Esc)" style={{display:'flex',alignItems:'center',gap:7,padding:'8px 12px',borderRadius:999,color:'#fff',background:'rgba(14,20,30,.82)',border:'1px solid rgba(255,255,255,.22)',fontSize:12,fontWeight:600,backdropFilter:'blur(12px)',cursor:'pointer'}}>
              <EyeOff size={15} /> Exit focus <span style={{opacity:.62}}>Esc</span>
            </button>
            {!isFullscreen && fullscreenNotice && <span role="status" style={{maxWidth:280,padding:'8px 11px',borderRadius:8,fontSize:11,lineHeight:1.4,color:'#e4e7ed',background:'rgba(14,20,30,.9)'}}>{fullscreenNotice}</span>}
          </div>
        )}
        {/* ESC Hint Label */}
        <EscHintLabel show={showEscHint} />
      </div>

      {/* Global KaiBar - Fixed at app root level */}
      <KaiBar />

      {/* Global Environment Selector Modal - rendered at root to avoid re-mount issues */}
      <EnvironmentSelectorModal />

      {/* Kai Tutorial System — Spotlight + Ghost Mode */}
      <TutorialLayer />
    </KaiBarProvider>
    </KaiTutorialProvider>
}
