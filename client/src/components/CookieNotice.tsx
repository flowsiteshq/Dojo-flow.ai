import {useState} from 'react'
const key='dojoflow-cookie-consent'
export function CookieNotice(){
 const [show,setShow]=useState(()=>!localStorage.getItem(key)&&!!import.meta.env.VITE_ANALYTICS_ENDPOINT)
 function choose(choice:string){localStorage.setItem(key,choice);setShow(false);window.dispatchEvent(new Event('analytics-consent'))}
 if(!show)return null
 return <aside className="df-consent df-paper" aria-label="Cookie preferences">
  <p>Allow optional analytics to help improve DojoFlow? <a href="/cookies" target="_blank" rel="noopener noreferrer">Cookie policy</a></p>
  <div className="df-hero-links"><button className="df-btn" onClick={()=>choose('declined')}>Essential only</button><button className="df-btn" onClick={()=>choose('accepted')}>Allow analytics</button></div>
 </aside>
}
