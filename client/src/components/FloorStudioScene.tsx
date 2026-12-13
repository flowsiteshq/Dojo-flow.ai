import {useEffect,useRef,useState} from "react";
import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {Box,RotateCcw} from "lucide-react";
import {reviewLayout,profileFor,positioned} from "./floorWorkspaceModel";
import {fromWorld,toWorld,roomDimensions,type StudioDraft,type Tool,type View} from "./floorStudioModel";

type Theme="light"|"dark"|"cinematic";
type Props={draft:StudioDraft;theme:Theme;view:View;tool:Tool;selectedId:number|null;clearance:boolean;resetKey:number;zoomCommand?:{count:number;direction:number};onSelect:(id:number|null)=>void;onMoveStart:()=>void;onMove:(id:number,x:number,y:number)=>void;onMoveEnd:(cancel?:boolean)=>void;onPlace:(x:number,y:number)=>void;onMeasure:(length:number|null)=>void;onReady?:(ready:boolean)=>void};
type Engine={scene:THREE.Scene;renderer:THREE.WebGLRenderer;camera:THREE.OrthographicCamera;controls:OrbitControls;architecture:THREE.Group;stations:THREE.Group;measure:THREE.Group;spotMeshes:Map<number,THREE.Group>;spotSignature?:string;dirty:boolean;width:number;length:number;fit:()=>void;render:()=>void};
const colors={light:{background:0xefebe4,wall:0xe0d3c1,wood:0xbf9867,rubber:0xe2e6e2,shadow:0x52473a},dark:{background:0x172129,wall:0x9aa39e,wood:0x8f765a,rubber:0x9ca9af,shadow:0x1a2631},cinematic:{background:0x261d17,wall:0xc6b49d,wood:0x956642,rubber:0xb3a99e,shadow:0x322016}};
function disposeGroup(group:THREE.Group){
 const materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();
 group.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.geometry)mesh.geometry.dispose();if(mesh.material){for(const material of (Array.isArray(mesh.material)?mesh.material:[mesh.material]))materials.add(material);}});
 for(const m of materials){for(const value of Object.values(m))if(value instanceof THREE.Texture)textures.add(value);m.dispose();}
 for(const t of textures)t.dispose();group.clear();
}
function procedural(kind:"wood"|"rubber"|"plaster",repeatX=1,repeatY=1){
 const canvas=document.createElement("canvas");canvas.width=canvas.height=256;const ctx=canvas.getContext("2d")!;
 let seed=143;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 ctx.fillStyle=kind==="wood"?"#c5a273":kind==="rubber"?"#505552":"#d7cbbb";ctx.fillRect(0,0,256,256);
 const im=ctx.getImageData(0,0,256,256);for(let i=0;i<im.data.length;i+=4){const noise=(rnd()-.5)*(kind==="rubber"?18:10);for(let k=0;k<3;k++)im.data[i+k]+=noise;}ctx.putImageData(im,0,0);
 if(kind==="wood"){for(let i=0;i<220;i++){ctx.fillStyle=rnd()>.5?"#553b2320":"#fff3cf2a";ctx.fillRect(0,rnd()*256,256,Math.max(.25,rnd()*1.1));}for(let y=0;y<256;y+=64){ctx.fillStyle="#775a3d55";ctx.fillRect(0,y,256,1);}}
 if(kind==="rubber"){ctx.strokeStyle="#2028265e";ctx.lineWidth=1.5;ctx.strokeRect(1,1,254,254);ctx.strokeStyle="#7a807a40";ctx.strokeRect(3,3,250,250);}
 const t=new THREE.CanvasTexture(canvas);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeatX,repeatY);t.colorSpace=THREE.SRGBColorSpace;return t;
}
function box(parent:THREE.Group,w:number,h:number,d:number,x:number,y:number,z:number,material:THREE.Material,shadow=true){
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.castShadow=shadow;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function plane(parent:THREE.Group,w:number,l:number,y:number,m:THREE.Material){const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,l),m);mesh.rotation.x=-Math.PI/2;mesh.position.y=y;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function buildRoom(engine:Engine,draft:StudioDraft,theme:Theme,view:View){
 const group=engine.architecture;disposeGroup(group);const {width:W,length:L}=roomDimensions(draft),p=colors[theme];engine.width=W;engine.length=L;
 engine.scene.background=new THREE.Color(p.background);
 const wood=new THREE.MeshStandardMaterial({map:procedural("wood",Math.max(1,W/5),Math.max(1,L/4)),color:0xffffff,roughness:.72});
 const darkWood=new THREE.MeshStandardMaterial({color:p.wood,roughness:.64});
 const floorMat=new THREE.MeshStandardMaterial({map:procedural("rubber",Math.max(1,(W-1.4)/2),Math.max(1,(L-1.4)/2)),color:p.rubber,roughness:.91});
 const edge=new THREE.MeshStandardMaterial({color:0x42433e,roughness:.67});
 box(group,W+.25,.33,L+.25,0,-.19,0,edge);
 plane(group,W,L,-.008,wood);
 plane(group,Math.max(.2,W-1.1),Math.max(.2,L-1.1),.012,floorMat);
 // The architectural shell is illustrative; the measured floor and stations remain geometrically accurate.
 if(view==="3d"){
  const height=Math.min(8.25,Math.max(4,Math.min(W,L)*.32)),thick=.28;
  const plaster=new THREE.MeshStandardMaterial({map:procedural("plaster",Math.max(1,W/8),1),color:p.wall,roughness:.9});
  const frame=new THREE.MeshStandardMaterial({color:0x383c3b,roughness:.58});
  box(group,W,height,thick,0,height/2,-L/2,plaster);
  box(group,W+.3,.15,.38,0,height+.07,-L/2,frame);
  box(group,W,.25,.36,0,.15,-L/2,darkWood);
  // Rear vertical timber accents and warm architectural sconces.
  const panels=[-W*.30,W*.30];for(const at of panels){
   const panelWidth=Math.min(3.5,W*.16);
   box(group,panelWidth,height-.2,.10,at,height/2,-L/2+.19,darkWood);
   const slat=new THREE.MeshStandardMaterial({color:0x9d7047,roughness:.72});
   for(let x=-panelWidth/2+.12;x<panelWidth/2;x+=.24)box(group,.12,height-.25,.10,at+x,height/2,-L/2+.27,slat,false);
   const glow=new THREE.MeshStandardMaterial({color:0xffd1a0,emissive:0xffb76a,emissiveIntensity:.7,roughness:.45});
   box(group,.45,1.35,.20,at,height*.66,-L/2+.43,glow,false);
  }
  // Right cutaway wall with a run of fixed architectural windows.
  const low=2.0,top=height-1.15,windowDepth=.18;
  box(group,thick,low,L,W/2,low/2,0,plaster);
  box(group,thick,height-top,L,W/2,top+(height-top)/2,0,plaster);
  box(group,.38,.16,L+.3,W/2,height+.08,0,frame);
  const bays=Math.max(2,Math.min(7,Math.round(L/7))),cell=L/bays;
  const glass=new THREE.MeshStandardMaterial({color:0xb8c6bb,transparent:true,opacity:.24,roughness:.18,metalness:.1,depthWrite:false});
  for(let i=0;i<bays;i++){
   const z=-L/2+cell*(i+.5);
   box(group,.13,top-low,Math.max(.2,cell-.24),W/2,(top+low)/2,z,glass,false);
   box(group,.16,.13,Math.max(.2,cell-.1),W/2,low+.06,z,frame,false);
   box(group,.16,.13,Math.max(.2,cell-.1),W/2,top-.06,z,frame,false);
   box(group,.16,.09,Math.max(.2,cell-.1),W/2,(top+low)/2,z,frame,false);
   box(group,.17,top-low,.12,W/2,(top+low)/2,z,frame,false);
   box(group,.35,height,.20,W/2,height/2,z-cell/2,frame);
  }
  box(group,.35,height,.20,W/2,height/2,L/2,frame);
 }
 const front=new THREE.MeshStandardMaterial({color:theme==="cinematic"?0xca925d:0x839d89,roughness:.85});
 box(group,W,.028,.12,0,.026,-L/2+.56,front,false);
 // Under the model: subtle ground plane for contact shadows.
 const groundM=new THREE.ShadowMaterial({opacity:.16});const ground=plane(group,W*4,L*4,-.365,groundM);ground.receiveShadow=true;
 engine.fit();engine.dirty=true;engine.renderer.shadowMap.needsUpdate=true;
}
function labelTexture(number:number,bad:boolean){
 const canvas=document.createElement("canvas");canvas.width=canvas.height=96;const c=canvas.getContext("2d")!;c.clearRect(0,0,96,96);c.beginPath();c.arc(48,48,40,0,Math.PI*2);c.fillStyle=bad?"#be323b":"#f6f2e8";c.fill();c.lineWidth=5;c.strokeStyle=bad?"#ffc4b8":"#65746a";c.stroke();c.fillStyle=bad?"#fff":"#24332c";c.font="bold 42px system-ui";c.textAlign="center";c.textBaseline="middle";c.fillText(String(number),48,49);const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;return t;
}
function equipmentModel(type:string,rotation:"horizontal"|"vertical",number:number,bad:boolean,chosen:boolean,view:View){
 const g=new THREE.Group();
 const rubber=new THREE.MeshStandardMaterial({color:0x171b1b,roughness:.46,metalness:.03});
 const baseMat=new THREE.MeshStandardMaterial({color:0x202323,roughness:.64});
 if(type==="bag"){
  const points=[new THREE.Vector2(0,0),new THREE.Vector2(.95,0),new THREE.Vector2(1.12,.07),new THREE.Vector2(1.166,.19),new THREE.Vector2(1.16,.52),new THREE.Vector2(1.04,.67),new THREE.Vector2(.82,.71),new THREE.Vector2(0,.71)];
  const base=new THREE.Mesh(new THREE.LatheGeometry(points,40),baseMat);base.castShadow=true;base.receiveShadow=true;g.add(base);
  const body=new THREE.Mesh(new THREE.CapsuleGeometry(.75,3.54,8,32),rubber);body.position.y=3.20;body.castShadow=true;body.receiveShadow=true;g.add(body);
  const seam=new THREE.MeshStandardMaterial({color:0x343939,roughness:.55});for(const y of [1.1,4.9]){const ring=new THREE.Mesh(new THREE.TorusGeometry(.741,.016,8,48),seam);ring.rotation.x=Math.PI/2;ring.position.y=y;g.add(ring);}
  // subtle molded ribs on the base
  for(let i=0;i<12;i++){const a=i*Math.PI/6;const groove=new THREE.Mesh(new THREE.BoxGeometry(.035,.28,.045),rubber);groove.position.set(Math.cos(a)*1.155,.34,Math.sin(a)*1.155);groove.rotation.y=-a;g.add(groove);}
 }else if(type==="mat"){
  const mat=new THREE.MeshStandardMaterial({color:0x466b5c,roughness:.95});box(g,rotation==="horizontal"?5.67:2,.07,rotation==="horizontal"?2:5.67,0,.06,0,mat,false);
 }else{
  const mat=new THREE.MeshStandardMaterial({color:0x9c493d,roughness:.85});box(g,2.5,.045,2.5,0,.038,0,mat,false);
 }
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:labelTexture(number,bad),depthTest:false,depthWrite:false,transparent:true}));
 sprite.position.y=type==="bag"?(view==="2d"?5.8:5.95):.16;sprite.scale.set(.83,.83,.83);sprite.renderOrder=100;g.add(sprite);
 if(chosen){const radius=type==="bag"?1.32:1.6;const ring=new THREE.Mesh(new THREE.RingGeometry(radius,radius+.09,64),new THREE.MeshBasicMaterial({color:0x52f2db,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.06;g.add(ring);
  if(view==="3d"){g.add(new THREE.ArrowHelper(new THREE.Vector3(1,0,0),new THREE.Vector3(0,.1,0),2.7,0xd34b46,.55,.28));g.add(new THREE.ArrowHelper(new THREE.Vector3(0,0,1),new THREE.Vector3(0,.1,0),2.7,0x33aeb8,.55,.28));}
 }
 return g;
}

function buildStations(engine:Engine,props:Props){
 const {width:W,length:L}=roomDimensions(props.draft),review=reviewLayout(props.draft,props.draft.spots),profile=profileFor(props.draft);
 const signature=JSON.stringify([props.draft.spots.map(s=>[s.id,s.spotNumber,s.spotType,positioned(s),review.invalid.has(s.id)]),profile.effectiveStationRadius,props.selectedId,props.clearance,props.draft.matRotation,props.view]);
 if(engine.spotSignature===signature){for(const spot of props.draft.spots.filter(positioned)){const m=engine.spotMeshes.get(spot.id),p=toWorld(spot.positionX,spot.positionY,W,L);if(m)m.position.set(p.x,0,p.z);}engine.dirty=true;engine.renderer.shadowMap.needsUpdate=true;return;}
 engine.spotSignature=signature;disposeGroup(engine.stations);engine.spotMeshes.clear();
 for(const spot of props.draft.spots.filter(positioned)){
  const pos=toWorld(spot.positionX,spot.positionY,W,L),bad=review.invalid.has(spot.id),chosen=spot.id===props.selectedId;
  const g=equipmentModel(spot.spotType,props.draft.matRotation,spot.spotNumber,bad,chosen,props.view);g.position.set(pos.x,0,pos.z);g.userData.spotId=spot.id;
  g.traverse(obj=>{obj.userData.spotId=spot.id;});
  if(props.clearance||chosen||bad){
   const radius=profile.effectiveStationRadius;
   const color=bad?0xe25145:chosen?0x56b8ab:0x5c9b88;
   const area=new THREE.Mesh(new THREE.CircleGeometry(radius,64),new THREE.MeshBasicMaterial({color,transparent:true,opacity:bad ? .16 : .08,depthWrite:false,side:THREE.DoubleSide}));area.rotation.x=-Math.PI/2;area.position.y=.031;area.userData.noSelect=true;g.add(area);
   const outline=new THREE.Mesh(new THREE.RingGeometry(Math.max(.01,radius-.035),radius+.035,64),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide}));outline.rotation.x=-Math.PI/2;outline.position.y=.042;outline.userData.noSelect=true;g.add(outline);
  }
  engine.stations.add(g);engine.spotMeshes.set(spot.id,g);
 }
 engine.dirty=true;engine.renderer.shadowMap.needsUpdate=true;
}
export default function FloorStudioScene(props:Props){
 const container=useRef<HTMLDivElement>(null),engineRef=useRef<Engine|null>(null),latest=useRef(props);latest.current=props;
 const [unavailable,setUnavailable]=useState(false),[ready,setReady]=useState(false);
 const drag=useRef<{id:number;offsetX:number;offsetZ:number;startX:number;startY:number;changed:boolean}|null>(null),measurePoints=useRef<THREE.Vector3[]>([]);
 useEffect(()=>{
  const host=container.current;if(!host)return;
  let renderer:THREE.WebGLRenderer;
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"high-performance"});}catch{setUnavailable(true);latest.current.onReady?.(false);return;}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.20;
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-20,20,20,-20,.1,2500);
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.12;controls.enablePan=true;controls.zoomSpeed=.8;controls.minZoom=.35;controls.maxZoom=12;controls.maxPolarAngle=Math.PI/2-.08;controls.target.set(0,0,0);
  const hemi=new THREE.HemisphereLight(0xfff4e4,0x6a7273,2.4);scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xffe0b5,3.3);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.025;sun.shadow.bias=-.0001;sun.shadow.radius=3;scene.add(sun);scene.add(sun.target);
  const fill=new THREE.DirectionalLight(0xdce7ff,1.05);fill.position.set(-40,24,35);scene.add(fill);
  const architecture=new THREE.Group(),stations=new THREE.Group(),measure=new THREE.Group();scene.add(architecture,stations,measure);
  host.appendChild(renderer.domElement);renderer.domElement.className="fs-webgl";renderer.domElement.setAttribute("aria-label","Interactive 3D room editor");renderer.domElement.tabIndex=0;
  let frame=0,active=true;
  const fit=()=>{
   const rect=host.getBoundingClientRect(),aspect=Math.max(.25,rect.width/Math.max(1,rect.height)),d=roomDimensions(latest.current.draft);
   const diag=Math.hypot(d.width,d.length),top=latest.current.view==="2d";
   const v=top?Math.max(d.length*1.23,d.width/aspect*1.23):Math.max(diag*.91,diag/aspect*1.16);
   camera.left=-v*aspect/2;camera.right=v*aspect/2;camera.top=v/2;camera.bottom=-v/2;camera.zoom=1;
   controls.target.set(0,top?0:3.6,0);
   if(top){controls.enableRotate=false;controls.minPolarAngle=0;controls.maxPolarAngle=.001;camera.position.set(0,diag*1.8,.001);}
   else{controls.enableRotate=true;controls.minPolarAngle=.25;controls.maxPolarAngle=Math.PI/2-.08;camera.position.set(-d.width*.88,diag*.78,d.length*1.02);}
   camera.lookAt(controls.target);camera.updateProjectionMatrix();controls.update();
   sun.position.set(d.width*.72,diag*.85,-d.length*.2);sun.target.position.set(0,0,0);const r=diag*.72;
   Object.assign(sun.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:.1,far:diag*3});sun.shadow.camera.updateProjectionMatrix();
  };
  const resize=()=>{const rect=host.getBoundingClientRect();if(rect.width<2||rect.height<2)return;renderer.setSize(rect.width,rect.height,false);fit();if(engineRef.current)engineRef.current.dirty=true;};
  const engine:Engine={scene,camera,renderer,controls,architecture,stations,measure,spotMeshes:new Map(),dirty:true,width:30,length:40,fit,render:()=>renderer.render(scene,camera)};engineRef.current=engine;
  const ray=new THREE.Raycaster(),pointer=new THREE.Vector2(),ground=new THREE.Plane(new THREE.Vector3(0,1,0),0);
  const rayFor=(e:PointerEvent)=>{const b=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1);ray.setFromCamera(pointer,camera);};
  const groundPoint=()=>{const p=new THREE.Vector3();return ray.ray.intersectPlane(ground,p)?p:null;};
  const intersects=()=>ray.intersectObjects(stations.children,true).find(hit=>!hit.object.userData.noSelect&&typeof hit.object.userData.spotId==="number");
  const stop=(e:PointerEvent)=>{e.preventDefault();e.stopImmediatePropagation();};
  const down=(e:PointerEvent)=>{
   if(e.button!==0||latest.current.tool==="orbit")return;rayFor(e);const hit=intersects(),pt=groundPoint(),P=latest.current,{width:W,length:L}=roomDimensions(P.draft);
   if(P.tool==="measure"&&pt){stop(e);if(measurePoints.current.length>=2){measurePoints.current=[];disposeGroup(measure);P.onMeasure(null);}
    measurePoints.current.push(pt.clone());const mark=new THREE.Mesh(new THREE.SphereGeometry(.12,12,10),new THREE.MeshBasicMaterial({color:0xffb34f}));mark.position.copy(pt).y=.15;measure.add(mark);engine.dirty=true;
    if(measurePoints.current.length===2){const [a,b]=measurePoints.current;const geo=new THREE.BufferGeometry().setFromPoints([a.clone().setY(.15),b.clone().setY(.15)]);measure.add(new THREE.Line(geo,new THREE.LineBasicMaterial({color:0xffab3e})));engine.dirty=true;P.onMeasure(a.distanceTo(b));}return;}
   if(P.tool==="equipment"&&pt){stop(e);const q=fromWorld(pt.x,pt.z,W,L);if(q.x>=0&&q.x<=100&&q.y>=0&&q.y<=100)P.onPlace(q.x,q.y);return;}
   if(hit&&pt){stop(e);const id=hit.object.userData.spotId as number,mesh=engine.spotMeshes.get(id);if(!mesh)return;P.onSelect(id);P.onMoveStart();drag.current={id,offsetX:pt.x-mesh.position.x,offsetZ:pt.z-mesh.position.z,startX:e.clientX,startY:e.clientY,changed:false};controls.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);return;}
   if(P.tool==="select")P.onSelect(null);
  };
  const move=(e:PointerEvent)=>{const d=drag.current;if(!d)return;stop(e);if(!d.changed&&Math.hypot(e.clientX-d.startX,e.clientY-d.startY)<3)return;d.changed=true;rayFor(e);const pt=groundPoint();if(!pt)return;const P=latest.current,{width:W,length:L}=roomDimensions(P.draft),q=fromWorld(pt.x-d.offsetX,pt.z-d.offsetZ,W,L);P.onMove(d.id,Math.max(0,Math.min(100,q.x)),Math.max(0,Math.min(100,q.y)));};
  const up=(e:PointerEvent)=>{if(!drag.current)return;stop(e);drag.current=null;controls.enabled=true;latest.current.onMoveEnd(e.type==="pointercancel");};
  renderer.domElement.addEventListener("pointerdown",down,true);renderer.domElement.addEventListener("pointermove",move,true);renderer.domElement.addEventListener("pointerup",up,true);renderer.domElement.addEventListener("pointercancel",up,true);
  const lost=(e:Event)=>{e.preventDefault();setUnavailable(true);latest.current.onReady?.(false);};renderer.domElement.addEventListener("webglcontextlost",lost);
  const observer=new ResizeObserver(resize);observer.observe(host);resize();buildRoom(engine,latest.current.draft,latest.current.theme,latest.current.view);buildStations(engine,latest.current);
  const animate=()=>{if(!active)return;frame=requestAnimationFrame(animate);const changed=controls.update();if(!document.hidden&&(engine.dirty||changed)){engine.render();engine.dirty=false;}};animate();setReady(true);latest.current.onReady?.(true);
  return()=>{active=false;cancelAnimationFrame(frame);observer.disconnect();renderer.domElement.removeEventListener("pointerdown",down,true);renderer.domElement.removeEventListener("pointermove",move,true);renderer.domElement.removeEventListener("pointerup",up,true);renderer.domElement.removeEventListener("pointercancel",up,true);renderer.domElement.removeEventListener("webglcontextlost",lost);controls.dispose();disposeGroup(architecture);disposeGroup(stations);disposeGroup(measure);renderer.dispose();renderer.domElement.remove();engineRef.current=null;};
 },[]);
 useEffect(()=>{const e=engineRef.current;if(e)buildRoom(e,props.draft,props.theme,props.view);},[props.draft.widthFeet,props.draft.lengthFeet,props.theme,props.view]);
 useEffect(()=>{const e=engineRef.current;if(e){e.fit();e.dirty=true;}},[props.resetKey]);
 useEffect(()=>{const e=engineRef.current;if(e&&props.zoomCommand){e.camera.zoom=Math.max(.35,Math.min(12,e.camera.zoom*(props.zoomCommand.direction>0?1.2:.833)));e.camera.updateProjectionMatrix();e.dirty=true;}},[props.zoomCommand]);
 useEffect(()=>{const e=engineRef.current;if(e)buildStations(e,props);},[props.draft.spots,props.draft.widthFeet,props.draft.lengthFeet,props.draft.safetySpacingFeet,props.draft.matRotation,props.selectedId,props.clearance,props.view]);
 useEffect(()=>{const e=engineRef.current;if(e&&props.tool!=="measure"){measurePoints.current=[];disposeGroup(e.measure);e.dirty=true;}},[props.tool]);
 return <div ref={container} className={`fs-scene-host fs-tool-${props.tool}`}>
  {unavailable&&<div className="fs-webgl-fallback"><Box size={32}/><h3>3D rendering is unavailable</h3><p>Use the plan view to continue editing your room.</p></div>}
  {!ready&&!unavailable&&<div className="fs-webgl-fallback"><span className="fs-spinner"/> Preparing 3D workspace…</div>}
 </div>;
}
