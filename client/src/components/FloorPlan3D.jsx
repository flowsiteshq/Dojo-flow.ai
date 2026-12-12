import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildStations, clamp, DEFAULT_CAMERA, renderFloorPlan3D } from './floorPlan3DScene';

export default function FloorPlan3D({ width, length, bagPositions, totalBags, clearance, assignments, onBagClick }) {
  const canvas = useRef(null);
  const drag = useRef(null);
  const hits = useRef([]);
  const [camera, setCamera] = useState(DEFAULT_CAMERA);
  const [walls, setWalls] = useState(true);
  const [labels, setLabels] = useState(true);
  const [surface, setSurface] = useState('mats');
  const valid = Number.isFinite(Number(width)) && Number(width)>0 && Number.isFinite(Number(length)) && Number(length)>0;
  const stations = useMemo(() => valid ? buildStations(bagPositions,totalBags,Number(width),clearance,Number(length)) : [], [valid,bagPositions,totalBags,width,length,clearance]);
  const outside = stations.filter(s=>s.outside).length;
  const adjust = (patch) => setCamera(c=>({...c,...patch(c)}));
  const rotate = direction=>adjust(c=>({yaw:c.yaw+direction*Math.PI/8}));
  const zoom = direction=>adjust(c=>({zoom:clamp(c.zoom+direction*.15,.55,2.5)}));
  useEffect(() => {
    if(!valid || !canvas.current) return;
    const el=canvas.current;
    const draw=()=>{hits.current=renderFloorPlan3D(el,{width:Number(width),length:Number(length),stations,assignments,camera,walls,surface,labels});};
    draw();
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(draw);
    observer?.observe(el);
    if(!observer)window.addEventListener('resize',draw);
    return ()=>{observer?.disconnect();if(!observer)window.removeEventListener('resize',draw);};
  },[valid,width,length,stations,assignments,camera,walls,surface,labels]);
  const button='rounded-md border border-white/15 bg-slate-800 px-3 py-2 text-xs text-white hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300';
  if(!valid)return <p className="p-6 text-sm text-white/70">Configure valid room dimensions to open the 3D preview.</p>;
  return <section className="overflow-hidden rounded-xl border border-white/15 bg-slate-950">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 p-3">
      <div><p className="text-xs font-semibold tracking-wide text-teal-300">3D STUDIO</p><p className="text-xs text-white/60">Interactive room preview · illustrative materials</p></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={()=>rotate(-1)} aria-label="Rotate left">↶</button>
        <button type="button" className={button} onClick={()=>rotate(1)} aria-label="Rotate right">↷</button>
        <button type="button" className={button} onClick={()=>zoom(-1)} aria-label="Zoom out">−</button>
        <button type="button" className={button} onClick={()=>zoom(1)} aria-label="Zoom in">+</button>
        <button type="button" className={button} onClick={()=>setCamera(DEFAULT_CAMERA)}>Reset view</button>
      </div>
    </div>
    <canvas ref={canvas} className="block w-full h-[400px] sm:h-[460px] touch-none cursor-grab focus-visible:outline focus-visible:outline-teal-300" tabIndex={0}
      aria-label="Interactive three-dimensional floor plan. Drag or use arrow keys to rotate; plus and minus to zoom."
      onPointerDown={e=>{if(e.button!==0)return;drag.current={x:e.clientX,y:e.clientY,distance:0};e.currentTarget.setPointerCapture(e.pointerId);}}
      onPointerMove={e=>{if(!drag.current)return;const dx=e.clientX-drag.current.x,dy=e.clientY-drag.current.y;drag.current={x:e.clientX,y:e.clientY,distance:drag.current.distance+Math.abs(dx)+Math.abs(dy)};adjust(c=>({yaw:c.yaw+dx*.009,pitch:clamp(c.pitch-dy*.006,.25,1.35)}));}}
      onPointerUp={e=>{const previous=drag.current;drag.current=null;if(!previous||previous.distance>5||!labels)return;const rect=e.currentTarget.getBoundingClientRect();const hit=[...hits.current].reverse().find(h=>Math.abs(h.x-(e.clientX-rect.left))<20&&Math.abs(h.y-3-(e.clientY-rect.top))<14);if(hit?.count)onBagClick(hit.number);}}
      onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}
      onKeyDown={e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-','0'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')rotate(-1);else if(e.key==='ArrowRight')rotate(1);else if(e.key==='ArrowUp')adjust(c=>({pitch:clamp(c.pitch+.1,.25,1.35)}));else if(e.key==='ArrowDown')adjust(c=>({pitch:clamp(c.pitch-.1,.25,1.35)}));else if(e.key==='0')setCamera(DEFAULT_CAMERA);else zoom(e.key==='-'?-1:1);}}
    />
    <div className="flex flex-wrap items-center gap-3 border-t border-white/10 p-3 text-xs text-white/80">
      <button type="button" className={button} aria-pressed={walls} onClick={()=>setWalls(v=>!v)}>{walls?'Hide walls':'Show walls'}</button>
      <button type="button" className={button} aria-pressed={labels} onClick={()=>setLabels(v=>!v)}>{labels?'Hide labels':'Show labels'}</button>
      <label className="flex items-center gap-2">Floor <select className="rounded-md border border-white/15 bg-slate-800 p-2 text-white" value={surface} onChange={e=>setSurface(e.target.value)}><option value="mats">Training mats</option><option value="wood">Wood</option></select></label>
      <span className="text-white/50">{Math.round(camera.zoom*100)}% · Drag to orbit</span>
    </div>
    {outside>0&&<p role="status" className="px-3 pb-3 text-xs text-amber-300">{outside} station{outside===1?' is':'s are'} outside this room at the selected spacing and omitted from 3D. Adjust spacing or room dimensions to fit.</p>}
    <p className="px-3 pb-3 text-xs text-white/50">Preview only: wall height, finishes and equipment geometry are illustrative. Existing room settings and student assignments are unchanged. Select an assigned bag label to view its roster.</p>
  </section>;
}
