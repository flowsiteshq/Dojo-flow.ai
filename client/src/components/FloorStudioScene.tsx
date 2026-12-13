import {useEffect,useRef,useState} from "react";
import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {Box,RotateCcw} from "lucide-react";
import {reviewLayout,profileFor,positioned} from "./floorWorkspaceModel";
import {fromWorld,toWorld,roomDimensions,type StudioDraft,type Tool,type View} from "./floorStudioModel";

type Theme="light"|"dark"|"cinematic";
type Props={draft:StudioDraft;theme:Theme;view:View;tool:Tool;selectedId:number|null;clearance:boolean;resetKey:number;zoomCommand?:{count:number;direction:number};onSelect:(id:number|null)=>void;onMoveStart:()=>void;onMove:(id:number,x:number,y:number)=>void;onMoveEnd:(cancel?:boolean)=>void;onPlace:(x:number,y:number)=>void;onMeasure:(length:number|null)=>void;onReady?:(ready:boolean)=>void};
type Engine={scene:THREE.Scene;renderer:THREE.WebGLRenderer;camera:THREE.OrthographicCamera;controls:OrbitControls;architecture:THREE.Group;stations:THREE.Group;measure:THREE.Group;spotMeshes:Map<number,THREE.Group>;spotSignature?:string;roomSignature?:string;dirty:boolean;width:number;length:number;fit:()=>void;render:()=>void};
const colors={light:{background:0xe6dfd5,wall:0xe5d6c1,wood:0xbd8857,rubber:0x9e9b97,shadow:0x594637},dark:{background:0x1c272e,wall:0xb1b7b4,wood:0xa58059,rubber:0x919da0,shadow:0x1a2631},cinematic:{background:0x31241a,wall:0xcdb8a0,wood:0xb78148,rubber:0x9b8e80,shadow:0x322016}};
function disposeGroup(group:THREE.Group){
 const materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();
 group.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.geometry)mesh.geometry.dispose();if(mesh.material){for(const material of (Array.isArray(mesh.material)?mesh.material:[mesh.material]))materials.add(material);}});
 for(const m of materials){for(const value of Object.values(m))if(value instanceof THREE.Texture)textures.add(value);m.dispose();}
 for(const t of textures)t.dispose();group.clear();
}
function seeded(seed=143){return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
function procedural(kind:"wood"|"rubber"|"plaster"|"stone"|"leather",repeatX=1,repeatY=1){
 const canvas=document.createElement("canvas");canvas.width=canvas.height=512;const ctx=canvas.getContext("2d")!,rnd=seeded();
 ctx.fillStyle={wood:"#bd925d",rubber:"#555550",plaster:"#d9cdbb",stone:"#d6d0c5",leather:"#72716d"}[kind];ctx.fillRect(0,0,512,512);
 if(kind==="wood"){
  for(let row=0;row<8;row++){const y=row*64;for(let col=-1;col<3;col++){const x=col*256+(row%2)*128,c=176+Math.floor(rnd()*41);ctx.fillStyle=`rgb(${c},${Math.round(c*.78)},${Math.round(c*.52)})`;ctx.fillRect(x,y,255,63);ctx.fillStyle="#5a3a2528";ctx.fillRect(x,y+62,256,2);ctx.fillRect(x,y,1,64);}}
  for(let i=0;i<850;i++){const y=rnd()*512;ctx.strokeStyle=rnd()>.5?"#59412622":"#fff0c52e";ctx.lineWidth=.3+rnd()*.8;ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(160,y+(rnd()-.5)*4,340,y+(rnd()-.5)*5,512,y);ctx.stroke();}
 }
 if(kind==="plaster"||kind==="stone"){for(let i=0;i<260;i++){const x=rnd()*512,y=rnd()*512,r=8+rnd()*90;const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,rnd()>.5?"#fff8ee09":"#74675a06");g.addColorStop(1,"#00000000");ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);}}
 const im=ctx.getImageData(0,0,512,512);for(let i=0;i<im.data.length;i+=4){const noise=(rnd()-.5)*(kind==="rubber"?27:kind==="leather"?20:11);for(let k=0;k<3;k++)im.data[i+k]+=noise;}ctx.putImageData(im,0,0);
 if(kind==="rubber"){ctx.strokeStyle="#181918aa";ctx.lineWidth=4;ctx.strokeRect(2,2,508,508);ctx.strokeStyle="#9c9c8d45";ctx.lineWidth=1.5;ctx.strokeRect(6,6,500,500);}
 const t=new THREE.CanvasTexture(canvas);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeatX,repeatY);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;
}
function gardenTexture(theme:Theme,seed:number){
 const c=document.createElement("canvas");c.width=768;c.height=512;const ctx=c.getContext("2d")!,rnd=seeded(seed);
 const sky=ctx.createLinearGradient(0,0,0,512);sky.addColorStop(0,theme==="light"?"#cdded8":"#5c797a");sky.addColorStop(.58,"#a3aa76");sky.addColorStop(1,"#52603b");ctx.fillStyle=sky;ctx.fillRect(0,0,768,512);
 for(let i=0;i<18;i++){const x=rnd()*768,y=80+rnd()*310,sz=40+rnd()*120;const g=ctx.createRadialGradient(x,y,0,x,y,sz);g.addColorStop(0,"#45622eaa");g.addColorStop(1,"#5f863000");ctx.fillStyle=g;ctx.fillRect(x-sz,y-sz,sz*2,sz*2);}
 for(let i=0;i<1200;i++){const x=rnd()*768,y=80+rnd()*445;if(rnd()<(1-y/512)*.25)continue;const r=2+rnd()*17,h=70+Math.floor(rnd()*47),g=92+Math.floor(rnd()*65);ctx.fillStyle=`rgba(${h},${g},${25+Math.floor(rnd()*50)},${.25+rnd()*.57})`;ctx.beginPath();ctx.ellipse(x,y,r,r*(.35+rnd()*.7),rnd()*Math.PI,0,Math.PI*2);ctx.fill();}
 for(let i=0;i<20;i++){const x=rnd()*768,y=rnd()*512,r=5+rnd()*26;const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,"#fff3b64a");g.addColorStop(1,"#fff3b600");ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;
}
function shadowTexture(){const c=document.createElement("canvas");c.width=c.height=128;const x=c.getContext("2d")!,g=x.createRadialGradient(64,64,14,64,64,62);g.addColorStop(0,"#19120888");g.addColorStop(.45,"#1a150a42");g.addColorStop(1,"#18120800");x.fillStyle=g;x.fillRect(0,0,128,128);return new THREE.CanvasTexture(c);}
function textTexture(text:string,theme:Theme){const c=document.createElement("canvas");c.width=384;c.height=128;const x=c.getContext("2d")!;x.font="700 72px Arial";x.textAlign="center";x.textBaseline="middle";x.fillStyle=theme==="light"?"#3f3930":"#f4e8d7";x.fillText(text,192,64);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
function cylinder(parent:THREE.Group,rt:number,rb:number,h:number,x:number,y:number,z:number,m:THREE.Material,radial=24){const o=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,radial),m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
function line(parent:THREE.Group,a:THREE.Vector3,b:THREE.Vector3,color:number){const m=new THREE.Line(new THREE.BufferGeometry().setFromPoints([a,b]),new THREE.LineBasicMaterial({color,transparent:true,opacity:.85}));parent.add(m);}
function dimension(parent:THREE.Group,a:THREE.Vector3,b:THREE.Vector3,label:string,theme:Theme){const color=theme==="light"?0x51483b:0xede2d1;line(parent,a,b,color);const d=b.clone().sub(a).normalize(),perp=new THREE.Vector3(d.z,0,-d.x);for(const [v,dir] of [[a,1],[b,-1]] as const){line(parent,v.clone().addScaledVector(perp,-.32),v.clone().addScaledVector(perp,.32),color);line(parent,v,v.clone().addScaledVector(d,.42*dir).addScaledVector(perp,.19),color);line(parent,v,v.clone().addScaledVector(d,.42*dir).addScaledVector(perp,-.19),color);}const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:textTexture(label,theme),transparent:true,depthTest:false,depthWrite:false}));sp.position.copy(a.clone().add(b).multiplyScalar(.5)).addScaledVector(perp,-.83);sp.position.y=.22;sp.scale.set(5.0,1.67,1);parent.add(sp);}
function plant(parent:THREE.Group,x:number,z:number,s:number){
 const group=new THREE.Group();group.position.set(x,0,z);group.scale.setScalar(s);parent.add(group);const pot=new THREE.MeshStandardMaterial({color:0x252421,roughness:.57});cylinder(group,.65,.48,.94,0,.47,0,pot);cylinder(group,.61,.61,.055,0,.94,0,new THREE.MeshStandardMaterial({color:0x42382a,roughness:1}));
 const rnd=seeded(62),stem=new THREE.MeshStandardMaterial({color:0x687141,roughness:.8}),mats=[0x3f6429,0x567e31,0x789747,0x2c5329].map(color=>new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide,roughness:.75}));
 for(let i=0;i<9;i++){const a=rnd()*Math.PI*2,r=.16+rnd()*.36,h=2.25+rnd()*2.2;const end=new THREE.Vector3(Math.cos(a)*r,h,Math.sin(a)*r);const trunk=cylinder(group,.025,.039,h-.9,end.x/2,(h+.9)/2,end.z/2,stem,7);trunk.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),end.clone().sub(new THREE.Vector3(0,.9,0)).normalize());
  for(let j=0;j<9;j++){const angle=a+j*2.38,yy=1.5+(h-1.5)*j/9,rr=.32+rnd()*.35;const leaf=new THREE.Mesh(new THREE.SphereGeometry(1,8,6),mats[(i+j)%mats.length]);leaf.scale.set(.105,.026,.45+rnd()*.27);leaf.position.set(end.x*(yy/h)+Math.cos(angle)*rr,yy,end.z*(yy/h)+Math.sin(angle)*rr);leaf.rotation.set(-.28,Math.PI/2-angle,(rnd()-.5)*.8);leaf.castShadow=true;group.add(leaf);}
 }
}
function shelf(parent:THREE.Group,x:number,z:number){const g=new THREE.Group();g.position.set(x,0,z);parent.add(g);const wood=new THREE.MeshStandardMaterial({color:0x98633a,map:procedural("wood",1,1),roughness:.65}),black=new THREE.MeshStandardMaterial({color:0x252725,roughness:.62}),linen=new THREE.MeshStandardMaterial({color:0xd8d4c8,roughness:.96});
 for(const xx of [-1.65,1.65])for(const zz of [-.48,.48])box(g,.13,3.85,.13,xx,1.925,zz,wood);
 for(const y of [.28,1.48,2.66,3.76])box(g,3.45,.13,1.1,0,y,0,wood);
 for(let i=0;i<5;i++){const o=cylinder(g,.26,.26,.92,-1.26+i*.63,3.15,0,black,22);o.rotation.x=Math.PI/2;}
 for(let i=0;i<3;i++)for(let k=0;k<3;k++)box(g,.86,.11,.76,-1.08+i*1.08,1.63+k*.11,.02,linen);
 for(let i=0;i<4;i++){const k=new THREE.Mesh(new THREE.SphereGeometry(.31,20,14),black);k.position.set(-1.19+i*.79,.69,0);k.scale.y=.8;k.castShadow=true;g.add(k);const ring=new THREE.Mesh(new THREE.TorusGeometry(.17,.047,8,20),black);ring.position.set(k.position.x,.98,0);g.add(ring);}
}
function box(parent:THREE.Group,w:number,h:number,d:number,x:number,y:number,z:number,material:THREE.Material,shadow=true){
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.castShadow=shadow;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function plane(parent:THREE.Group,w:number,l:number,y:number,m:THREE.Material){const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,l),m);mesh.rotation.x=-Math.PI/2;mesh.position.y=y;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function buildRoom(engine:Engine,draft:StudioDraft,theme:Theme,view:View){
 const {width:W,length:L}=roomDimensions(draft),p=colors[theme];const sig=JSON.stringify([W,L,theme,view]);if(engine.roomSignature===sig)return;engine.roomSignature=sig;const group=engine.architecture;disposeGroup(group);engine.width=W;engine.length=L;
 engine.scene.background=new THREE.Color(p.background);
 const wood=new THREE.MeshStandardMaterial({map:procedural("wood",Math.max(1,W/8),Math.max(1,L/4)),color:0xffffff,roughness:.68});
 const darkWood=new THREE.MeshStandardMaterial({map:procedural("wood",1,2),color:p.wood,roughness:.56});
 const floorMap=procedural("rubber",Math.max(1,(W-2.1)/2),Math.max(1,(L-2.1)/2));
 const floorMat=new THREE.MeshStandardMaterial({map:floorMap,bumpMap:floorMap,bumpScale:.022,color:p.rubber,roughness:.84});
 const edge=new THREE.MeshStandardMaterial({color:0x393833,roughness:.67});
 box(group,W+.55,.54,L+.55,0,-.30,0,edge);box(group,W+.30,.13,L+.30,0,-.045,0,darkWood);
 plane(group,W,L,.026,wood);
 plane(group,Math.max(.2,W-2.1),Math.max(.2,L-2.1),.042,floorMat);
 if(view==="3d"){
  const height=Math.min(9.1,Math.max(4,Math.min(W,L)*.34)),thick=.56;
  const plasterMap=procedural("plaster",Math.max(1,W/10),1);
  const plaster=new THREE.MeshStandardMaterial({map:plasterMap,bumpMap:plasterMap,bumpScale:.023,color:p.wall,roughness:.86});
  const frame=new THREE.MeshStandardMaterial({color:0x242725,roughness:.4,metalness:.21});
  const trim=new THREE.MeshStandardMaterial({color:0x7e6c55,roughness:.72});
  box(group,W+thick,height,thick,0,height/2,-L/2,plaster);
  box(group,W+thick+.14,.17,thick+.16,0,height+.08,-L/2,frame);
  box(group,W,.28,.24,0,.15,-L/2+thick/2,darkWood);
  // Actual openings: masonry below and above each aperture, thick piers, jamb returns, sill, trim and mullions.
  const low=1.3,top=height-.9,bays=Math.max(1,Math.min(5,Math.round(L/10))),cell=L/bays,pier=Math.min(1.05,cell*.22),span=cell-pier;
  box(group,thick,low,L,W/2,low/2,0,plaster);
  box(group,thick,height-top,L,W/2,top+(height-top)/2,0,plaster);
  box(group,thick+.16,.17,L+.65,W/2,height+.08,0,frame);
  box(group,.25,.25,L,W/2-thick/2,.14,0,darkWood);
  for(let i=0;i<=bays;i++){const z=-L/2+i*cell;box(group,thick,top-low,pier,(W/2),(top+low)/2,z,plaster);}
  for(let i=0;i<bays;i++){
   const z=-L/2+(i+.5)*cell,fx=W/2+.10;
   box(group,thick+.27,.14,span+.18,W/2-.03,low+.015,z,darkWood);
   // Four recessed black metal perimeter sections, cast real shadows through the openings.
   for(const y of [low+.12,top-.09])box(group,.19,.17,span+.04,fx,y,z,frame);
   for(const zz of [z-span/2+.045,z+span/2-.045])box(group,.19,top-low,.13,fx,(top+low)/2,zz,frame);
   for(let j=1;j<3;j++)box(group,.17,top-low,.093,fx,(top+low)/2,z-span/2+span*j/3,frame);
   for(let j=1;j<3;j++)box(group,.17,.083,span,fx,low+(top-low)*j/3,z,frame);
   // A scene-facing glazing layer supplies a leafy architectural vista, but does not cast a solid shadow.
   const landscape=gardenTexture(theme,201+i*11);
   const glass=new THREE.Mesh(new THREE.PlaneGeometry(span-.13,top-low-.23),new THREE.MeshBasicMaterial({map:landscape,color:theme==="light"?0xe9ebd7:0xa7b6a5,side:THREE.DoubleSide,transparent:true,opacity:.96,depthWrite:true}));
   glass.rotation.y=-Math.PI/2;glass.position.set(W/2+thick*.42,(top+low)/2,z);group.add(glass);
  }
  // Return wall fragments define the cutaway edge without obstructing movement.
  if(W>=9&&L>=9){const stub=Math.min(1.55,L*.10);box(group,thick,height*.60,stub,-W/2,height*.30,-L/2+stub/2,plaster);box(group,thick+.11,.15,stub+.1,-W/2,height*.60+.08,-L/2+stub/2,frame);box(group,thick,.95,thick+.25,-W/2,.475,L/2,plaster);}
  // Back wall timber accents and premium inset sconces.
  for(const at of [-W*.28,W*.28]){
   const panelWidth=Math.min(3.8,W*.16);
   box(group,panelWidth,height-.20,.12,at,height/2,-L/2+thick/2+.045,trim);
   for(let x=-panelWidth/2+.12;x<panelWidth/2;x+=.25)box(group,.155,height-.22,.15,at+x,height/2,-L/2+thick/2+.17,darkWood);
   const z=-L/2+thick/2+.32,y=height*.63;
   box(group,.69,1.62,.19,at,y,z,frame);
   box(group,.42,1.24,.24,at,y,z+.11,new THREE.MeshStandardMaterial({color:0xffe2b2,emissive:0xffaa42,emissiveIntensity:1.6,roughness:.34}),false);
   const light=new THREE.PointLight(0xffb565,8,4,2);light.position.set(at,y,z+.6);group.add(light);
  }
  // Existing DojoFlow brand mark, cropped from the application's own logo.
  const logoCanvas=document.createElement("canvas");logoCanvas.width=logoCanvas.height=256;const tex=new THREE.CanvasTexture(logoCanvas);tex.colorSpace=THREE.SRGBColorSpace;
  const img=new Image();img.onload=()=>{logoCanvas.getContext("2d")!.drawImage(img,0,0,256,256);tex.needsUpdate=true;engine.dirty=true;};img.src="data:image/png;base64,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";
  const logoSize=Math.min(4.85,W*.19);const branding=new THREE.Mesh(new THREE.PlaneGeometry(logoSize,logoSize),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,side:THREE.DoubleSide,color:0xb82e22}));branding.position.set(0,height*.61,-L/2+thick/2+.018);group.add(branding);
  if(W>=20&&L>=24){plant(group,-W/2+1.35,-L/2+1.4,1.05);plant(group,W/2-1.45,-L/2+1.35,.94);shelf(group,W*.38,-L/2+.95);}
  dimension(group,new THREE.Vector3(-W/2,-.20,L/2+1.8),new THREE.Vector3(W/2,-.20,L/2+1.8),W+" ft",theme);
  dimension(group,new THREE.Vector3(-W/2-1.8,-.2,-L/2),new THREE.Vector3(-W/2-1.8,-.2,L/2),L+" ft",theme);
 }
 // Textured architectural display surface with actual contact and window shadows.
 const stage=plane(group,Math.max(W,L)*3.5,Math.max(W,L)*3.5,-.59,new THREE.MeshStandardMaterial({map:procedural("stone",1,1),color:theme==="light"?0xffffff:theme==="dark"?0x47565e:0x86705b,roughness:.97}));stage.receiveShadow=true;
 engine.fit();engine.dirty=true;engine.renderer.shadowMap.needsUpdate=true;
}
function labelTexture(number:number,bad:boolean){
 const canvas=document.createElement("canvas");canvas.width=canvas.height=96;const c=canvas.getContext("2d")!;c.clearRect(0,0,96,96);c.beginPath();c.arc(48,48,40,0,Math.PI*2);c.fillStyle=bad?"#be323b":"#f6f2e8";c.fill();c.lineWidth=5;c.strokeStyle=bad?"#ffc4b8":"#65746a";c.stroke();c.fillStyle=bad?"#fff":"#24332c";c.font="bold 42px system-ui";c.textAlign="center";c.textBaseline="middle";c.fillText(String(number),48,49);const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;return t;
}
function equipmentModel(type:string,rotation:"horizontal"|"vertical",number:number,bad:boolean,chosen:boolean,view:View,leatherTexture:THREE.Texture|null){
 const g=new THREE.Group();
 const leather=leatherTexture; const rubber=new THREE.MeshPhysicalMaterial({color:0x777571,map:leather,bumpMap:leather,bumpScale:.010,roughness:.36,clearcoat:.24,clearcoatRoughness:.29,metalness:.02});
 const baseMat=new THREE.MeshStandardMaterial({color:0x252725,roughness:.57});
 if(type==="bag"){
  const points=[new THREE.Vector2(0,0),new THREE.Vector2(.95,0),new THREE.Vector2(1.12,.07),new THREE.Vector2(1.166,.19),new THREE.Vector2(1.16,.52),new THREE.Vector2(1.04,.67),new THREE.Vector2(.82,.71),new THREE.Vector2(0,.71)];
  const base=new THREE.Mesh(new THREE.LatheGeometry(points,40),baseMat);base.castShadow=true;base.receiveShadow=true;g.add(base);
  const bodyProfile=[new THREE.Vector2(0,0),new THREE.Vector2(.63,0),new THREE.Vector2(.73,.08),new THREE.Vector2(.76,.18),new THREE.Vector2(.76,4.18),new THREE.Vector2(.74,4.29),new THREE.Vector2(.65,4.36),new THREE.Vector2(0,4.36)];const body=new THREE.Mesh(new THREE.LatheGeometry(bodyProfile,48),rubber);body.position.y=.69;body.castShadow=true;body.receiveShadow=true;g.add(body);
  const seam=new THREE.MeshStandardMaterial({color:0x343939,roughness:.55});for(const y of [0.88,4.94]){const ring=new THREE.Mesh(new THREE.TorusGeometry(.744,.019,8,48),seam);ring.rotation.x=Math.PI/2;ring.position.y=y;g.add(ring);}
  // subtle molded ribs on the base
  for(let i=0;i<12;i++){const a=i*Math.PI/6;const groove=new THREE.Mesh(new THREE.BoxGeometry(.035,.28,.045),rubber);groove.position.set(Math.cos(a)*1.155,.34,Math.sin(a)*1.155);groove.rotation.y=-a;g.add(groove);}
 }else if(type==="mat"){
  const mat=new THREE.MeshStandardMaterial({color:0x466b5c,roughness:.95});box(g,rotation==="horizontal"?5.67:2,.07,rotation==="horizontal"?2:5.67,0,.06,0,mat,false);
 }else{
  const mat=new THREE.MeshStandardMaterial({color:0x9c493d,roughness:.85});box(g,2.5,.045,2.5,0,.038,0,mat,false);
 }
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:labelTexture(number,bad),depthTest:false,depthWrite:false,transparent:true}));
 sprite.position.y=type==="bag"?(view==="2d"?5.8:5.45):.16;sprite.scale.set(.66,.66,.66);sprite.renderOrder=100;g.add(sprite);
 if(chosen){const radius=type==="bag"?1.32:1.6;const ring=new THREE.Mesh(new THREE.RingGeometry(radius,radius+.09,64),new THREE.MeshBasicMaterial({color:0x52f2db,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.06;g.add(ring);
  if(view==="3d"){g.add(new THREE.ArrowHelper(new THREE.Vector3(1,0,0),new THREE.Vector3(0,.1,0),2.7,0xd34b46,.55,.28));g.add(new THREE.ArrowHelper(new THREE.Vector3(0,0,1),new THREE.Vector3(0,.1,0),2.7,0x33aeb8,.55,.28));}
 }
 return g;
}

function buildStations(engine:Engine,props:Props){
 const {width:W,length:L}=roomDimensions(props.draft),review=reviewLayout(props.draft,props.draft.spots),profile=profileFor(props.draft);
 const signature=JSON.stringify([props.draft.spots.map(s=>[s.id,s.spotNumber,s.spotType,positioned(s),review.invalid.has(s.id)]),profile.effectiveStationRadius,props.selectedId,props.clearance,props.draft.matRotation,props.view]);
 if(engine.spotSignature===signature){for(const spot of props.draft.spots.filter(positioned)){const m=engine.spotMeshes.get(spot.id),p=toWorld(spot.positionX,spot.positionY,W,L);if(m)m.position.set(p.x,.05,p.z);}engine.dirty=true;engine.renderer.shadowMap.needsUpdate=true;return;}
 engine.spotSignature=signature;disposeGroup(engine.stations);engine.spotMeshes.clear();const leatherTexture=props.draft.spots.some(s=>s.spotType==="bag"&&positioned(s))?procedural("leather",2,2):null;
 for(const spot of props.draft.spots.filter(positioned)){
  const pos=toWorld(spot.positionX,spot.positionY,W,L),bad=review.invalid.has(spot.id),chosen=spot.id===props.selectedId;
  const g=equipmentModel(spot.spotType,props.draft.matRotation,spot.spotNumber,bad,chosen,props.view,leatherTexture);g.position.set(pos.x,.05,pos.z);g.userData.spotId=spot.id;
  g.traverse(obj=>{obj.userData.spotId=spot.id;});
  if(props.clearance||chosen||bad){
   const radius=profile.effectiveStationRadius;
   const color=bad?0xe25145:chosen?0x56b8ab:0x5c9b88;
   const area=new THREE.Mesh(new THREE.CircleGeometry(radius,64),new THREE.MeshBasicMaterial({color,transparent:true,opacity:bad ? .16 : .08,depthWrite:false,side:THREE.DoubleSide}));area.rotation.x=-Math.PI/2;area.position.y=.031;area.userData.noSelect=true;g.add(area);
   const outline=new THREE.Mesh(new THREE.RingGeometry(Math.max(.01,radius-.035),radius+.035,64),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide}));outline.rotation.x=-Math.PI/2;outline.position.y=.042;outline.userData.noSelect=true;g.add(outline);
  }
  if(spot.spotType==="bag"){const contact=plane(g,3.32,3.32,.008,new THREE.MeshBasicMaterial({map:shadowTexture(),transparent:true,depthWrite:false,opacity:.65}));contact.userData.noSelect=true;}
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-20,20,20,-20,.1,2500);const environmentCanvas=document.createElement("canvas");environmentCanvas.width=512;environmentCanvas.height=256;const ec=environmentCanvas.getContext("2d")!;const eg=ec.createLinearGradient(0,0,0,256);eg.addColorStop(0,"#d8e5ed");eg.addColorStop(.46,"#aba99c");eg.addColorStop(1,"#4e493e");ec.fillStyle=eg;ec.fillRect(0,0,512,256);for(const [x,y,w,h] of [[40,34,76,140],[265,27,90,154],[420,36,35,95]]){ec.fillStyle="#fff9ec";ec.fillRect(x,y,w,h);}const reflection=new THREE.CanvasTexture(environmentCanvas);reflection.mapping=THREE.EquirectangularReflectionMapping;reflection.colorSpace=THREE.SRGBColorSpace;scene.environment=reflection;scene.environmentIntensity=.52;
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.12;controls.enablePan=true;controls.zoomSpeed=.8;controls.minZoom=.35;controls.maxZoom=12;controls.maxPolarAngle=Math.PI/2-.08;controls.target.set(0,0,0);
  const hemi=new THREE.HemisphereLight(0xfff4e4,0x888176,1.85);scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xffe0b5,4.25);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.018;sun.shadow.bias=-.0001;sun.shadow.radius=3;scene.add(sun);scene.add(sun.target);
  const fill=new THREE.DirectionalLight(0xe8efff,1.25);fill.position.set(-40,24,35);scene.add(fill);const rim=new THREE.DirectionalLight(0xfff4de,1.1);rim.position.set(-10,20,-35);scene.add(rim);
  const architecture=new THREE.Group(),stations=new THREE.Group(),measure=new THREE.Group();scene.add(architecture,stations,measure);
  host.appendChild(renderer.domElement);renderer.domElement.className="fs-webgl";renderer.domElement.setAttribute("aria-label","Interactive 3D room editor");renderer.domElement.tabIndex=0;
  let frame=0,active=true;
  const fit=()=>{
   const rect=host.getBoundingClientRect(),aspect=Math.max(.25,rect.width/Math.max(1,rect.height)),d=roomDimensions(latest.current.draft);
   const diag=Math.hypot(d.width,d.length),top=latest.current.view==="2d";
   const v=top?Math.max(d.length*1.23,d.width/aspect*1.23):Math.max(diag*.84,diag/aspect*1.14);
   camera.left=-v*aspect/2;camera.right=v*aspect/2;camera.top=v/2;camera.bottom=-v/2;camera.zoom=1;
   controls.target.set(0,top?0:3.6,0);
   if(top){controls.enableRotate=false;controls.minPolarAngle=0;controls.maxPolarAngle=.001;camera.position.set(0,diag*1.8,.001);}
   else{controls.enableRotate=true;controls.minPolarAngle=.25;controls.maxPolarAngle=Math.PI/2-.08;camera.position.set(-d.width*.86,diag*.72,d.length*1.06);}
   camera.lookAt(controls.target);camera.updateProjectionMatrix();controls.update();
   sun.position.set(diag*1.05,diag*.81,-diag*.26);sun.target.position.set(0,0,0);const r=diag*.72;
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
  return()=>{active=false;cancelAnimationFrame(frame);observer.disconnect();renderer.domElement.removeEventListener("pointerdown",down,true);renderer.domElement.removeEventListener("pointermove",move,true);renderer.domElement.removeEventListener("pointerup",up,true);renderer.domElement.removeEventListener("pointercancel",up,true);renderer.domElement.removeEventListener("webglcontextlost",lost);controls.dispose();disposeGroup(architecture);disposeGroup(stations);disposeGroup(measure);reflection.dispose();renderer.dispose();renderer.domElement.remove();engineRef.current=null;};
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
