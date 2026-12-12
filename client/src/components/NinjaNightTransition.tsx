import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export const NIGHT_TRANSITION_MS = 1180;
export const NIGHT_SWITCH_MS = 865;

// A lightweight, original cel-shaded ninja. Canvas draws a looping articulated run
// cycle, avoiding external assets or a heavyweight animation dependency.
type Point = [number, number];
export function drawNinjaRunner(ctx: CanvasRenderingContext2D, time: number) {
  ctx.clearRect(0, 0, 240, 190);
  const phase = time * Math.PI * 2 / 280;
  const bob = Math.abs(Math.sin(phase)) * -3;
  const sway = Math.sin(phase);
  const limb = (pts: Point[], thickness: number, fill: string, edge = "#738097") => {
    ctx.beginPath(); ctx.moveTo(...pts[0]); pts.slice(1).forEach(p => ctx.lineTo(...p));
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = edge; ctx.lineWidth = thickness + 1.6; ctx.stroke();
    ctx.strokeStyle = fill; ctx.lineWidth = thickness; ctx.stroke();
  };
  const shape = (pts: Point[], color: string, edge?: string, line = 1) => {
    ctx.beginPath();ctx.moveTo(...pts[0]);pts.slice(1).forEach(p=>ctx.lineTo(...p));ctx.closePath();
    ctx.fillStyle=color;ctx.fill();if(edge){ctx.strokeStyle=edge;ctx.lineWidth=line;ctx.stroke();}
  };
  const oval=(x:number,y:number,rx:number,ry:number,color:string,edge?:string)=>{
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
    if(edge){ctx.strokeStyle=edge;ctx.lineWidth=1.2;ctx.stroke();}
  };
  // Air streaks and a travelling contact shadow.
  ctx.save();ctx.globalAlpha=.30;
  for(let i=0;i<5;i++){
    const y=65+i*16+Math.sin(phase+i)*2;
    const grad=ctx.createLinearGradient(8,y,84,y);
    grad.addColorStop(0,"transparent");grad.addColorStop(1,i%2?"#aac1dc":"#e04e55");
    ctx.strokeStyle=grad;ctx.lineWidth=i%2?1.2:1.8;
    ctx.beginPath();ctx.moveTo(8+i*4,y);ctx.lineTo(74+i*4,y);ctx.stroke();
  }
  ctx.restore();
  ctx.save();ctx.globalAlpha=.26;oval(119,171,63,5,"#02050a");ctx.restore();

  ctx.save();ctx.translate(0,bob);
  const head: Point=[144,44], shoulder:Point=[133,72], hip:Point=[118,110];
  const leg=(p:number,far:boolean)=>{
    const swing=Math.sin(p),lift=Math.max(0,Math.cos(p));
    const knee:Point=[hip[0]+swing*36,hip[1]+24-lift*12];
    const foot:Point=[knee[0]+swing*12-17*(1-lift),knee[1]+30-lift*22];
    const color=far?"#131c29":"#263244",edge=far?"#46566c":"#8191a4";
    limb([hip,knee],17,color,edge);limb([knee,foot],12,color,edge);
    const tip:Point=[foot[0]+13,foot[1]+1];
    limb([foot,tip],9,"#111923",edge);
    // Shin wrap and ankle cuff
    const mx=knee[0]+(foot[0]-knee[0])*.68,my=knee[1]+(foot[1]-knee[1])*.68;
    limb([[mx-4,my-2],[mx+4,my+2]],2,"#5f7083","#5f7083");
  };
  const arm=(p:number,far:boolean)=>{
    const swing=Math.sin(p);
    const elbow:Point=[shoulder[0]-swing*31-5,shoulder[1]+15];
    const hand:Point=[elbow[0]+20,elbow[1]-17-Math.max(0,-swing)*9];
    const color=far?"#131c29":"#263244",edge=far?"#46566c":"#8191a4";
    limb([shoulder,elbow],12,color,edge);limb([elbow,hand],10,color,edge);
    oval(hand[0]+2,hand[1],6,5,"#101722",edge);
  };
  // Far limbs behind the body.
  leg(phase+Math.PI,true);arm(phase+Math.PI,true);
  // Flowing red headband: two ribbons respond to the pace.
  shape([[126,41],[112,39],[82,46+Math.sin(phase+.2)*7],[53,39+Math.sin(phase-.7)*9],[63,48+Math.sin(phase-.7)*9],[88,56+Math.sin(phase+.2)*7],[128,47]],"#b92344","#ff6c70",.7);
  shape([[126,48],[108,50],[84,63+Math.sin(phase-1)*6],[67,64+Math.sin(phase-2)*6],[82,70+Math.sin(phase-2)*6],[110,56],[130,52]],"#7f1d35");
  // Tunic, forward-leaning with subtle fabric folds.
  shape([[123,61],[146,68],[142,86],[132,105],[130,115],[105,112],[111,86],[116,73]],"#202b3a","#8292a8",1.4);
  shape([[123,63],[133,80],[145,68],[136,91],[117,110],[109,108],[118,78]],"#141d29");
  limb([[121,73],[132,87],[124,101]],1.3,"#697a8d","#697a8d");
  shape([[108,102],[133,103],[131,112],[104,111]],"#ba2b46","#f7656d",1);
  shape([[126,109],[133,115],[125,129],[120,114]],"#9c263f");
  // Head/hood and facial mask with a narrow eye slit.
  oval(head[0],head[1],22,21,"#1d2837","#9aa9bc");
  shape([[125,36],[135,27],[153,29],[166,40],[164,53],[155,60],[132,61],[123,50]],"#192330");
  shape([[126,38],[137,36],[161,42],[160,48],[143,46],[126,45]],"#a72a45","#ea5c65",.8);
  shape([[139,42],[162,44],[161,51],[141,48]],"#b9c6d2");
  shape([[148,44],[158,46],[154,48],[148,47]],"#182330");
  shape([[134,48],[163,51],[159,60],[147,65],[132,60]],"#0c141e","#6c7d92",.8);
  // Near limbs finish on top to keep the silhouette legible.
  leg(phase,false);arm(phase,false);
  ctx.restore();
}

export function NinjaNightTransition() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas=canvasRef.current;
    if(!canvas)return;
    const ctx=canvas.getContext("2d");
    if(!ctx)return;
    const scale=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(240*scale);canvas.height=Math.round(190*scale);
    ctx.setTransform(scale,0,0,scale,0,0);
    const start=performance.now();
    let frame=0;
    const draw=(now:number)=>{
      const elapsed=now-start;
      drawNinjaRunner(ctx,elapsed);
      if(elapsed<NIGHT_TRANSITION_MS)frame=requestAnimationFrame(draw);
    };
    draw(start);
    return ()=>cancelAnimationFrame(frame);
  },[]);
  if(typeof document==="undefined")return null;
  return createPortal(
    <div className="df-night-transition" aria-hidden="true">
      <style>{`
        .df-night-transition { position:fixed; inset:0; overflow:hidden; z-index:2147483000; pointer-events:none; isolation:isolate; }
        .df-night-shadow { position:absolute; inset:0 auto 0 0; width:120%; will-change:transform,opacity; background:linear-gradient(90deg,#080d16 0%,#0a101a 82%,#111e2b 91%,rgba(13,22,32,0) 100%); animation:df-night-sweep ${NIGHT_TRANSITION_MS}ms cubic-bezier(.42,0,.58,1) both; }
        .df-night-shadow::after { content:""; position:absolute; inset:0; background:radial-gradient(ellipse at 75% 50%,rgba(99,126,155,.12),transparent 45%); }
        .df-ninja-runner { position:absolute; left:0; top:49%; width:clamp(160px,19vw,300px); height:auto; transform:translate3d(-110%,-50%,0); will-change:transform,opacity; filter:drop-shadow(0 4px 9px rgba(0,0,0,.6)); animation:df-ninja-cross ${NIGHT_TRANSITION_MS}ms linear both; }
        @keyframes df-night-sweep { 0% { transform:translate3d(-100%,0,0); opacity:1; } 73% { transform:translate3d(0%,0,0); opacity:1; } 80% { transform:translate3d(0%,0,0); opacity:1; } 100% { transform:translate3d(0%,0,0); opacity:0; } }
        @keyframes df-ninja-cross { 0% { transform:translate3d(-110%,-50%,0); opacity:1; } 78% { transform:translate3d(calc(100vw + 30px),-50%,0); opacity:1; } 100% { transform:translate3d(calc(100vw + 100px),-50%,0); opacity:0; } }
        @media(prefers-reduced-motion:reduce){ .df-night-transition { display:none; } }
      `}</style>
      <div className="df-night-shadow" />
      <canvas className="df-ninja-runner" ref={canvasRef} />
    </div>,document.body
  );
}
