import {combatTexture} from './combat-textures.js';
import {character} from './duel-characters.js';
import * as THREE from '../vendor/three/three.module.min.js';
import {FramePacer,graphics,initialRenderScale,mobileRuntime,useReflections} from './performance.js';
import {MELEE_DURATION_MS,meleePose} from './melee.js';
import {mergeWeaponParts} from './world-batching.js';

function surfaceTexture(woven=false,finish=false){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const context=canvas.getContext('2d'),image=context.createImageData(128,128);
  let seed=7813;
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=(seed/4294967296-.5)*30;
    const pattern=woven?(Math.sin(x*Math.PI/2)*Math.cos(y*Math.PI/2))*24:Math.sin(y*1.9)*7;
    const value=Math.round((finish?224:128)+noise+pattern),i=(y*128+x)*4;
    image.data[i]=image.data[i+1]=image.data[i+2]=value;image.data[i+3]=255;
  }
  context.putImageData(image,0,0);
  const texture=new THREE.CanvasTexture(canvas);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(woven?3:5,woven?3:5);
  if(finish)texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

const material=(color,metalness=0,roughness=.65)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
const brushed=surfaceTexture(),woven=surfaceTexture(true),metalFinish=surfaceTexture(false,true),clothFinish=surfaceTexture(true,true);
const graphite=material(0x4b535c,.85,.24);
const steel=material(0xa2aab2,.94,.19);
const dark=material(0x191f24,.38,.58);
const rubber=material(0x282c30,.03,.9);
const glove=material(0x303439,.02,.82);
const fabric=material(0xffffff,.02,.95);
const slate=material(0x37404a,.48,.48);
const orange=material(0xad602e,.35,.55);
const trim=material(0x545e64,.66,.4);
const polished=material(0x353e47,.94,.16);
const silver=material(0xb5b9bd,.94,.2);
for(const mat of [graphite,steel,dark,slate,trim,polished,silver]){
  mat.map=metalFinish;mat.bumpMap=brushed;mat.bumpScale=.0024;
}
for(const mat of [rubber,glove,fabric]){
  mat.map=clothFinish;mat.bumpMap=woven;mat.bumpScale=.003;
}
fabric.map=combatTexture(true);
const camouflage=fabric.map;
const sleevePatch=material(0xffffff,0,.86);
const sleeveMaps=new Map();
function setSleeves(id){
  const group=character(id);
  if(!sleeveMaps.has(group.id)){
    const texture=new THREE.CanvasTexture(group.badge());
    texture.colorSpace=THREE.SRGBColorSpace;
    sleeveMaps.set(group.id,texture);
  }
  sleevePatch.map=sleeveMaps.get(group.id);
  sleevePatch.visible=!!id;
  fabric.map=group.bot?clothFinish:camouflage;
  fabric.color.setHex(group.bot?0x4c5950:0xffffff);
}

function mesh(parent,geometry,mat,x,y,z){
  const object=new THREE.Mesh(geometry,mat);
  object.position.set(x,y,z);parent.add(object);return object;
}
function roundedRect(shape,w,h,r){
  const x=-w/2,y=-h/2;
  shape.moveTo(x+r,y);shape.lineTo(x+w-r,y);shape.quadraticCurveTo(x+w,y,x+w,y+r);
  shape.lineTo(x+w,y+h-r);shape.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  shape.lineTo(x+r,y+h);shape.quadraticCurveTo(x,y+h,x,y+h-r);
  shape.lineTo(x,y+r);shape.quadraticCurveTo(x,y,x+r,y);shape.closePath();
  return shape;
}
function block(parent,w,h,d,x,y,z,mat=graphite){
  const bevel=Math.min(w,h,d)*.085;
  const innerW=w-2*bevel,innerH=h-2*bevel;
  const shape=roundedRect(new THREE.Shape(),innerW,innerH,Math.min(innerW,innerH)*.13);
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:d-2*bevel,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3,steps:1,curveSegments:5});
  geometry.translate(0,0,-(d-2*bevel)/2);
  return mesh(parent,geometry,mat,x,y,z);
}
function tube(parent,r,length,x,y,z,mat=graphite){
  const object=mesh(parent,new THREE.CylinderGeometry(r,r,length,28),mat,x,y,z);
  object.rotation.x=Math.PI/2;return object;
}
function collar(parent,r,thickness,x,y,z,mat){
  return mesh(parent,new THREE.TorusGeometry(r,thickness,8,28),mat,x,y,z);
}
function gripFrame(parent,w,h,x,y,z,mat){
  const frame=roundedRect(new THREE.Shape(),w,h,Math.min(w,h)*.23);
  frame.holes.push(roundedRect(new THREE.Path(),w*.72,h*.70,Math.min(w,h)*.16));
  const geometry=new THREE.ExtrudeGeometry(frame,{depth:.025,bevelEnabled:true,bevelSize:.005,bevelThickness:.005,bevelSegments:2,curveSegments:6});
  geometry.translate(0,0,-.0125);
  const object=mesh(parent,geometry,mat,x,y,z);
  object.rotation.y=Math.PI/2;
  return object;
}
function profile(parent,sections,mat){
  const segments=24,positions=[],uvs=[],indices=[];
  const capOffset=sections.length*segments;
  sections.forEach(([z,w,h,y],ring)=>{
    for(let i=0;i<segments;i++){
      const a=i*2*Math.PI/segments,c=Math.cos(a),s=Math.sin(a);
      positions.push(Math.sign(c)*Math.pow(Math.abs(c),.55)*w/2,y+Math.sign(s)*Math.pow(Math.abs(s),.55)*h/2,z);
      uvs.push(i/segments,ring/(sections.length-1));
    }
  });
  for(let ring=0;ring<sections.length-1;ring++)for(let i=0;i<segments;i++){
    const a=ring*segments+i,b=ring*segments+(i+1)%segments,c=b+segments,d=a+segments;
    indices.push(a,b,c,a,c,d);
  }
  const first=sections[0],last=sections.at(-1);
  positions.push(0,first[3],first[0],0,last[3],last[0]);uvs.push(.5,0,.5,1);
  for(let i=0;i<segments;i++){
    const j=(i+1)%segments,base=(sections.length-1)*segments;
    indices.push(capOffset,j,i,capOffset+1,base+i,base+j);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return mesh(parent,geometry,mat,0,0,0);
}
function ellipsoid(parent,x,y,z,sx,sy,sz,mat){
  const object=mesh(parent,new THREE.SphereGeometry(1,18,12),mat,x,y,z);
  object.scale.set(sx,sy,sz);return object;
}
function limb(parent,start,end,r,mat){
  const a=new THREE.Vector3(...start),b=new THREE.Vector3(...end);
  const direction=b.clone().sub(a),mid=a.clone().add(b).multiplyScalar(.5);
  const object=mesh(parent,new THREE.CapsuleGeometry(r,Math.max(.01,direction.length()-2*r),5,16),mat,mid.x,mid.y,mid.z);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
  return object;
}
function hand(parent,x,y,z,side){
  const group=new THREE.Group();parent.add(group);group.position.set(x,y,z);
  ellipsoid(group,0,0,0,.078,.083,.105,glove);
  limb(group,[0,-.06,.07],[side*.16,-.70,.64],.079,fabric);
  const patch=mesh(group,new THREE.PlaneGeometry(.12,.074),sleevePatch,side*.041,-.164,.274);
  patch.rotation.x=-.73;
  const cuff=block(group,.148,.13,.12,0,-.09,.11,rubber);cuff.rotation.x=.46;
  const strap=block(group,.15,.035,.1,0,-.08,.15,trim);strap.rotation.x=.46;
  for(let i=0;i<4;i++){
    const fy=.047-i*.029;
    const finger=ellipsoid(group,side*-.043,fy,-.035,.046,.018,.066,glove);
    finger.rotation.y=side*.27;finger.rotation.z=side*.12;
    ellipsoid(group,side*-.073,fy,-.045,.029,.017,.043,rubber);
    ellipsoid(group,side*.015,fy,.033,.04,.014,.033,rubber);
  }
  const thumb=ellipsoid(group,side*.065,.026,.005,.035,.046,.074,glove);thumb.rotation.y=side*.35;
  return group;
}
function optic(parent){
  const z=-.22,y=.275,w=.185,h=.15,t=.023,d=.055;
  const housing=roundedRect(new THREE.Shape(),w+t*2,h+t*2,.043);
  housing.holes.push(roundedRect(new THREE.Path(),w,h,.027));
  const geometry=new THREE.ExtrudeGeometry(housing,{depth:d,bevelEnabled:true,bevelThickness:.006,bevelSize:.006,bevelSegments:3,curveSegments:8});
  geometry.translate(0,0,-d/2);
  mesh(parent,geometry,graphite,0,y,z);
  const glass=new THREE.MeshBasicMaterial({color:0x8bced1,transparent:true,opacity:.075,depthWrite:false,side:THREE.DoubleSide});
  mesh(parent,new THREE.ShapeGeometry(roundedRect(new THREE.Shape(),w,h,.027),8),glass,0,y,z+.002);
  block(parent,.145,.039,.11,0,.176,z,trim);
}
function buildWeapon(id){
  const root=new THREE.Group(),body=new THREE.Group();root.add(body);
  let front;
  if(id==='revolver'){
    profile(body,[[-.33,.13,.13,.035],[-.29,.17,.165,.025],[.08,.17,.165,.025],[.135,.13,.12,.025]],polished);
    block(body,.13,.055,.54,0,.12,-.36,polished);
    tube(body,.060,.58,0,.045,-.53,polished);
    collar(body,.056,.009,0,.045,-.81,trim);
    tube(body,.107,.19,0,-.005,.015,silver);
    for(const z of [-.07,.1])collar(body,.103,.008,0,-.005,z,polished);
    tube(body,.052,.025,0,-.005,.115,dark);
    const grip=ellipsoid(body,0,-.17,.14,.067,.132,.09,rubber);grip.rotation.x=-.23;
    ellipsoid(body,0,-.25,.17,.061,.055,.073,polished);
    gripFrame(body,.178,.145,0,-.10,.025,polished);
    block(body,.035,.042,.045,0,.121,-.73,steel);
    // Mira trasera en U: el hueco central deja visible el punto delantero.
    block(body,.066,.012,.065,0,.098,.08,dark);
    for(const side of [-1,1])block(body,.021,.027,.065,side*.0225,.115,.08,dark);
    for(const side of [-1,1])block(body,.012,.035,.42,side*.06,.083,-.41,trim);
    front=hand(root,-.075,-.135,-.07,-1);
  }else if(id==='shotgun'){
    profile(body,[[-.40,.15,.12,.025],[-.33,.186,.17,0],[.05,.2,.18,0],[.12,.18,.15,-.005],[.17,.145,.105,-.012]],silver);
    block(body,.16,.048,.43,0,.10,-.13,polished);
    tube(body,.067,.76,0,.045,-.68,polished);
    tube(body,.055,.55,0,-.08,-.64,graphite);
    block(body,.175,.125,.32,0,-.058,-.51,rubber);
    for(let i=0;i<8;i++)collar(body,.076,.012,0,-.058,-.38-i*.034,polished);
    collar(body,.062,.01,0,.045,-1.045,trim);
    tube(body,.057,.02,0,.045,-1.06,orange);
    const grip=ellipsoid(body,0,-.18,.12,.069,.13,.082,rubber);grip.rotation.x=-.25;
    gripFrame(body,.176,.13,0,-.09,.015,polished);
    block(body,.15,.085,.12,0,-.02,.20,polished);
    block(body,.04,.033,.08,0,.13,-.88,steel);
    for(const side of [-1,1]){
      block(body,.014,.06,.27,side*.102,.025,-.14,trim);
      for(let i=0;i<6;i++)block(body,.013,.025,.025,side*.066,.064,-.42-i*.065,dark);
    }
    front=hand(root,-.10,-.13,-.49,-1);
  }else{
    profile(body,[[-.68,.13,.115,.025],[-.57,.173,.15,.015],[-.32,.204,.17,.005],[.03,.222,.19,0],[.21,.228,.205,-.025],[.30,.20,.17,-.04]],slate);
    block(body,.195,.065,.75,0,.13,-.235,graphite);
    block(body,.164,.135,.46,0,.005,-.55,dark);
    tube(body,.050,.26,0,.025,-.83,graphite);
    collar(body,.05,.008,0,.025,-.96,steel);
    const grip=ellipsoid(body,0,-.155,-.015,.062,.12,.082,rubber);grip.rotation.x=-.30;
    gripFrame(body,.21,.19,0,-.125,-.075,slate);
    const magazine=block(body,.112,.22,.14,0,-.19,.15,graphite);magazine.rotation.x=-.22;
    block(body,.13,.035,.15,0,-.285,.18,dark);
    block(body,.182,.14,.20,0,-.035,.28,polished);
    block(body,.196,.045,.16,0,.15,.08,graphite);
    block(body,.13,.028,.065,0,.177,.12,steel);
    block(body,.125,.038,.13,0,.078,.28,trim);
    for(const side of [-1,1]){
      block(body,.016,.065,.30,side*.115,.02,-.13,trim);
      block(body,.018,.026,.07,side*.126,.07,-.25,dark);
      for(let i=0;i<7;i++)block(body,.014,.06,.032,side*.085,.01,-.365-i*.049,graphite);
    }
    optic(body);
    front=hand(root,-.11,-.13,-.58,-1);
  }
  const rear=hand(root,.105,-.19,.10,1);
  const flash=new THREE.Group();flash.position.set(0,id==='smg'?.025:.045,id==='revolver'?-.83:id==='shotgun'?-1.08:-.98);root.add(flash);
  const core=new THREE.Mesh(new THREE.SphereGeometry(1,8,6),new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false}));core.scale.set(.065,.065,.17);core.position.z=-.09;flash.add(core);
  const flame=new THREE.Mesh(new THREE.SphereGeometry(1,7,5),new THREE.MeshBasicMaterial({color:0xffcb35,transparent:true,opacity:.86,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));flame.scale.set(.12,.12,.24);flame.position.z=-.12;flash.add(flame);
  for(let i=0;i<5;i++){
    const spark=new THREE.Mesh(new THREE.ConeGeometry(.055,.27,5),new THREE.MeshBasicMaterial({color:i%2?0xfff2a6:0xffa51d,transparent:true,opacity:.88,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
    spark.position.z=-.13;spark.rotation.set(Math.PI/2,i*Math.PI*2/5,.5);flash.add(spark);
  }
  const muzzleLight=new THREE.PointLight(0xffd15a,0,2.5,2);flash.add(muzzleLight);flash.visible=false;
  return {root,front,rear,flash,muzzleLight,frontRest:front.position.clone(),rearRest:rear.position.clone()};
}

function studioEnvironment(renderer){
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0x6c7884);
  const panel=(x,y,z,w,h,intensity)=>{
    const material=new THREE.MeshBasicMaterial({color:new THREE.Color(intensity,intensity,intensity)});
    const light=new THREE.Mesh(new THREE.PlaneGeometry(w,h),material);
    light.position.set(x,y,z);light.lookAt(0,0,0);scene.add(light);
  };
  panel(-3,2,3,3,4,3.2);
  panel(3,1,1,1.2,4,1.8);
  panel(0,4,-2,4,2,2.8);
  panel(0,-2,1,4,3,.45);
  const generator=new THREE.PMREMGenerator(renderer);
  const environment=generator.fromScene(scene,.035,.1,20,{size:64});
  generator.dispose();
  scene.traverse(object=>{if(object.isMesh){object.geometry.dispose();object.material.dispose()}});
  return environment;
}

export class ViewModel{
  constructor(canvas,initial='revolver',cameraMode=false){
    this.canvas=canvas;
    this.renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:!mobileRuntime,powerPreference:'high-performance'});
    this.renderer.setClearColor(0,0);
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.05;
    this.scene=new THREE.Scene();
    this.camera=new THREE.PerspectiveCamera(48,1,.05,12);
    this.scene.add(new THREE.HemisphereLight(0xdce8ff,0x58575c,1.2));
    const key=new THREE.DirectionalLight(0xffffff,2.1);key.position.set(-2,4,3);this.scene.add(key);
    const fill=new THREE.DirectionalLight(0x8eaed2,1.05);fill.position.set(3,1,-3);this.scene.add(fill);
    this.auraFill=fill;this.auraKind='none';
    this.models={};
    this.active=['revolver','shotgun','smg'].includes(initial)?initial:'revolver';
    this.prepareWeapon(this.active);
    const remaining=['revolver','shotgun','smg'].filter(id=>id!==this.active);
    if(cameraMode){
      const schedule=globalThis.requestIdleCallback?.bind(globalThis)??(fn=>setTimeout(fn,120));
      const prepareNext=()=>{
        if(this.disposed)return;
        this.prepareWeapon(remaining.shift());
        if(remaining.length)schedule(prepareNext);
      };
      schedule(prepareNext);
    }else remaining.forEach(id=>this.prepareWeapon(id));
    this.scene.add(this.models[this.active].root);
    this.aimed=false;this.aimBlend=0;this.recoilAt=-Infinity;this.reloadAt=-Infinity;this.reloadDuration=0;
    this.running=false;this.frame=0;this.lastDraw=0;this.lastTick=0;this.frameAverage=16.7;
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resize();
  }
  applyGraphics(){
    if(useReflections()&&this.environment===undefined){
      try{this.environment=studioEnvironment(this.renderer)}
      catch(e){this.environment=null;console.warn('Reflejos 3D no disponibles:',e)}
    }
    this.scene.environment=useReflections()?(this.environment?.texture??null):null;
    this.scene.environmentIntensity=1.15;
    this.pacer=new FramePacer(graphics.fps);
    // La cámara no renderiza un mapa 3D. Reserva más resolución para las miras.
    const camera=mobileRuntime&&!document.getElementById('game').classList.contains('solo-mode');
    const scale=initialRenderScale(innerWidth,innerHeight,graphics.weapon);
    const cameraScale=Math.min(devicePixelRatio,1,Math.sqrt(360000/Math.max(1,innerWidth*innerHeight)));
    this.renderer.setPixelRatio(camera?Math.max(scale,cameraScale):scale);
  }
  resize(){
    const width=Math.max(1,this.canvas.clientWidth),height=Math.max(1,this.canvas.clientHeight);
    this.camera.aspect=width/height;this.camera.updateProjectionMatrix();
    this.applyGraphics();
    this.renderer.setSize(width,height,false);
  }
  prepareWeapon(id){
    if(this.models[id])return;
    const model=buildWeapon(id);
    mergeWeaponParts(model.root);
    this.models[id]=model;
  }
  select(id){
    if(!['revolver','shotgun','smg'].includes(id))return;
    this.prepareWeapon(id);
    if(id!==this.active){
      this.scene.remove(this.models[this.active].root);
      this.active=id;
      this.scene.add(this.models[id].root);
    }
    this.reloadAt=-Infinity;this.reloadDuration=0;
  }
  aim(active){this.aimed=active}
  setAura(kind){
    if(kind===this.auraKind)return;
    this.auraKind=kind;
    this.auraFill.color.setHex(kind==='power'?0xffa248:kind==='shield'?0x57b9ff:0x8eaed2);
    this.auraFill.intensity=kind==='power'?1.75:kind==='shield'?1.65:1.05;
  }
  movement(x,y,sprint){this.motion={x,y,sprint}}
  muzzleNDC(){
    // Both canvases cover the same viewport but use different camera lenses.
    const flash=this.models[this.active].flash;
    return flash.getWorldPosition(new THREE.Vector3()).project(this.camera);
  }
  shot(){this.recoilAt=performance.now()}
  melee(kind='strike'){this.meleeAt=performance.now();this.meleeKind=kind}
  reload(active,duration){
    this.reloadAt=active?performance.now():-Infinity;
    this.reloadDuration=active?duration:0;
  }
  start(){
    if(this.running)return;
    setSleeves(document.getElementById("game").dataset.duelGroup);
    this.running=true;this.resize();this.lastDraw=0;this.lastTick=0;this.frameAverage=16.7;
    this.frame=requestAnimationFrame(this.tick);
  }
  stop(){this.running=false;cancelAnimationFrame(this.frame)}
  tick=time=>{
    if(!this.running)return;
    this.frame=requestAnimationFrame(this.tick);
    if(this.lastTick&&time-this.lastTick<200)this.frameAverage+=(time-this.lastTick-this.frameAverage)*.12;
    this.lastTick=time;
    const motion=this.motion;
    const active=time-this.recoilAt<220||time-(this.meleeAt??-Infinity)<MELEE_DURATION_MS||time-this.reloadAt<this.reloadDuration||Math.abs(this.aimBlend-Number(this.aimed))>.02||Math.abs(motion?.x||0)+Math.abs(motion?.y||0)+(motion?.sprint||0)>.08;
    // When the device is struggling, idle breathing needs fewer redraws.
    // Actions and moving hands keep their usual animation cadence.
    if(!this.pacer.due(time))return;
    if(!active&&mobileRuntime){
      const idleInterval=graphics.fps===30 ? 60 : this.frameAverage>24 ? 48 : 0;
      if(time-this.lastDraw<idleInterval)return;
    }
    const dt=this.lastDraw?Math.min(.08,(time-this.lastDraw)/1000):.033;
    this.lastDraw=time;
    this.draw(time,dt);
  };
  draw(time,dt){
    const model=this.models[this.active],root=model.root;
    const desired=this.aimed?1:0;
    this.aimBlend+=(desired-this.aimBlend)*(1-Math.exp(-dt*17));
    const aim=this.aimBlend,smg=this.active==='smg';
    const sway=this.reduced?0:1-aim*.94;
    const motion=this.motion||{x:0,y:0,sprint:0};
    const gait=this.reduced?0:1-aim*.8;
    const walkX=motion.x*(.016+.016*motion.sprint)*gait;
    const walkY=(motion.y*(.018+.018*motion.sprint)-motion.sprint*.045)*gait;
    const breath=Math.sin(time*.0023)*.012*sway;
    const drift=Math.sin(time*.0015)*.018*sway;
    const recoilElapsed=Math.max(0,time-this.recoilAt);
    model.flash.visible=recoilElapsed<48;model.muzzleLight.intensity=model.flash.visible?5*(1-recoilElapsed/48):0;
    if(model.flash.visible)model.flash.scale.setScalar((this.active==='shotgun'?.78:.55)*(1+Math.sin(time*.09)*.12));
    const recoil=this.reduced||recoilElapsed>180?0:Math.sin(Math.PI*recoilElapsed/180)*(this.active==='shotgun'?.105:.065);
    const reloadProgress=this.reloadDuration?Math.max(0,Math.min(1,(time-this.reloadAt)/this.reloadDuration)):1;
    const reload=this.reduced?0:Math.sin(Math.PI*reloadProgress);
    const hipX=this.camera.aspect<1 ? .19 : .23;
    const scale=Math.min(.83,Math.max(.48,this.camera.aspect/.9*.83));
    root.scale.setScalar(scale);
    const sightHeight=smg?.275:this.active==='shotgun'?.13:.148;
    root.position.set((hipX*(1-aim)+(drift+walkX)*(1-aim))*scale,(-.31*(1-aim)-sightHeight*aim+(breath+walkY)*(1-aim)-reload*.32)*scale,-1.05-(smg?.06:0)*(1-aim)+.10*aim+recoil);
    root.rotation.set(.075*(1-aim)+recoil*.55-reload*.09+motion.sprint*.08*gait*(1-aim),(smg?.21:.15)*(1-aim)+reload*.18,-.035*(1-aim)+reload*.24+motion.x*.035*gait*(1-aim));
    const strike=(time-(this.meleeAt??-Infinity))/(this.meleeKind==='grenade'?340:MELEE_DURATION_MS);
    if(strike>=0&&strike<1){
      if(this.meleeKind==='grenade'){
        const swing=strike<.28?strike/.28:Math.pow(1-(strike-.28)/.72,1.6);
        root.position.x-=swing*.24;root.position.y+=swing*.13;root.position.z-=swing*.44;
        root.rotation.x-=swing*.48;root.rotation.y+=swing*.85;root.rotation.z-=swing*.32;
      }else{
        const pose=meleePose(strike),strength=this.reduced?.45:1;
        root.position.x+=pose.x*strength;root.position.y+=pose.y*strength;root.position.z+=pose.z*strength;
        root.rotation.x+=pose.pitch*strength;root.rotation.y+=pose.yaw*strength;root.rotation.z+=pose.roll*strength;
      }
    }
    model.front.position.copy(model.frontRest);model.rear.position.copy(model.rearRest);
    model.front.position.y-=reload*.14;model.front.position.z+=reload*.13;
    model.front.rotation.x=reload*.5;
    model.rear.position.y+=breath*.4;
    this.renderer.render(this.scene,this.camera);
  }
  dispose(){
    this.disposed=true;this.stop();this.renderer.dispose();
    this.environment?.dispose();
    for(const model of Object.values(this.models))model.root.traverse(object=>{if(object.isMesh)object.geometry.dispose()});
  }
}
