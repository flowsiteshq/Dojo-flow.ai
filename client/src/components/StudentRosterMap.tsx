import { useEffect,useMemo } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from "react-leaflet";
import { MapPin } from "lucide-react";
import { fullName,studentCoords,type RosterStudent } from "./studentRosterModel";
import "leaflet/dist/leaflet.css";
function Fit({points}:{points:[number,number][]}){const map=useMap();useEffect(()=>{if(points.length===1)map.setView(points[0],12);else if(points.length>1)map.fitBounds(points,{padding:[36,36],maxZoom:13});},[map,points]);return null;}
export default function StudentRosterMap({students,onProfile}:{students:RosterStudent[];onProfile:(s:RosterStudent)=>void}){
 const mapped=useMemo(()=>students.flatMap(student=>{const coords=studentCoords(student);return coords?[{student,coords}]:[]}),[students]);
 const points=useMemo(()=>mapped.map(m=>m.coords),[mapped]);
 if(!mapped.length)return <div className="df-student-empty"><MapPin size={40}/><h3>No recorded locations</h3><p>Students with saved map coordinates will appear here. No locations are fabricated.</p></div>;
 return <div className="df-student-map"><p>{mapped.length} of {students.length} students on this page have recorded locations.</p><div className="df-student-map-frame"><MapContainer center={points[0]} zoom={12} style={{height:"100%",width:"100%"}} scrollWheelZoom={false}><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/><Fit points={points}/>{mapped.map(({student,coords})=><CircleMarker key={student.id} center={coords} radius={7} pathOptions={{color:"#ffffff",weight:1.5,fillColor:student.status==="Active"?"#299e72":"#a66a52",fillOpacity:.92}}><Popup><strong>{fullName(student)}</strong><p>{[student.city,student.state].filter(Boolean).join(", ")||"Recorded location"}</p><button className="df-student-map-link" onClick={()=>onProfile(student)}>Open profile</button></Popup></CircleMarker>)}</MapContainer></div></div>;
}
