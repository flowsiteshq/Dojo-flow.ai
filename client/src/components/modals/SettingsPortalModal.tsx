import {useEffect} from 'react'
import {useNavigate} from 'react-router-dom'
import {useModal} from '@/contexts/ModalContext'

// Keep the existing openSettings API, but use an addressable page so deep links,
// nested payment dialogs, the back button and phone keyboards work together.
export function SettingsPortalModal(){
 const {activeTab,closeSettings}=useModal(),navigate=useNavigate()
 useEffect(()=>{closeSettings();navigate('/settings?tab='+encodeURIComponent(activeTab))},[activeTab])
 return null
}
export default SettingsPortalModal
