import { useEffect, useRef, useState } from "react";

export const SAMURAI_STORM_IMAGE = "/environments/samurai-storm.webp";
const STRIKE_DURATION = 1450;

// One soft light pulse, never a strobe. The first reveal occurs within a few
// seconds; subsequent strikes are deliberately irregular and well separated.
export function stormLightAt(elapsed: number): number {
  if (elapsed < 0 || elapsed >= STRIKE_DURATION) return 0;
  if (elapsed < 300) return (1 - Math.cos((elapsed / 300) * Math.PI)) / 2;
  return (1 + Math.cos(((elapsed - 300) / (STRIKE_DURATION - 300)) * Math.PI)) / 2;
}

type Drop = { x: number; y: number; velocity: number; length: number; alpha: number; width: number };
type Splash = { x: number; y: number; age: number; maxAge: number; spread: number };

export function SamuraiStorm() {
  const layerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const layer = layerRef.current;
    const canvas = canvasRef.current;
    if (!layer || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let width = 0, height = 0, scale = 1, frame = 0, drops: Drop[] = [], splashes: Splash[] = [];
    let sceneTime = 0, last = performance.now(), previousDraw = last;
    let nextStrike = 2700, strikeStart = -10000, splashBudget = 0;
    let alive = true;

    const rand = (min: number, max: number) => min + Math.random() * (max - min);
    const spawnDrop = (fromTop = false): Drop => ({
      x: rand(-60, width + 100),
      y: fromTop ? rand(-140, -12) : rand(-80, height),
      velocity: rand(410, 960),
      length: rand(14, 44),
      alpha: rand(.07, .25),
      width: rand(.65, 1.5),
    });

    const resize = () => {
      width = Math.max(1, layer.clientWidth);
      height = Math.max(1, layer.clientHeight);
      scale = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width*scale);
      canvas.height = Math.round(height*scale);
      ctx.setTransform(scale,0,0,scale,0,0);
      const count = Math.min(190, Math.max(50, Math.round(width*height/6900)));
      drops = Array.from({length:count}, () => spawnDrop());
      splashes = [];
    };

    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(layer);
    window.addEventListener("resize",resize);
    resize();

    const draw = (now:number) => {
      if (!alive) return;
      frame = requestAnimationFrame(draw);
      if (document.hidden) { last=now; previousDraw=now; return; }
      if (now-previousDraw < 1000/30) return;
      const dt = Math.min(.06, Math.max(0,(now-last)/1000));
      last=now; previousDraw=now; sceneTime+=dt*1000;
      if (sceneTime >= nextStrike) {
        strikeStart=sceneTime;
        nextStrike=sceneTime+rand(10500,19000);
      }
      const light=stormLightAt(sceneTime-strikeStart);
      // Local illumination, not a full-screen white flash.
      layer.style.setProperty("--df-storm-brightness", String(.68 + .54*light));
      layer.style.setProperty("--df-storm-glow", String(.12*light));
      ctx.clearRect(0,0,width,height);
      ctx.lineCap="round";

      // Slanted rain at several depths, falling continuously across the helmet.
      for (let i=0;i<drops.length;i++) {
        const d=drops[i];
        const wind=-.15*d.velocity;
        d.x+=wind*dt; d.y+=d.velocity*dt;
        if(d.y>height+60 || d.x < -80){drops[i]=spawnDrop(true);continue;}
        ctx.beginPath();
        ctx.moveTo(d.x,d.y);
        ctx.lineTo(d.x+ d.length*.15,d.y-d.length);
        ctx.lineWidth=d.width;
        ctx.strokeStyle=`rgba(157,190,216,${Math.min(.55,d.alpha*(1+light*.75))})`;
        ctx.stroke();
      }
      // Water hitting the visible right-hand plinth, with small fading ripples.
      splashBudget+=dt*11;
      while(splashBudget>=1){
        splashBudget--;
        splashes.push({x:rand(width*.56,width*.99),y:rand(height*.83,height*.96),age:0,maxAge:rand(.26,.55),spread:rand(5,15)});
      }
      splashes=splashes.filter(s=>s.age<s.maxAge);
      for(const p of splashes){
        p.age+=dt;
        const t=p.age/p.maxAge;
        ctx.beginPath();
        ctx.ellipse(p.x,p.y,Math.max(.5,p.spread*t),Math.max(.35,p.spread*t*.20),0,0,Math.PI*2);
        ctx.lineWidth=.8;
        ctx.strokeStyle=`rgba(175,208,224,${Math.max(0,(1-t)*(.15+light*.18))})`;
        ctx.stroke();
      }
    };
    frame=requestAnimationFrame(draw);
    const resume=()=>{last=performance.now();previousDraw=last;};
    document.addEventListener("visibilitychange",resume);
    return () => {
      alive=false;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize",resize);
      document.removeEventListener("visibilitychange",resume);
      layer.style.removeProperty("--df-storm-brightness");
      layer.style.removeProperty("--df-storm-glow");
      ctx.clearRect(0,0,width,height);
    };
  },[reduced]);

  return (
    <div ref={layerRef} aria-hidden="true" className="df-samurai-storm" style={{position:"absolute",inset:0,overflow:"hidden",pointerEvents:"none",background:"#07101a"}}>
      <img src={SAMURAI_STORM_IMAGE} alt="" draggable={false} style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"cover",objectPosition:"right center",filter:reduced?"brightness(.75)":"brightness(var(--df-storm-brightness,.68))",pointerEvents:"none"}} />
      <div style={{position:"absolute",inset:0,background:"radial-gradient(ellipse at 83% 27%,rgba(182,212,245,.9),transparent 53%)",opacity:"var(--df-storm-glow,0)",pointerEvents:"none"}}/>
      {!reduced&&<canvas ref={canvasRef} style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none"}}/>}
      {/* Separate, static readability veil; lightning never flashes the controls. */}
      <div style={{position:"absolute",inset:0,background:"linear-gradient(90deg,rgba(3,7,13,.68) 0%,rgba(3,7,13,.40) 43%,rgba(3,7,13,.10) 100%), linear-gradient(0deg,rgba(3,7,13,.62),transparent 36%,transparent 85%,rgba(3,7,13,.18))",pointerEvents:"none"}}/>
    </div>
  );
}
