/**
 * Kai Tutorial — non-blocking, viewport-safe guidance.
 * A missing/offscreen target never dims or disables the application.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, ChevronRight } from "lucide-react";

export interface SpotlightTarget {
  selector: string | null;
  message: string;
  stepLabel: string;
  stepIndex: number;
  totalSteps: number;
  tooltipPosition?: "top" | "bottom" | "left" | "right";
  showNext?: boolean;
  showSkip?: boolean;
  onNext?: () => void;
  onSkip?: () => void;
}

interface Rect { top: number; left: number; width: number; height: number; }
type Position = NonNullable<SpotlightTarget["tooltipPosition"]>;

export function getTooltipPosition(rect: Rect | null, width: number, height: number, vw: number, vh: number, prefer: Position = "bottom") {
  const gap = 14, margin = 12;
  const maxLeft = Math.max(margin, vw-width-margin), maxTop = Math.max(margin, vh-height-margin);
  const clamp = (v: number, min: number, max: number) => Math.min(max,Math.max(min,v));
  if (!rect) return { left: maxLeft, top: Math.max(margin, maxTop-76) };
  const candidates: Record<Position, { top: number; left: number }> = {
    bottom: {top:rect.top+rect.height+gap,left:rect.left+(rect.width-width)/2},
    top: {top:rect.top-height-gap,left:rect.left+(rect.width-width)/2},
    left: {top:rect.top+(rect.height-height)/2,left:rect.left-width-gap},
    right: {top:rect.top+(rect.height-height)/2,left:rect.left+rect.width+gap},
  };
  const opposite: Record<Position, Position> = {top:"bottom",bottom:"top",left:"right",right:"left"};
  const choices: Position[] = [prefer,opposite[prefer],"bottom","top","right","left"];
  const fits = choices.find(p=>{const c=candidates[p];return c.top>=margin&&c.top<=maxTop&&c.left>=margin&&c.left<=maxLeft;});
  const chosen = candidates[fits ?? prefer];
  return {left:clamp(chosen.left,margin,maxLeft),top:clamp(chosen.top,margin,maxTop)};
}

function getTargetRect(selector: string | null): Rect | null {
  if (!selector) return null;
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const style = window.getComputedStyle(el);
  if (!r.width || !r.height || style.visibility === "hidden" || style.display === "none" ||
      r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) return null;
  const pad=6;
  const top=Math.max(0,r.top-pad),left=Math.max(0,r.left-pad);
  return {top,left,width:Math.min(window.innerWidth,r.right+pad)-left,height:Math.min(window.innerHeight,r.bottom+pad)-top};
}

export function SpotlightOverlay({target}: {target: SpotlightTarget | null}) {
  const [rect,setRect]=useState<Rect|null>(null);
  const [viewport,setViewport]=useState({width:0,height:0});
  const [position,setPosition]=useState({top:12,left:12});
  const tipRef=useRef<HTMLDivElement>(null);

  // Only observe while a tour is active. Poll modestly for lazy/portal targets.
  useLayoutEffect(()=>{
    if(!target)return;
    const update=()=>{
      const found=getTargetRect(target.selector);
      setRect(prev=>JSON.stringify(prev)===JSON.stringify(found)?prev:found);
      setViewport(prev=>prev.width===window.innerWidth&&prev.height===window.innerHeight?prev:{width:window.innerWidth,height:window.innerHeight});
    };
    update();
    const timer=window.setInterval(update,150);
    window.addEventListener("resize",update);
    window.addEventListener("scroll",update,true);
    return ()=>{window.clearInterval(timer);window.removeEventListener("resize",update);window.removeEventListener("scroll",update,true);};
  },[target]);

  useLayoutEffect(()=>{
    if(!target||!tipRef.current)return;
    const measure=()=>{
      const el=tipRef.current;
      if(!el)return;
      const p=getTooltipPosition(rect,el.offsetWidth,el.offsetHeight,window.innerWidth,window.innerHeight,target.tooltipPosition);
      setPosition(prev=>prev.top===p.top&&prev.left===p.left?prev:p);
    };
    measure();
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
    observer?.observe(tipRef.current);
    return ()=>observer?.disconnect();
  },[rect,viewport,target]);

  useEffect(()=>{
    if(!target?.onSkip)return;
    const handle=(e:KeyboardEvent)=>{if(e.key==="Escape"){target.onSkip?.();}};
    window.addEventListener("keydown",handle,true);
    return ()=>window.removeEventListener("keydown",handle,true);
  },[target]);

  if(!target||typeof document==="undefined")return null;
  const pct=Math.min(100,Math.round((target.stepIndex+1)/Math.max(1,target.totalSteps)*100));
  return createPortal(
    <div aria-label={`Tutorial step ${target.stepIndex+1} of ${target.totalSteps}`} style={{position:"fixed",inset:0,zIndex:10000,pointerEvents:"none"}}>
      {rect&&<div aria-hidden="true" style={{position:"absolute",...rect,boxShadow:"0 0 0 3px #ef4444,0 0 0 7px #ef444440",borderRadius:10,pointerEvents:"none"}}/>}
      <div ref={tipRef} role="region" aria-live="polite" aria-label="Kai guidance" style={{position:"absolute",...position,width:"min(320px,calc(100vw - 24px))",maxHeight:"calc(100vh - 24px)",overflowY:"auto",pointerEvents:"auto",color:"#f8fafc",background:"#172033",border:"1px solid #e14757",borderRadius:14,boxShadow:"0 12px 40px #10182744",padding:16,colorScheme:"dark"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
          <strong style={{fontSize:12,color:"#fda4af",letterSpacing:".04em"}}>{target.stepLabel} · {target.stepIndex+1}/{target.totalSteps}</strong>
          {target.onSkip&&<button type="button" onClick={target.onSkip} aria-label="Close tutorial" style={{color:"#f8fafc",background:"transparent",border:0,padding:4,cursor:"pointer"}}><X size={18}/></button>}
        </div>
        <div aria-hidden="true" style={{height:3,background:"#475569",borderRadius:3,marginTop:10}}><div style={{height:"100%",width:`${pct}%`,background:"#fb7185",borderRadius:3}}/></div>
        <p style={{fontSize:14,lineHeight:1.55,color:"#f8fafc",margin:"12px 0"}}>{target.message}</p>
        {!rect&&target.selector&&<p style={{fontSize:12,color:"#cbd5e1",margin:"0 0 12px"}}>This control may not be visible yet. You can continue using the page or close this guide.</p>}
        <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}>
          {target.onSkip&&<button type="button" onClick={target.onSkip} style={{fontSize:12,color:"#e2e8f0",background:"transparent",border:"none",cursor:"pointer",padding:"6px 0"}}>Skip tutorial</button>}
          {target.showNext&&target.onNext&&<button type="button" onClick={target.onNext} style={{display:"flex",alignItems:"center",gap:5,marginLeft:"auto",fontSize:12,fontWeight:700,color:"#fff",background:"#c72c46",border:0,borderRadius:8,padding:"8px 12px",cursor:"pointer"}}>Next <ChevronRight size={14}/></button>}
        </div>
      </div>
    </div>,document.body
  );
}
