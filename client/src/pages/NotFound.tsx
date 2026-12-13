import {Link} from 'react-router-dom'
import {BrandLogo} from '@/components/BrandLogo'
export default function NotFound(){return <main className="df-page df-loading">
 <Link to="/" aria-label="DojoFlow home"><BrandLogo/></Link>
 <div className="df-empty"><h1 style={{fontSize:28,letterSpacing:'-.04em',color:'var(--df-ink)'}}>Page not found</h1>
 <p>Check the link or choose a workspace.</p>
 <div className="df-hero-links"><Link to="/dashboard" className="df-btn df-red">School dashboard</Link><Link to="/student-login" className="df-btn">Member portal</Link></div>
 </div></main>}
