import {useEffect,useRef,useState} from "react";
import {fitRoom,positioned,profileFor,reviewLayout,pointerToRoom} from "./floorWorkspaceModel";
import {roomDimensions,type StudioDraft,type Tool} from "./floorStudioModel";
type Props={draft:StudioDraft;tool:Tool;selectedId:number|null;clearance:boolean;resetKey:number;zoomCommand?:{count:number;direction:number};onSelect:(id:number|null)=>void;onMoveStart:()=>void;onMove:(id:number,x:number,y:number)=>void;onMoveEnd:(cancel?:boolean)=>void;onPlace:(x:number,y:number)=>void;onMeasure:(length:number|null)=>void};
export default function FloorStudioPlan(p:Props){
 const host=useRef<HTMLDivElement>(null),room=useRef<HTMLDivElement>(null),[size,setSize]=useState({w:900,h:520}),[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0}),[measure,setMeasure]=useState<{x:number;y:number}[]>([]);
 const drag=useRef<{id:number;ox:number;oy:number}|null>(null),panRef=useRef<{x:number;y:number;px:number;py:number}|null>(null);
 const {width:W,length:L}=roomDimensions(p.draft),fit=fitRoom(size.w,size.h,W,L,48),review=reviewLayout(p.draft,p.draft.spots),profile=profileFor(p.draft);
 useEffect(()=>{const el=host.current;if(!el)return;const resize=()=>setSize({w:el.clientWidth,h:el.clientHeight});resize();const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{setZoom(1);setPan({x:0,y:0});},[p.resetKey,p.draft.id]);
 useEffect(()=>{if(p.zoomCommand)setZoom(z=>Math.max(.4,Math.min(5,z*(p.zoomCommand!.direction>0?1.2:.833))));},[p.zoomCommand]);
 useEffect(()=>{if(p.tool!=="measure"){setMeasure([]);p.onMeasure(null);}},[p.tool]);
 const down=(e:React.PointerEvent<HTMLDivElement>)=>{if(e.button!==0)return;const r=room.current?.getBoundingClientRect();if(p.tool==="orbit"){panRef.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};e.currentTarget.setPointerCapture(e.pointerId);return;}if(!r)return;const q=pointerToRoom(e.clientX,e.clientY,r);const inside=e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;if(p.tool==="equipment"&&inside)p.onPlace(q.x,q.y);else if(p.tool==="measure"&&inside){const next=measure.length>=2?[q]:[...measure,q];setMeasure(next);p.onMeasure(next.length===2?Math.hypot((next[0].x-next[1].x)*W/100,(next[0].y-next[1].y)*L/100):null);}else p.onSelect(null);};
 const move=(e:React.PointerEvent<HTMLDivElement>)=>{if(panRef.current){const x=panRef.current;setPan({x:x.px+e.clientX-x.x,y:x.py+e.clientY-x.y});return;}const d=drag.current,r=room.current?.getBoundingClientRect();if(d&&r){const q=pointerToRoom(e.clientX,e.clientY,r,{x:d.ox,y:d.oy});p.onMove(d.id,q.x,q.y);}};
 const up=(cancel=false)=>{panRef.current=null;if(drag.current){drag.current=null;p.onMoveEnd(cancel);}};
 return <div ref={host} className={`fs-plan-host fs-tool-${p.tool}`} onPointerDown={down} onPointerMove={move} onPointerUp={()=>up()} onPointerCancel={()=>up(true)} onWheel={e=>{setZoom(z=>Math.max(.4,Math.min(5,z*(e.deltaY<0?1.1:.91))));}}>
  <div className="fs-plan-room-wrap" style={{width:fit.width,height:fit.height,transform:`translate(-50%,-50%) translate(${pan.x}px,${pan.y}px) scale(${zoom})`}}>
   <div className="fs-dimension-x">{W} ft</div><div className="fs-dimension-y">{L} ft</div>
   <div ref={room} className="fs-plan-room" style={{"--grid":`${fit.pxPerFoot*2}px`} as React.CSSProperties}><div className="fs-front-label">FRONT OF CLASS</div>
    {p.draft.spots.filter(positioned).map(s=>{const bad=review.invalid.has(s.id),sel=s.id===p.selectedId,bag=s.spotType==="bag";const mat=s.spotType==="mat";const w=(bag?2.33:mat?(p.draft.matRotation==="horizontal"?5.67:2):2.5)*fit.pxPerFoot,h=(bag?2.33:mat?(p.draft.matRotation==="horizontal"?2:5.67):2.5)*fit.pxPerFoot;return <div key={s.id} className="fs-plan-spot" style={{left:s.positionX+"%",top:s.positionY+"%",zIndex:sel?5:2}}>{(p.clearance||bad||sel)&&<i className={`fs-plan-zone ${bad?"bad":""}`} style={{width:profile.effectiveStationDiameter*fit.pxPerFoot,height:profile.effectiveStationDiameter*fit.pxPerFoot}}/>}<button type="button" aria-label={`Station ${s.spotNumber}`} className={`fs-plan-marker ${bag?"bag":"mat"} ${bad?"bad":""} ${sel?"selected":""}`} style={{width:Math.max(17,w),height:Math.max(17,h)}} onPointerDown={e=>{if(p.tool==="measure"||p.tool==="equipment"||p.tool==="orbit")return;e.stopPropagation();e.preventDefault();const r=room.current?.getBoundingClientRect();if(!r)return;p.onSelect(s.id);p.onMoveStart();drag.current={id:s.id,ox:e.clientX-(r.left+r.width*s.positionX/100),oy:e.clientY-(r.top+r.height*s.positionY/100)};e.currentTarget.setPointerCapture(e.pointerId);}}>{s.spotNumber}</button></div>;})}
    {measure.map((m,i)=><i key={i} className="fs-measure-dot" style={{left:m.x+"%",top:m.y+"%"}}/>)}
    {measure.length===2&&<i className="fs-measure-line" style={{left:measure[0].x+"%",top:measure[0].y+"%",width:Math.hypot((measure[1].x-measure[0].x)*fit.width/100,(measure[1].y-measure[0].y)*fit.height/100),transform:`rotate(${Math.atan2((measure[1].y-measure[0].y)*fit.height,(measure[1].x-measure[0].x)*fit.width)}rad)`}}/>}
   </div>
  </div>
 </div>;
}
