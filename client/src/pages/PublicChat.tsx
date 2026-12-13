import {Link} from 'react-router-dom'
import {SchoolInterestForm,useSchoolLink} from './LeadCapture'
import {BrandLogo} from '@/components/BrandLogo'
export default function PublicChat(){
 const {org,slug,location}=useSchoolLink()
 if(org||slug||location)return <SchoolInterestForm/>
 return <div className="df-loading"><BrandLogo/><h1 style={{fontSize:'1.55rem',fontWeight:700}}>Contact your school</h1>
 <p>Sign in to send a message, or ask your school for its inquiry link.</p>
 <Link className="df-btn df-red" to="/student-messages">Member messages</Link></div>
}
