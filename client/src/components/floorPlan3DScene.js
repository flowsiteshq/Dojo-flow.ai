// Geometry and canvas renderer for the existing class floor plan. Coordinates are feet.
export const DEFAULT_CAMERA = { yaw: -0.58, pitch: 0.69, zoom: 1 };
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export function buildStations(bags, total, width, clearance, length) {
  const columns = Math.max(1, Math.floor(width / (3 + clearance)));
  return bags.slice(0, total).map((bag, index) => {
    const left = (index % columns) * (3 + clearance) + clearance;
    const top = Math.floor(index / columns) * (8 + clearance) + clearance;
    return { number: bag.bag_number, left, top, x: left + 1.5, z: top + 4,
      outside: left + 3 > width || top + 8 > length };
  });
}

export function renderFloorPlan3D(canvas, { width, length, stations, assignments, camera, walls, surface, labels }) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W || !H) return [];
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(W*dpr) || canvas.height !== Math.round(H*dpr)) {
    canvas.width = Math.round(W*dpr); canvas.height = Math.round(H*dpr);
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const bg=ctx.createLinearGradient(0,0,0,H);
  bg.addColorStop(0,'#243344'); bg.addColorStop(1,'#101721');
  ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
  const cy=Math.cos(camera.yaw),sy=Math.sin(camera.yaw),cp=Math.cos(camera.pitch),sp=Math.sin(camera.pitch);
  const extent=Math.hypot(width,length), distance=extent*2.1+12;
  const rawProject=([x,y,z])=>{
    x-=width/2; z-=length/2;
    const u=x*cy-z*sy,v=x*sy+z*cy,depth=v*cp+y*sp;
    const perspective=distance/Math.max(distance*.4,distance-depth);
    return [u*perspective,(v*sp-y*cp)*perspective,depth];
  };
  const bounds=[];
  for(const x of [0,width])for(const z of [0,length])for(const y of [-.52,walls?10:5.9])bounds.push(rawProject([x,y,z]));
  const minX=Math.min(...bounds.map(p=>p[0])), maxX=Math.max(...bounds.map(p=>p[0]));
  const minY=Math.min(...bounds.map(p=>p[1])), maxY=Math.max(...bounds.map(p=>p[1]));
  const scale=Math.min((W-32)/Math.max(1,maxX-minX),(H-46)/Math.max(1,maxY-minY))*camera.zoom;
  const project=p=>{const [x,y,d]=rawProject(p);return [W/2+(x-(minX+maxX)/2)*scale,(H-12)/2+(y-(minY+maxY)/2)*scale,d]};
  const faces=[];
  function polygon(points,fill,stroke=null,layer=0) {
    const p=points.map(project);
    faces.push({p,fill,stroke,layer,depth:p.reduce((s,a)=>s+a[2],0)/p.length});
  }
  const shade=(hex,k)=>{
    const n=parseInt(hex.slice(1),16);
    return 'rgb('+[n>>16,(n>>8)&255,n&255].map(v=>Math.round(clamp(v*k,0,255))).join(',')+')';
  };
  function box(x,y,z,w,h,d,c,layer=2) {
    polygon([[x,y+h,z],[x+w,y+h,z],[x+w,y+h,z+d],[x,y+h,z+d]],shade(c,1.12),null,layer);
    const side=sy>=0?x+w:x;
    polygon([[side,y,z],[side,y,z+d],[side,y+h,z+d],[side,y+h,z]],shade(c,.75),null,layer);
    const front=cy>=0?z+d:z;
    polygon([[x,y,front],[x+w,y,front],[x+w,y+h,front],[x,y+h,front]],shade(c,.88),null,layer);
  }
  function ring(x,y,z,r,n=24) {return Array.from({length:n},(_,i)=>[x+Math.cos(i*2*Math.PI/n)*r,y,z+Math.sin(i*2*Math.PI/n)*r])}
  function tapered(x,z,y0,y1,r0,r1,color,layer=2){
    const a=ring(x,y0,z,r0),b=ring(x,y1,z,r1);
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length, mid=(i+.5)*2*Math.PI/a.length;
      if(Math.sin(mid+camera.yaw)<-.02)continue;
      const light=.67+.43*Math.max(0,Math.cos(mid-2.25))+.13*Math.max(0,Math.sin(mid+camera.yaw));
      polygon([a[i],a[j],b[j],b[i]],shade(color,light),null,layer);
    }
    polygon(b,shade(color,1.12),null,layer);
  }
  // Floor slab and modular tiles; cap tile density for large rooms.
  box(0,-.52,0,width,.52,length,'#596575',0);
  const tile=Math.max(3,Math.ceil(Math.max(width,length)/36));
  for(let x=0;x<width;x+=tile)for(let z=0;z<length;z+=tile){
    const w=Math.min(tile,width-x),d=Math.min(tile,length-z);
    const border=x===0||z===0||x+w>=width||z+d>=length;
    const color=surface==='wood' ? shade('#b99770',.91+((Math.round(x/tile)+Math.round(z/tile))%3)*.045) :
      border?'#8f3540':((Math.round(x/tile)+Math.round(z/tile))%2?'#344c64':'#3b536b');
    polygon([[x,.012,z],[x+w,.012,z],[x+w,.012,z+d],[x,.012,z+d]],color,'#10192366',1);
  }
  // Only draw the two far walls; the near sides stay cut away as the camera orbits.
  if(walls){
    const wallH=10, wallColor='#8c99a5', panel='#313f50';
    const back=cy>=0?0:length, side=sy>=0?0:width;
    box(0,0,back-(cy>=0?.22:0),width,wallH,.22,wallColor,1.5);
    box(side-(sy>=0?.22:0),0,0,.22,wallH,length,wallColor,1.5);
    const bz=back+(cy>=0?.025:-.025), sx=side+(sy>=0?.025:-.025);
    polygon([[0,.15,bz],[width,.15,bz],[width,3.1,bz],[0,3.1,bz]],panel,null,1.6);
    polygon([[sx,.15,0],[sx,.15,length],[sx,3.1,length],[sx,3.1,0]],panel,null,1.6);
    // Decorative upper acoustic panels, not architectural measurements.
    for(let x=1.5;x<width-2;x+=7){
      const end=Math.min(width-1,x+5.5);
      polygon([[x,4.25,bz],[end,4.25,bz],[end,8.3,bz],[x,8.3,bz]],'#b8c5cb','#71808e',1.6);
      polygon([[x+.15,7.85,bz],[end-.15,7.85,bz],[end-.15,8.15,bz],[x+.15,8.15,bz]],'#e1e5df',null,1.7);
    }
  }
  const counts=new Map();
  assignments.forEach(a=>counts.set(a.bag_number,(counts.get(a.bag_number)||0)+1));
  const visible=stations.filter(s=>!s.outside);
  // Contact shadows and marked training-station footprint.
  for(const s of visible){
    polygon([[s.left,.025,s.top],[s.left+3,.025,s.top],[s.left+3,.025,s.top+8],[s.left,.025,s.top+8]],
      counts.has(s.number)?'#24c6a921':'#ffffff09',counts.has(s.number)?'#64e3b5a0':'#e6efff44',1);
    const shadow=ring(s.x,.035,s.z,.98).map(([x,y,z])=>[x+.18,y,z+.17]);
    polygon(shadow,'#0a111b77',null,1);
  }
  for(const s of visible){
    const {x,z}=s;
    // Freestanding training bag: illustrative 2 ft base and 5.7 ft height.
    tapered(x,z,.04,.16,1.03,1.03,'#252c36');
    tapered(x,z,.16,.64,1.03,.85,'#323943');
    tapered(x,z,.64,.79,.85,.48,'#252d38');
    tapered(x,z,.79,1.7,.20,.20,'#242c35');
    const color=counts.has(s.number)?'#a83c42':'#8d303b';
    tapered(x,z,1.65,1.86,.49,.64,'#333b46');
    tapered(x,z,1.86,5.47,.64,.64,color);
    tapered(x,z,5.47,5.7,.64,.48,'#333b46');
    tapered(x,z,1.98,2.05,.645,.645,'#c4c9cf');
  }
  faces.sort((a,b)=>a.layer-b.layer||a.depth-b.depth);
  for(const f of faces){
    ctx.beginPath();f.p.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();
    ctx.fillStyle=f.fill;ctx.fill();
    if(f.stroke){ctx.strokeStyle=f.stroke;ctx.lineWidth=.65;ctx.stroke()}
  }
  const hits=visible.map(s=>{const [x,y,depth]=project([s.x,5.9,s.z]);return {x,y,depth,number:s.number,count:counts.get(s.number)||0}}).sort((a,b)=>a.depth-b.depth);
  if(labels)for(const h of hits){
    const text=String(h.number)+(h.count?' · '+h.count:'');
    ctx.font='600 11px system-ui';const tw=ctx.measureText(text).width+14;
    ctx.fillStyle=h.count?'#08785f':'#17212ede';
    ctx.beginPath();ctx.roundRect(h.x-tw/2,h.y-13,tw,20,5);ctx.fill();
    ctx.fillStyle='#f1f5f9';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,h.x,h.y-3);
  }
  ctx.textAlign='left';ctx.textBaseline='alphabetic';
  ctx.fillStyle='#b7c5d5';ctx.font='11px system-ui';
  ctx.fillText(width+' ft × '+length+' ft  ·  '+visible.length+' stations',14,H-14);
  return hits;
}
