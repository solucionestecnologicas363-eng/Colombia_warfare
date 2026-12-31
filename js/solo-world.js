import {tamboLandmarks,tamboSector,poolFloor} from './tambo.js';
import {prepareDestinations,bayHeight,destinationSector,destination,clockTower} from './visitas.js';
import {prepareBlackout,attachLamp,droneSignals,updateBlackout} from './blackout.js';
import {plazaMaps,preparePlaza,moveTransit,district,districtBuildings,plazaDetails} from './plazas.js';
import {mountainRing,cochaHeight,schoolHeight,terrainFloor,riverBed,animateRiver,prepareCountryside,regionalMaterials,ruralMaps,landscape,landmark} from './colombia.js';
import {combatTexture} from './combat-textures.js';
import {chaseLeap,advanceLeap,roofStride} from './zombie-leap.js';
import {zombieParts} from './zombie-model.js';
import {characters,character} from './duel-characters.js';
import {addCaptives,addCheckpoint,captiveSeats,mountSearchlights,updateSearchlights,perimeterRoute} from './rescue-base.js';
import {buildLift,advanceLift} from './roof-lift.js';
import {prepareWrecks,wreckGeometry} from './wreck-materials.js';
import {addHydrant,addWallLeak,animateSpray} from './street-water.js';
import {addFire,animateFire,igniteWindow,addShort,animateShort} from './ambient-fire.js';
import * as THREE from '../vendor/three/three.module.min.js';
import {AdaptiveRenderScale,FramePacer,graphics,mobileRuntime,useReflections,PathQueue,VisibilityCache,WallIndex} from './performance.js';
import {batchStaticBoxes,batchRigidParts,disposeRigidBatches,freezeStaticChunk} from './world-batching.js';
import {MELEE_RANGE,MELEE_IMPACT_MS,MELEE_COOLDOWN_MS,meleeRaySamples} from './melee.js';
import {stickVector,zoomLookSensitivity} from './controls.js';
import {distantShotFeedback,bulletFlybyFeedback,droneWarningFeedback,thunderFeedback,stopThunder,explosionFeedback,startBombFallSound,dogFeedback,stopDogSounds} from './weapons.js';

const clamp=THREE.MathUtils.clamp;
const random=(min,max)=>min+Math.random()*(max-min);
const SECTOR=36;
const EYE_HEIGHT=1.7;
const BODY_RADIUS=.30;
const TRUCK_CLEARANCE=Array.from({length:12},(_,i)=>[3.7*Math.cos(i*Math.PI/6),3.7*Math.sin(i*Math.PI/6)]);
const INITIAL_SOLDIERS=4;
const RESCUE_GUARDS=10,RESCUE_DRONES=4;
// Prueba temporal solicitada: activar perros desde el nivel 1. Volver a false tras probarlos.
const TEST_DOGS_FROM_START=false;
// Cambiar a false para recuperar el modelo de soldados anterior.
const DETAILED_SOLDIERS=true;
const dogWave=wave=>wave%5===0||(TEST_DOGS_FROM_START&&wave===1);
const MAX_BOTS=10;
const TRUCK_CAPACITY=4;
const RAMP_THICKNESS=.24;
const SHOTGUN_RANGE=22;
const DRONE_OPERATOR_RANGE=145;
const HEADSHOT=3;
const VIRTUAL_WEAPONS=new Set(['revolver','shotgun','smg']);
const randomWeapon=()=>[...VIRTUAL_WEAPONS][Math.floor(Math.random()*VIRTUAL_WEAPONS.size)];
const combatSkill=wave=>1-Math.exp(-Math.max(0,wave-1)/24);
const botRange=(bot,skill=0)=>(bot.weapon==='shotgun'?28:bot.weapon==='smg'?48:55)+(bot.role==='marksman'?10:0)+skill*10;
const ARM_DOWN=new THREE.Vector3(0,-1,0);

function wallTop(w,x,z){
  if(!w.ramp)return w.top;
  const {axis,start,end,from,to}=w.ramp;
  return from+(to-from)*clamp(((axis==='x'?x:z)-start)/(end-start),0,1);
}
function wallBottom(w,x,z){return w.ramp?wallTop(w,x,z)-RAMP_THICKNESS:w.bottom}

const surfaces=[['road','asphalt',8],['pavement','paving',5],['grass','grass',6],['ground','grass',6],['brick','brick',3],['wall','concrete',2],['crate','wood',1],['bark','bark',2],['uniform','fabric',2],['armor','fabric',1],['steel','metal',1],['platform','metal',3],['leaves','grass',2],['leavesLight','grass',2]];
const patterns=new Map();
function pattern(kind){
  if(!patterns.has(kind))patterns.set(kind,drawPattern(kind));
  return patterns.get(kind);
}
function surfaceTexture(kind){
  return pattern(kind)?.clone();
}

// Una tarea por intervalo libre para mantener los controles del menú activos.
let warming=false;
export function warmTextures(){
  if(warming)return;
  warming=true;
  const kinds=new Set([...surfaces.map(([,kind])=>kind),'tile']);
  const tasks=[()=>combatTexture(true),...[...kinds].map(kind=>()=>pattern(kind)),()=>combatTexture()];
  const idle=window.requestIdleCallback?.bind(window)??(fn=>setTimeout(fn,16));
  function next(){
    tasks.shift()();
    if(tasks.length)idle(next);
  }
  idle(next);
}
function drawPattern(kind){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  let seed=9173;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const size=canvas.width,image=ctx.createImageData(size,size);
  const noise=(x,y)=>Math.sin(x*Math.PI/32)*Math.cos(y*Math.PI/32);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let value=218+rand()*28+noise(x,y)*12;
    if(kind==='brick'){
      const row=Math.floor(y/32),joint=(x+(row%2)*32)%64;
      if(y%32<3||joint<3)value=135+rand()*20;
      else value+=Math.sin(row*3+Math.floor((x+(row%2)*32)/64)*7)*18;
    }else if(kind==='grass')value=155+rand()*75+noise(x,y)*22;
    else if(kind==='concrete')value-=Math.max(0,noise(x,y))*24;
    else if(kind==='paving'&&(x%128<2||y%128<2))value=140;
    else if(kind==='asphalt')value=176+rand()*64+noise(x,y)*9;
    else if(kind==='wood')value=195+Math.sin(y*.48+Math.sin(x*.07)*2)*20+rand()*20-(y%64<3?55:0);
    else if(kind==='bark')value=170+Math.sin(x*.35+Math.sin(y*.05))*35+rand()*20;
    else if(kind==='fabric')value=205+rand()*22-((x%4===0||y%4===0)?16:0)+noise(x,y)*13;
    else if(kind==='metal')value=225+rand()*12+Math.sin(y*.55)*8;
    else if(kind==='tile')value=y%32<3||(x+(Math.floor(y/32)%2)*16)%32<2?135:220+rand()*25;
    const i=(y*size+x)*4;image.data[i]=image.data[i+1]=image.data[i+2]=value;image.data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  if(kind==='concrete'||kind==='asphalt'||kind==='paving'){
    ctx.strokeStyle=kind==='asphalt'?'rgba(35,35,35,.32)':'rgba(65,65,65,.20)';
    ctx.lineWidth=1;
    for(let i=0;i<5;i++){
      let x=rand()*size,y=rand()*size;
      ctx.beginPath();ctx.moveTo(x,y);
      for(let j=0;j<7;j++){x+=(rand()-.5)*18;y+=rand()*9;ctx.lineTo(x,y)}
      ctx.stroke();
    }
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=4;
  return texture;
}

function sunsetTexture(){
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;
  const ctx=canvas.getContext('2d');
  const sky=ctx.createLinearGradient(0,0,0,512);
  sky.addColorStop(0,'#263345');sky.addColorStop(.32,'#6f6772');
  sky.addColorStop(.52,'#e49a62');sky.addColorStop(.65,'#aa6958');sky.addColorStop(1,'#49454b');
  ctx.fillStyle=sky;ctx.fillRect(0,0,1024,512);
  const glow=ctx.createRadialGradient(740,240,4,740,240,170);
  glow.addColorStop(0,'rgba(255,227,163,1)');glow.addColorStop(.09,'rgba(255,202,132,.95)');
  glow.addColorStop(.4,'rgba(255,155,76,.35)');glow.addColorStop(1,'rgba(255,155,76,0)');
  ctx.fillStyle=glow;ctx.fillRect(0,0,1024,512);
  let seed=3517;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  for(let i=0;i<100;i++){
    const x=rand()*1024,y=65+rand()*170,w=35+rand()*115,h=7+rand()*22;
    const cloud=ctx.createRadialGradient(0,0,0,0,0,1);
    cloud.addColorStop(0,'rgba(49,43,53,.30)');cloud.addColorStop(.6,'rgba(65,53,62,.15)');cloud.addColorStop(1,'rgba(65,53,62,0)');
    for(const offset of [-1024,0,1024]){
      ctx.save();ctx.translate(x+offset,y);ctx.scale(w,h);ctx.fillStyle=cloud;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.mapping=THREE.EquirectangularReflectionMapping;
  return texture;
}

// Bake a seamless cloud layer once per overcast sky, not every frame.
function paintOvercast(ctx){
  const layer=document.createElement('canvas');
  const width=layer.width=768,height=layer.height=192;
  const brush=layer.getContext('2d'),image=brush.createImageData(width,height);
  let seed=4821;
  const grid=Float32Array.from({length:256*256},()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296));
  function noise(u,v,period){
    const x=u*period,y=v*period*.46;
    const a=Math.floor(x),b=Math.floor(y),c=(a+1)%period;
    let t=x-a,r=y-b;t*=t*(3-2*t);r*=r*(3-2*r);
    const row=b*256;
    return (grid[row+a]*(1-t)+grid[row+c]*t)*(1-r)+(grid[row+256+a]*(1-t)+grid[row+256+c]*t)*r;
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=x/width,v=y/(height-1);
    const n=.44*noise(u,v,8)+.28*noise(u,v,16)+.16*noise(u,v,32)+.08*noise(u,v,64)+.04*noise(u,v,128);
    const density=clamp((n-.24)*2.15,0,1);
    const halo=Math.exp(-((u-.75)**2*200+(v-.684)**2*24));
    const haze=clamp((v-.75)*4,0,1);
    const light=17+(1-density)*(41+halo*65)+v*11;
    const k=(y*width+x)*4;
    image.data[k]=light*(1-haze)+83*haze;
    image.data[k+1]=(light+11)*(1-haze)+97*haze;
    image.data[k+2]=(light+25)*(1-haze)+112*haze;
    image.data[k+3]=255-(1-density)*halo*98;
  }
  brush.putImageData(image,0,0);
  ctx.drawImage(layer,0,0,2048,512);
}

export class SoloWorld {
  constructor(canvas,controls,callbacks,{seed,rivalCharacter,duel=false,coop=false,side='host',sensitivity=1,scopeSensitivity=.45,fireSensitivity=.75,moveSensitivity=1,town=false,map='default',initialMission='random',allyHealth=100,infiniteHealth=false}={}){
    this.allyHealth=allyHealth;this.infiniteHealth=infiniteHealth;
    this.map=town?'tambo':map;
    this.blackout=this.map==='blackout';
    this.town=this.map==='tambo';
    this.rural=ruralMaps.includes(this.map);
    this.mapLimits=this.rural?{x:4,z:this.map==='cocha'?2:4}:this.map==='default'?null:this.map==='peaje'?{x:4,z:8}:this.map==='ipiales'?{x:5,z:5}:this.map==='cartagena'||plazaMaps.includes(this.map)?{x:8,z:8}:{x:6,z:6};
    this.canvas=canvas;this.controls=controls;this.callbacks=callbacks;
    this.duel=duel;this.coop=coop;this.networked=duel||coop;this.authority=!coop||side==='host';this.peerAvatar=null;
    this.zombies=!duel&&initialMission==='zombies';
    this.localAlive=true;this.peerAlive=true;this.paused=false;this.crouching=false;this.crouchBlend=0;this.eyeHeight=EYE_HEIGHT;
    this.setSensitivity(sensitivity);
    this.setScopeSensitivity(scopeSensitivity);
    this.setFireSensitivity(fireSensitivity);this.setMoveSensitivity(moveSensitivity);
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:!mobileRuntime,powerPreference:'high-performance'});
    this.scene=new THREE.Scene();
    const skyTexture=sunsetTexture();
    this.scene.background=skyTexture;
    // El fondo conserva su resolución. La iluminación difusa requiere menos detalle.
    const reflection=document.createElement('canvas');
    reflection.width=256;reflection.height=128;
    reflection.getContext('2d').drawImage(skyTexture.image,0,0,256,128);
    const environment=new THREE.CanvasTexture(reflection);
    environment.colorSpace=skyTexture.colorSpace;
    environment.mapping=skyTexture.mapping;
    this.reflectionMap=environment;
    this.scene.environmentIntensity=.85;
    this.scene.fog=new THREE.Fog(0xb28b77,35,85);
    this.camera=new THREE.PerspectiveCamera(68,1,.08,180);
    this.camera.rotation.order='YXZ';
    this.camera.position.set(0,EYE_HEIGHT,0);
    this.flashlight=new THREE.SpotLight(0xfff3da,115,32,Math.PI/7,.68,1.45);
    this.flashlight.position.set(.14,-.12,-.18);
    this.flashlight.target.position.set(0,0,-12);
    this.flashlight.visible=this.blackout;
    this.camera.add(this.flashlight,this.flashlight.target);
    this.scene.add(this.camera);
    this.ambientLight=new THREE.HemisphereLight(0xc9c9e0,0x665044,1.8);
    this.scene.add(this.ambientLight);
    const sun=new THREE.DirectionalLight(0xffba83,2.5);
    sun.position.set(-25,12,8);this.scene.add(sun);
    this.sun=sun;this.sunset=skyTexture;this.lightCycle='';
    this.weatherOffset=Math.floor(Math.random()*5);
    this.lightning=new THREE.DirectionalLight(0xc4d8ff,0);this.lightning.position.set(-15,40,10);this.scene.add(this.lightning);
    this.streetLights=Array.from({length:4},()=>new THREE.PointLight(0xffd295,0,16,2));
    this.scene.add(...this.streetLights);
    this.box=new THREE.BoxGeometry(1,1,1);
    this.sphere=new THREE.SphereGeometry(1,9,6);
    this.soldierSphere=new THREE.SphereGeometry(1,graphics.segments,graphics.segments*2/3);
    this.soldierBox=new THREE.BoxGeometry(1,1,1,graphics.box,graphics.box,graphics.box);
    const roundedVertices=this.soldierBox.attributes.position;
    for(let i=0;i<roundedVertices.count;i++){
      const point=new THREE.Vector3().fromBufferAttribute(roundedVertices,i),inner=new THREE.Vector3(clamp(point.x,-.36,.36),clamp(point.y,-.36,.36),clamp(point.z,-.36,.36));
      const normal=point.sub(inner).normalize();point.copy(inner).addScaledVector(normal,.14);roundedVertices.setXYZ(i,point.x,point.y,point.z);
    }
    this.soldierBox.computeVertexNormals();
    this.cylinder=new THREE.CylinderGeometry(.75,1,1,8);
    this.materials={
      ground:new THREE.MeshStandardMaterial({color:0x646b65}),
      road:new THREE.MeshStandardMaterial({color:0x343e42}),
      wall:new THREE.MeshStandardMaterial({color:0x888b82}),
      trim:new THREE.MeshStandardMaterial({color:0x414e53}),
      crate:new THREE.MeshStandardMaterial({color:0x876d47}),
      armor:new THREE.MeshStandardMaterial({color:0x46544a}),
      dark:new THREE.MeshStandardMaterial({color:0x222a2e}),
      skin:new THREE.MeshStandardMaterial({color:0xb58b6f}),
      hostile:new THREE.MeshStandardMaterial({color:0xc34835}),
      uniform:new THREE.MeshStandardMaterial({color:0x4c5950}),
      glove:new THREE.MeshStandardMaterial({color:0x3a4240}),
      steel:new THREE.MeshStandardMaterial({color:0x929da6,metalness:.85,roughness:.23}),
      visor:new THREE.MeshStandardMaterial({color:0x27343b,metalness:.25,roughness:.3}),
      platform:new THREE.MeshStandardMaterial({color:0x557f83}),
      rail:new THREE.MeshStandardMaterial({color:0xc3964b}),
      foliage:new THREE.MeshStandardMaterial({color:0x526849}),
      supply:new THREE.MeshStandardMaterial({color:0x57d6aa,emissive:0x174d35}),
      ammo:new THREE.MeshStandardMaterial({color:0xd8ae55,emissive:0x514015}),
      grass:new THREE.MeshStandardMaterial({color:0x657c45}),
      leaves:new THREE.MeshStandardMaterial({color:0x3d683b}),
      leavesLight:new THREE.MeshStandardMaterial({color:0x77934e}),
      bark:new THREE.MeshStandardMaterial({color:0x655043}),
      pavement:new THREE.MeshStandardMaterial({color:0xa09b8b}),
      brick:new THREE.MeshStandardMaterial({color:0x977560}),
      glass:new THREE.MeshStandardMaterial({color:0x486574,metalness:.2,roughness:.25}),
      marking:new THREE.MeshStandardMaterial({color:0xd2cdb6})
    };
    this.materials.smoke=new THREE.MeshBasicMaterial({color:0x93999b,transparent:true,opacity:.16,depthWrite:false});
    this.materials.warSmoke=new THREE.MeshBasicMaterial({color:0x292b2c,transparent:true,opacity:.40,depthWrite:false});
    this.materials.fireGlow=new THREE.MeshBasicMaterial({color:0xff852c,transparent:true,opacity:.78,depthWrite:false});
    this.materials.fireCore=new THREE.MeshBasicMaterial({color:0xffdc76,transparent:true,opacity:.85,depthWrite:false});
    this.materials.waterSpray=new THREE.MeshBasicMaterial({color:0xbce5f6,transparent:true,opacity:.48,depthWrite:false});
    this.materials.scorch=new THREE.MeshStandardMaterial({color:0x292725,roughness:1});
    this.materials.bloodMark=new THREE.MeshStandardMaterial({color:0x682a2a,roughness:.94});
    this.materials.streetLamp=new THREE.MeshStandardMaterial({color:0xffe2ab,emissive:0xffc77a,emissiveIntensity:0});
    this.materials.gunMetal=new THREE.MeshStandardMaterial({color:0x414952,metalness:.82,roughness:.24});
    this.materials.vehicleGreen=new THREE.MeshPhysicalMaterial({color:0x46564b,metalness:.42,roughness:.28,clearcoat:.85,clearcoatRoughness:.18});
    this.materials.vehicleBrown=new THREE.MeshPhysicalMaterial({color:0x786045,metalness:.45,roughness:.3,clearcoat:.8,clearcoatRoughness:.2});
    this.materials.vehicleGlass=new THREE.MeshPhysicalMaterial({color:0x435765,metalness:.55,roughness:.12,clearcoat:1,clearcoatRoughness:.09});
    this.materials.slide=new THREE.MeshStandardMaterial({color:0xf05a29,metalness:.32,roughness:.32,emissive:0x531509,emissiveIntensity:.35});
    this.materials.dryEarth=new THREE.MeshStandardMaterial({color:0xa58b61,roughness:1});
    this.materials.mountain=new THREE.MeshStandardMaterial({color:0x647053,roughness:1,flatShading:true});
    this.materials.rock=new THREE.MeshStandardMaterial({color:0x82786a,roughness:1,flatShading:true});
    this.materials.mallGreen=new THREE.MeshStandardMaterial({color:0x77ae52,roughness:.55});
    this.materials.mallOrange=new THREE.MeshStandardMaterial({color:0xdc774b,roughness:.55});
    this.textures=[skyTexture,environment];
    regionalMaterials(this);
    preparePlaza(this);
    prepareDestinations(this);
    if(this.blackout)prepareBlackout(this);
    if(this.map==='peaje'){
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#184b4a';ctx.fillRect(0,0,512,128);
      ctx.strokeStyle='#e3e8e4';ctx.lineWidth=5;ctx.strokeRect(5,5,502,118);
      ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='900 45px system-ui';ctx.fillText('PEAJE PANAMERICANA',256,76,480);
      const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.textures.push(texture);
      this.materials.tollSign=new THREE.MeshBasicMaterial({map:texture});
    }
    if(this.map==='ipiales'){
      const signCanvas=document.createElement('canvas');signCanvas.width=512;signCanvas.height=192;
      const ctx=signCanvas.getContext('2d');ctx.fillStyle='#e9e8e4';ctx.fillRect(0,0,512,192);
      const colors=['#e2c34a','#bb624f','#6fae77','#63abc0','#b9c76f'];
      for(let i=0;i<5;i++){
        const a=i*Math.PI*2/5-Math.PI/2,b=a+Math.PI/5,c=a-Math.PI/5;
        ctx.fillStyle=colors[i];ctx.beginPath();ctx.moveTo(79+Math.cos(a)*67,96+Math.sin(a)*67);ctx.lineTo(79+Math.cos(b)*26,96+Math.sin(b)*26);ctx.lineTo(79,96);ctx.lineTo(79+Math.cos(c)*26,96+Math.sin(c)*26);ctx.closePath();ctx.fill();
      }
      ctx.strokeStyle='#ffffff';ctx.lineWidth=3;ctx.strokeRect(3,3,506,186);
      ctx.fillStyle='#172735';ctx.textAlign='center';ctx.shadowColor='#739bd2';ctx.shadowBlur=8;ctx.font='700 56px system-ui';ctx.fillText('Gran Plaza',329,88,340);ctx.font='italic 46px system-ui';ctx.fillText('Ipiales',329,140);ctx.shadowBlur=0;
      const sign=new THREE.CanvasTexture(signCanvas);sign.colorSpace=THREE.SRGBColorSpace;this.textures.push(sign);
      this.materials.mallSign=new THREE.MeshBasicMaterial({map:sign});
      for(const [key,label,sub,bg,fg] of [
        ['alkostoSign','ALKOSTO','Hiperahorro','#a62536','#ffffff'],
        ['cinemarkSign','CINEMARK','','#252323','#ff4545'],
        ['happySign','HAPPY CITY','','#e8b62d','#161616'],
        ['adidasSign','adidas','','#171717','#ffffff'],
        ['nikeSign','NIKE','','#141414','#ffffff'],
        ['koajSign','KOAJ','','#eeeeee','#151515'],
        ['tottoSign','TOTTO','','#f0d236','#222222'],
        ['popsSign','POPSY','','#a72457','#ffffff'],
        ['sportSign','SPORT LINE','','#263e60','#ffffff']
      ]){
        const canvas=document.createElement('canvas');canvas.width=512;canvas.height=144;
        const c=canvas.getContext('2d');const gradient=c.createLinearGradient(0,0,0,144);gradient.addColorStop(0,bg);gradient.addColorStop(1,key==='cinemarkSign'?'#110e0e':bg);c.fillStyle=gradient;c.fillRect(0,0,512,144);
        if(sub){c.fillStyle='#144a8c';c.fillRect(0,85,512,59)}
        c.strokeStyle=key==='cinemarkSign'?'#65242a':'#ffffff99';c.lineWidth=4;c.strokeRect(4,4,504,136);
        c.fillStyle=fg;c.textAlign='center';c.shadowColor=key==='cinemarkSign'?'#ff2424':'#0008';c.shadowBlur=key==='cinemarkSign'?14:4;c.font='900 66px system-ui';c.fillText(label,256,sub?70:95,470);c.shadowBlur=0;
        if(sub){c.font='800 38px system-ui';c.fillText(sub,256,128,460)}
        const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.textures.push(texture);
        this.materials[key]=new THREE.MeshBasicMaterial({map:texture});
      }
    }
    const badges=new Map(characters.map(group=>{
      const texture=new THREE.CanvasTexture(group.badge());
      texture.colorSpace=THREE.SRGBColorSpace;
      this.textures.push(texture);
      return [group.id,texture];
    }));
    this.botGroups=characters.filter(group=>group.bot).map(group=>group.id);
    this.enemyInsignias=characters.filter(group=>group.bot).map(group=>badges.get(group.id));
    const playerUniform=combatTexture(true),playerPatch=badges.get('soldier');
    this.textures.push(playerUniform);
    const insignia=this.enemyInsignias[0];
    this.materials.playerUniform=new THREE.MeshStandardMaterial({map:playerUniform,roughness:.95});
    this.materials.playerArmor=new THREE.MeshStandardMaterial({color:0xb4bf97,map:playerUniform,roughness:.9});
    this.materials.playerPatch=new THREE.MeshStandardMaterial({map:playerPatch,roughness:.85});
    this.materials.enemyInsignia=new THREE.MeshStandardMaterial({map:insignia,roughness:.75});
    this.materials.enemyRed=new THREE.MeshStandardMaterial({color:0xa91924,roughness:.9});
    for(const [name,kind,repeat] of surfaces){
      const map=surfaceTexture(kind);
      if(map){map.repeat.set(repeat,repeat);this.materials[name].map=map;this.textures.push(map)}
    }
    for(const [name,color] of [['white',0xeee8da],['yellow',0xd9ad45],['blue',0x5f8fb5],['tile',0xa8452f]]){
      this.materials[name]=this.materials.wall.clone();this.materials[name].color.set(color);
    }
    this.facadeMaterials=[this.materials.wall,this.materials.brick];
    for(const [i,color] of [0xc2af98,0x8c9eac,0xc3b25f,0xa6b69a,0xb98270,0xa59bb7,0x7d8f91,0xd5c9ac,0x815d50,0xb6a09a].entries()){
      const material=this.materials.wall.clone();material.color.setHex(color);
      this.materials['facade'+i]=material;this.facadeMaterials.push(material);
    }
    this.factionFlags=this.enemyInsignias.map((map,i)=>{
      const material=new THREE.MeshStandardMaterial({map,roughness:.9,side:THREE.DoubleSide});this.materials['factionFlag'+i]=material;return material;
    });
    this.graffitiMaterials=['ZONA 13','SIN MIEDO','RESISTE','CAOS','NO PASAR'].map((label,i)=>{
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
      const ctx=canvas.getContext('2d'),colors=['#dbddd0','#f7aa45','#6be4d4','#e55269','#99b8ff'];
      ctx.translate(256,128);ctx.rotate((i%2?1:-1)*.08);
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='italic 900 80px system-ui';
      ctx.strokeStyle='#191c21';ctx.lineWidth=13;ctx.strokeText(label,0,0,465);
      ctx.fillStyle=colors[i];ctx.fillText(label,0,0,465);
      ctx.globalAlpha=.8;ctx.strokeStyle=colors[i];ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(-210,53);ctx.lineTo(180,44);ctx.lineTo(212,30);ctx.stroke();
      for(let j=0;j<9;j++){const x=-180+j*44;ctx.fillRect(x,48,4,9+(j*17)%26)}
      const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.textures.push(texture);
      const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
      this.materials['graffiti'+i]=material;return material;
    });
    const roofTexture=surfaceTexture('tile');
    if(roofTexture){roofTexture.repeat.set(3,3);this.materials.tile.map=roofTexture;this.textures.push(roofTexture)}
    this.materials.gunMetal.map=this.materials.steel.map;
    this.materials.dryEarth.map=this.materials.ground.map;
    if(this.rural)prepareCountryside(this);
    if(this.town){
      this.forest=new THREE.Group();
      this.scene.add(this.forest);
      mountainRing(this);
    }
    // Suelo continuo detrás de los sectores activos, incluso al girar la cámara.
    const horizonMaterial=this.materials.horizon=new THREE.MeshLambertMaterial({
      color:this.rural?0x526637:this.map==='tambo'?0x977353:0x575e58
    });
    this.horizon=new THREE.Mesh(this.box,horizonMaterial);
    this.horizon.scale.set(420,.1,420);
    this.horizon.position.y=this.map==='aponte'?-3.72:(this.town||this.rural||this.map==='cartagena')?-.68:-.12;
    this.scene.add(this.horizon);

    this.chunks=new Map();this.bots=[];this.tracers=[];this.freeTracers=[];this.explosions=[];this.pendingBlasts=[];this.cameraShake=0;this.keys=new Set();this.joy={x:0,y:0};this.fireLook={x:0,y:0};this.gamepadInput={x:0,y:0,lookX:0,lookY:0,sprint:false};
    this.abort=new AbortController();this.ray=new THREE.Raycaster();
    this.visibilityCache=new VisibilityCache();this.wallRevision=0;this.decisionSlots=Infinity;
    this.unitBounds=new THREE.Sphere();
    this.renderFrustum=new THREE.Frustum();this.renderProjection=new THREE.Matrix4();
    this.yaw=0;this.pitch=0;this.kills=0;this.time=0;this.running=false;
    this.wave=1;this.waveKills=0;this.waveSize=this.zombies?8:INITIAL_SOLDIERS+(!this.networked&&dogWave(1)?5:0);this.waveSpawned=0;this.nextSpawn=1;
    this.dogsSpawned=0;
    this.trucks=[];this.turrets=[];this.reinforcementWave=0;
    this.spareTrucks=[];
    this.freeParticles=new Map();
    this.activeParticles=0;
    this.mission=null;this.missionWave=0;this.allies=[];
    this.attackDrones=[];this.droneBombs=[];this.grenades=[];this.dronesLaunched=0;this.nextDroneLaunch=18;
    this.missionPressed=false;
    this.initialMission=['rescue','recover','cylinder','vehicle'].includes(initialMission)?initialMission:null;
    this.squadContact=null;this.playerVelocity=new THREE.Vector3();
    this.visited=new Set(['0,0']);
    this.seed=Number.isInteger(seed)?seed>>>0:(Math.random()*0xffffffff)>>>0;this.collected=new Set();
    this.verticalSpeed=0;this.grounded=true;this.runningFast=false;this.jumpQueued=false;this.jumpsUsed=0;
    this.walkPhase=0;this.walkBlend=0;this.sprintBlend=0;
    this.moveVelocity=new THREE.Vector2();this.zoom=1;this.zoomTarget=1;
    this.weapon='revolver';this.weaponRevision=0;this.reloading=false;
    this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.bindControls();
    this.streamChunks(0,0);
    if(this.networked){
      const localX=coop?(side==='host'?-1.5:1.5):0,localZ=coop?0:(side==='host'?12:-12);
      const peerX=coop?-localX:0,peerZ=coop?0:-localZ;
      this.camera.position.set(localX,EYE_HEIGHT,localZ);
      this.yaw=coop||side==='host'?0:Math.PI;
      this.camera.rotation.y=this.yaw;
      if(duel){
        this.rivalCharacter=character(rivalCharacter);
        if(this.rivalCharacter.bot)this.setFactionBadge(badges.get(this.rivalCharacter.id));
      }
      this.peerAvatar=this.createSoldier(peerX,0,peerZ,true);
      this.peerAvatar.group.rotation.y=coop?Math.PI:side==='host'?0:Math.PI;
      this.peerPose={x:peerX,y:0,z:peerZ,yaw:coop?0:side==='host'?Math.PI:0,pitch:0,moving:0,grounded:true,verticalSpeed:0,reloading:false,crouch:0};
      this.peerAvatar.group.visible=true;
    }
    this.resize();
  }
  applyGraphics(){
    this.scene.environment=useReflections()?this.reflectionMap:null;
    this.streetLights.forEach((light,i)=>{light.visible=i<graphics.lights});
    this.renderScale=new AdaptiveRenderScale(innerWidth,innerHeight);
    this.renderer.setPixelRatio(this.renderScale.scale);
    this.pacer=new FramePacer(graphics.fps);
  }
  mesh(parent,mat,x,y,z,w,h,d){
    const mesh=new THREE.Mesh(this.box,mat);
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);return mesh;
  }
  generate(cx,cz){
    if(this.mapLimits&&(Math.abs(cx)>this.mapLimits.x||Math.abs(cz)>this.mapLimits.z))return;
    const key=cx+','+cz;
    if(this.chunks.has(key))return;
    let seed=(this.seed^Math.imul(cx,0x9e3779b1)^Math.imul(cz,0x85ebca6b))>>>0;
    const variation=(min,max)=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return min+(max-min)*seed/4294967296;
    };
    const group=new THREE.Group(),walls=[],supplies=[],roofs=[],smoke=[],lamps=[],effects=[];
    const originX=cx*SECTOR,originZ=cz*SECTOR;
    const solid=(x,y,z,w,h,d,mat)=>{
      const mesh=this.mesh(group,mat,x,y,z,w,h,d);
      walls.push({mesh,x,z,w,d,bottom:y-h/2,top:y+h/2});return mesh;
    };
    const rock=(x,z,w,h,d)=>{
      const mesh=new THREE.Mesh(this.sphere,this.materials.rock);
      mesh.position.set(x,h*.42,z);mesh.scale.set(w/2,h*.58,d/2);group.add(mesh);
      walls.push({mesh,x,z,w:w*.82,d:d*.82,bottom:0,top:h*.85});
    };
    const ramp=(axis,start,end,side,width,from,to,slide=false,material=null)=>{
      const x=axis==='x'?(start+end)/2:side;
      const z=axis==='z'?(start+end)/2:side;
      const w=axis==='x'?Math.abs(end-start):width,d=axis==='z'?Math.abs(end-start):width;
      const meta={x,z,w,d,bottom:Math.min(from,to)-RAMP_THICKNESS,top:Math.max(from,to),ramp:{axis,start,end,from,to,slide}};
      const vertices=[];
      for(const upper of [false,true])for(const [dx,dz] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        const px=x+dx*w/2,pz=z+dz*d/2;
        vertices.push(px,wallTop(meta,px,pz)-(upper?0:RAMP_THICKNESS),pz);
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      geometry.setIndex([0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0]);
      geometry.computeVertexNormals();
      const mesh=new THREE.Mesh(geometry,material||(slide?this.materials.slide:this.materials.platform));mesh.userData.rampGeometry=true;group.add(mesh);
      walls.push({...meta,mesh});
      if(!slide){
        const count=Math.max(1,Math.ceil(Math.abs(end-start)/.5));
        const steps=new THREE.InstancedMesh(this.box,material||this.materials.steel,count),matrix=new THREE.Matrix4();
        for(let i=0;i<count;i++){
          const t=(i+.5)/count,along=start+(end-start)*t;
          matrix.makeScale(axis==='x'?.12:width*.94,.055,axis==='z'?.12:width*.94);
          matrix.setPosition(axis==='x'?along:side,from+(to-from)*t+.035,axis==='z'?along:side);
          steps.setMatrixAt(i,matrix);
        }
        steps.computeBoundingSphere();group.add(steps);
      }else{
        // Flecha sobre la superficie, apuntando al extremo bajo de la rampa.
        const length=Math.abs(end-start),direction=Math.sign(start-end)*Math.sign(to-from),center=(start+end)/2;
        const a=Math.min(length*.33,2.8),b=width*.36;
        const shape=[[-a,-b*.36],[a*.05,-b*.36],[a*.05,-b],[a,0],[a*.05,b],[a*.05,b*.36],[-a,b*.36]];
        const positions=[];
        for(const [along,lateral] of shape){
          const coordinate=center+direction*along,px=axis==='x'?coordinate:side+lateral,pz=axis==='z'?coordinate:side+lateral;
          positions.push(px,wallTop(meta,px,pz)+.045,pz);
        }
        const arrowGeometry=new THREE.BufferGeometry();arrowGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));arrowGeometry.setIndex([0,1,5,0,5,6,2,3,4]);arrowGeometry.computeVertexNormals();
        this.materials.slideArrow??=new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2});
        const arrow=new THREE.Mesh(arrowGeometry,this.materials.slideArrow);arrow.userData.rampGeometry=true;group.add(arrow);
      }
    };
    // El Tambo: eje largo (x), eje transversal (z), plaza e iglesia al norte.
    const localPlaza=(this.map==='cartagena'||plazaMaps.includes(this.map))&&cx===0&&cz===-1;
    const tamboSite=this.town&&tamboSector(cx,cz);
    const regional=tamboSite||destinationSector(this.map,cx,cz);
    const reservedDistrict=regional||district(this,cx,cz);
    const mallApproach=this.map==='ipiales'&&cx===0&&Math.abs(cz)===2;
    const plaza=this.town&&cx===0&&cz===-1;
    const roadMap=this.map==='peaje';
    const urban=this.rural||roadMap?false:!this.town||plaza||(Math.abs(cz)<=3&&Math.abs(cx)<=8)||(Math.abs(cx)<=2&&Math.abs(cz)<=3);
    const dry=roadMap&&Math.sin(cz*.65+cx*.4)>.3;
    if(this.town&&cx===2&&cz===2)terrainFloor(group,this.materials.pavement,originX,originZ,poolFloor);
    else if(this.map==='aponte'&&cx===0&&cz>=1&&cz<=3)terrainFloor(group,this.materials.field,originX,originZ,schoolHeight);
    else if(this.map==='cartagena'&&regional&&cx<0)terrainFloor(group,this.materials.field??this.materials.dryEarth,originX,originZ,bayHeight);
    else if(this.map==='cocha'&&(cz<0||cx===0))terrainFloor(group,this.materials.field,originX,originZ,cochaHeight);
    else if(this.map==='mocoa'&&cz===-1)terrainFloor(group,this.materials.field,originX,originZ,riverBed);
    else this.mesh(group,this.rural?this.materials.field:urban?this.materials.pavement:dry?this.materials.dryEarth:this.materials.grass,originX,-.16,originZ,SECTOR,.3,SECTOR);
    // Keep a level, open yard instead of generating buildings beneath the fort.
    if(this.mission?.fortKey===key&&!this.mission.done){
      const floors=[...group.children];
      this.mesh(group,this.materials.pavement,originX,.005,originZ,26,.025,26);
      this.mesh(group,this.materials.road,originX,.01,originZ+14,5,.035,8);
      freezeStaticChunk(group,new Set());
      const renderBounds=new THREE.Box3().setFromObject(group);
      this.scene.add(group);
      this.chunks.set(key,{group,walls,lifts:[],supplies,roofs,smoke,lamps,effects,floors,renderBounds,cx,cz});
      return;
    }
    if(urban&&!plaza&&!regional&&this.map!=='ipiales'){
    this.mesh(group,this.materials.road,originX,.005,originZ,8,.025,SECTOR);
    this.mesh(group,this.materials.road,originX,.004,originZ,SECTOR,.025,8);
    for(let k=-3;k<=3;k++)if(k!==0){
      this.mesh(group,this.materials.marking,originX,.025,originZ+k*5,.12,.015,2.5);
      this.mesh(group,this.materials.marking,originX+k*5,.025,originZ,2.5,.015,.12);
    }
    }
    const decoration=[],trees=[],wheels=[];
    const decor=(geometry,mat,x,y,z,w,h,d,yaw=0,pitch=0)=>decoration.push({geometry,mat,x,y,z,w,h,d,yaw,pitch});
    if(urban&&!plaza&&!regional&&this.map!=='ipiales')for(const sx of [-1,1])for(const sz of [-1,1]){
      const lx=originX+sx*5.2,lz=originZ+sz*5.2;
      decor(this.cylinder,this.materials.trim,lx,1.9,lz,.07,3.8,.07);
      decor(this.box,this.materials.trim,lx-sx*.45,3.74,lz,1,.09,.09);
      decor(this.box,this.materials.streetLamp,lx-sx*.85,3.68,lz,.36,.12,.28);
      lamps.push(new THREE.Vector3(lx-sx*.85,3.6,lz));
      for(let stripe=-2;stripe<=2;stripe++){
        if(sx===1)decor(this.box,this.materials.marking,originX+stripe*1.25,.027,originZ+sz*3.2,.65,.012,1.5);
        if(sz===1)decor(this.box,this.materials.marking,originX+sx*3.2,.028,originZ+stripe*1.25,1.5,.012,.65);
      }
    }
    const tree=(x,z)=>{
      const h=variation(3.2,5.5),r=variation(1.25,1.9);
      const trunk=solid(x,h*.32,z,.45,h*.64,.45,this.materials.bark),first=decoration.length;
      decor(this.sphere,this.materials.leaves,x,h*.78,z,r,h*.43,r);
      decor(this.sphere,this.materials.leavesLight,x+r*.48,h*.64,z+.35,r*.75,r*.78,r*.75);
      decor(this.sphere,this.materials.leaves,x-r*.45,h*.70,z-.35,r*.8,r*.82,r*.8);
      trees.push({x,z,h,r,trunk,parts:decoration.slice(first)});
    };
    const fence=(x,z,horizontal)=>{
      for(const side of [-1,1]){
        const px=x+(horizontal?side*2.4:0),pz=z+(horizontal?0:side*2.4);
        solid(px,.55,pz,horizontal?3.8:.28,1.1,horizontal?.28:3.8,this.materials.brick);
        for(let k=-1;k<=1;k++){
          decor(this.box,this.materials.trim,px+(horizontal?k*1.55:0),.85,pz+(horizontal?0:k*1.55),.18,1.7,.18);
        }
      }
    };
    const houses=[];
    const building=(x,z,bw,bd,h,side)=>{
      houses.push({x,z,w:bw,d:bd,h,face:z>originZ?-1:1});
      solid(x,h/2,z,bw,h,bd,this.rural?this.materials.wood:this.facadeMaterials[Math.floor(variation(0,this.facadeMaterials.length))]);
      solid(x,h+.12,z,bw+.25,.24,bd+.25,this.materials.trim);
      const roof=h+.24;
      roofs.push({x,z,y:roof,w:bw,d:bd});
      for(let floor=1.5;floor<h-1;floor+=1.8){
        for(const offset of [-bw*.27,0,bw*.27]){
          decor(this.box,this.materials.glass,x+offset,floor,z-bd/2-.025,Math.min(1.15,bw*.2),.95,.06);
        }
        for(const offset of [-2.3,0,2.3])decor(this.box,this.materials.glass,x+side*(bw/2+.025),floor,z+offset,.06,.95,1.15);
      }
      decor(this.box,this.materials.dark,x,1,z-bd/2-.03,1.5,2,.08);
      const rampX=x+side*(bw/2+1.16),end=z+bd/2-1;
      ramp('z',end-11,end,rampX,2.05,0,roof);
      // El descansillo une la parte superior de la rampa con el tejado.
      const landing=solid(x+side*(bw/2+1.165),roof-.12,end+.8,2.08,.24,1.6,this.materials.platform);landing.userData.accessLanding=true;
      if(!this.rural)solid(x+side*bw*.21,roof+.3,z-2,1.25,.6,1.35,this.materials.trim);
      return {x,z,bw,bd,roof};
    };
    // Torre alta de varios pisos.
    const towerAccess=new Map();
    const tower=(x,z,bw,bd,h)=>{
      // Una azotea transitable debe caber con su acceso dentro del mismo sector.
      h=(h>=28?10:h>=17?7:6)*2.8;
      solid(x,h/2,z,bw,h,bd,this.facadeMaterials[Math.floor(variation(0,this.facadeMaterials.length))]);
      solid(x,h+.12,z,bw+.25,.24,bd+.25,this.materials.trim);
      solid(x,h+.84,z,bw*.32,1.2,bd*.3,this.materials.trim);
      const roof={x,z,y:h+.24,w:bw,d:bd};roofs.push(roof);
      if(h>=25)towerAccess.set(roof,()=>{
        // Cuatro tramos y descansillos rodean la fachada hasta la cima.
        const width=1.8,half=width/2,rx=bw/2+1.05,rz=bd/2+1.05;
        const corners=[[x-rx,z-rz],[x+rx,z-rz],[x+rx,z+rz],[x-rx,z+rz],[x-rx,z-rz]];
        for(let i=0;i<4;i++){
          const [ax,az]=corners[i],[bx,bz]=corners[i+1],axis=i%2===0?'x':'z';
          const a=axis==='x'?ax:az,b=axis==='x'?bx:bz,sign=Math.sign(b-a),from=roof.y*i/4,to=roof.y*(i+1)/4;
          ramp(axis,a+sign*half,b-sign*half,axis==='x'?az:ax,width,from,to);
          const landing=solid(bx,to-.12,bz,width,.24,width,this.materials.platform);landing.userData.accessLanding=true;
        }
        const bridge=solid(x-rx+1.0,roof.y-.12,z-rz,2.2,.24,width,this.materials.platform);bridge.userData.accessLanding=true;
        roof.accessible=true;
      });
      for(let floor=1.5;floor<h-.8;floor+=2.8){
        for(const face of [-1,1]){
          for(const offset of [-bw*.27,0,bw*.27])decor(this.box,this.materials.glass,x+offset,floor,z+face*(bd/2+.025),1.15,.95,.06);
          for(const offset of [-2.3,0,2.3])decor(this.box,this.materials.glass,x+face*(bw/2+.025),floor,z+offset,.06,.95,1.15);
        }
      }
    };
    const factory=(x,z)=>{
      const h=variation(4.5,6.5);
      solid(x,h/2,z,10,h,9,this.materials.brick);
      solid(x,h+.15,z,10.4,.3,9.4,this.materials.platform);
      roofs.push({x,z,y:h+.3,w:10,d:9});
      for(const side of [-1,1]){
        const sx=x+side*3.1,sz=z+2.6,top=h+variation(5,9);
        solid(sx,(top+h)/2,sz,1.35,top-h,1.35,this.materials.trim);
        solid(sx,top-.12,sz,1.6,.35,1.6,this.materials.steel);
        for(let i=0;i<5;i++){
          const puff=new THREE.Mesh(this.sphere,this.materials.smoke);
          group.add(puff);smoke.push({puff,x:sx,y:top,z:sz,phase:i/5});
        }
      }
      for(const offset of [-3,0,3])decor(this.box,this.materials.glass,x+offset,h*.65,z-4.53,1.7,1.3,.06);
      decor(this.box,this.materials.dark,x,1.5,z-4.55,3.4,3,.08);
      for(const offset of [-3.5,3.5])solid(x+offset,.65,z-5.5,1.5,1.3,1.4,this.materials.crate);
    };
    const parked=[],car=(x,y,z)=>parked.push({x,y,z});
    const placeCar=(x,y,z,burnt=false)=>{
      const m=this.materials;
      m.hidden??=new THREE.MeshBasicMaterial({visible:false});
      m.carPaints??=[0xc4161c,0xf1f3f4,0xaab2b9,0x1757a6,0x17191d,0xe0a100].map(color=>new THREE.MeshPhysicalMaterial({color,metalness:.55,roughness:.25,clearcoat:1,clearcoatRoughness:.1}));
      // Perfil lateral de cada modelo: [posición a lo largo, altura].
      this.carModels??=[
        {cabin:[[-.75,1],[-.4,1.66],[.55,1.66],[.7,1]],hood:1.05,roof:[.08,1,1.7],pickup:true},
        {cabin:[[-.75,1.05],[-.52,1.84],[1.66,1.84],[1.8,1.05]],hood:1.12,roof:[.57,2.15,1.88],suv:true},
        {cabin:[[-.85,.88],[-.25,1.45],[.65,1.45],[1.35,.9]],hood:.94,roof:[.2,.8,1.49]},
        {cabin:[[-.95,.9],[-.45,1.45],[.15,1.6],[.85,1.45],[1.55,.9]],hood:.96,roof:[.15,.5,1.62]}
      ];
      const shape=(points,width)=>{
        const outline=new THREE.Shape(points.map(([u,v])=>new THREE.Vector2(u,v)));
        const geometry=new THREE.ExtrudeGeometry(outline,{depth:width-.16,bevelThickness:.08,bevelSize:.05,bevelSegments:3});
        return geometry.rotateY(-Math.PI/2).translate((width-.16)/2,0,0);
      };
      if(burnt)prepareWrecks(this);
      const pick=Math.abs(Math.round(x*7+z*13+y*3)),model=this.carModels[pick%4];
      const paint=burnt?m.wreckPaint[pick%3]:m.carPaints[(pick*5+1)%6];
      model.body??=shape([[-1.75,.36],[-1.8,.7],[-1.6,model.hood-.1],[-.75,model.hood],[1.7,model.hood],[1.8,.75],[1.75,.36]],1.72);
      model.glass??=shape(model.cabin,1.5);
      this.tireGeometry??=new THREE.CylinderGeometry(.5,.5,1,22);
      this.axleGeometry??=this.tireGeometry.clone().rotateZ(Math.PI/2);
      solid(x,y+.5,z,1.8,.65,3.6,m.hidden);
      solid(x,y+1.04,z+.12,1.55,.55,1.85,m.hidden);
      if(burnt){
        model.wreckBody??=wreckGeometry(model.body);
        model.wreckWindows??=wreckGeometry(model.glass);
        for(const side of [-1,1]){
          const edge=x+side*.875;
          decor(this.box,m.dark,edge,y+.64,z+.1,.025,.54,.022);
          decor(this.box,m.steel,edge,y+.82,z-.09,.04,.038,.18);
          decor(this.box,m.dark,edge,y+.39,z,.055,.08,1.62);
        }
      }
      for(const [geometry,mat] of [[burnt?model.wreckBody:model.body,paint],[burnt?model.wreckWindows:model.glass,burnt?m.wreckGlass:m.vehicleGlass]]){
        const part=new THREE.Mesh(geometry,mat);part.position.set(x,y,z);group.add(part);
      }
      const [middle,length,top]=model.roof;
      decor(this.box,paint,x,y+top,z+middle,1.42,.09,length);
      decor(this.box,paint,x,y+(model.hood+top)/2,z+middle,1.53,top-model.hood,.11);
      for(const dx of [-.84,.84])for(const dz of [-1.17,1.17]){
        for(const [mat,out,size,thick] of [[m.dark,0,.74,.28],[m.steel,.16,.44,.05],[m.dark,.19,.17,.03]]){
          wheels.push({geometry:this.axleGeometry,mat,x:x+dx+Math.sign(dx)*out,y:y+.37,z:z+dz,w:thick,h:size,d:size});
        }
        decor(this.box,m.dark,x+dx,y+.79,z+dz,.2,.1,.92);
      }
      for(const dx of [-.56,.56]){
        decor(this.box,burnt||this.blackout?m.dark:m.streetLamp,x+dx,y+.72,z-1.86,.44,.13,.06);
        decor(this.box,this.blackout?m.dark:m.hostile,x+dx,y+.76,z+1.86,.4,.13,.06);
      }
      decor(this.box,m.dark,x,y+.68,z-1.85,.56,.2,.06);
      decor(this.box,m.dark,x,y+.42,z-1.84,1.68,.2,.14);
      decor(this.box,m.dark,x,y+.42,z+1.84,1.68,.2,.14);
      decor(this.box,m.white,x,y+.62,z+1.88,.46,.16,.03);
      for(const dx of [-.92,.92])decor(this.box,paint,x+dx,y+model.hood+.06,z-.68,.14,.1,.2);
      if(model.pickup){
        for(const dx of [-.8,.8])decor(this.box,paint,x+dx,y+1.2,z+1.22,.1,.28,1.1);
        decor(this.box,paint,x,y+1.2,z+1.75,1.7,.28,.09);
        for(const dx of [-.66,.66])decor(this.box,m.steel,x+dx,y+1.36,z+.82,.08,.6,.08);
        decor(this.box,m.steel,x,y+1.66,z+.82,1.4,.08,.08);
      }
      if(model.suv){
        for(const dx of [-.62,.62])decor(this.box,m.steel,x+dx,y+1.98,z+.57,.07,.07,1.9);
        const spare=new THREE.Mesh(this.tireGeometry,m.dark);spare.position.set(x,y+1,z+1.97);spare.rotation.x=Math.PI/2;spare.scale.set(.66,.22,.66);group.add(spare);
        for(const dx of [-.9,.9])decor(this.box,m.steel,x+dx,y+.3,z,.16,.07,1.5);
      }
      return paint;
    };
    // Estacionamiento: se entra por delante o por detrás; rampa a la azotea.
    const parking=(x,z,bw,bd,side)=>{
      const roof=3.44;
      solid(x,roof-.12,z,bw,.24,bd,this.materials.platform);
      for(const wx of [-1,1]){
        solid(x+wx*(bw/2-.15),1.6,z,.3,3.2,bd,this.materials.wall);
      }
      for(const face of [-1,1]){
        decor(this.box,this.materials.marking,x,3,z+face*(bd/2+.03),bw*.7,.25,.06);
      }
      for(const slot of [-3,0,3])decor(this.box,this.materials.marking,x-side*2.2,.03,z+slot,2.6,.02,.1);
      car(x-2.4,0,z-2,this.materials.crate);
      car(x+2.4,0,z+1.8,this.materials.trim);
      car(x-side*2.4,roof,z-2.2,this.materials.trim);
      car(x-side*2.4,roof,z+2,this.materials.crate);
      const rampX=x+side*(bw/2+1.16),end=z+bd/2-1;
      ramp('z',end-9,end,rampX,2.05,0,roof);
      const landing=solid(x+side*(bw/2+1.1),roof-.12,end+.8,2.2,.24,1.6,this.materials.platform);landing.userData.accessLanding=true;
      roofs.push({x,z,y:roof,w:bw,d:bd});
    };
    if(this.rural){
      landscape(this,{cx,cz,originX,originZ,decor,solid,ramp,tree,rock,building,variation});
    }else if(roadMap){
      if(cx===0){
        this.mesh(group,this.materials.road,originX,.025,originZ,12,.035,36);
        for(const z of [-14,-7,0,7,14])decor(this.box,this.materials.marking,originX,.05,originZ+z,.17,.02,3.2);
        for(const side of [-1,1]){
          decor(this.box,this.materials.marking,originX+side*5.5,.05,originZ,.12,.02,36);
          for(const z of [-12,0,12]){
            const x=originX+side*6.8;
            decor(this.box,this.materials.steel,x,.65,originZ+z,.14,1.25,.14);
            decor(this.box,this.materials.steel,x,.82,originZ+z,.16,.18,9);
          }
        }
      }
      if(cx===0&&cz===-1){
        const m=this.materials;
        this.mesh(group,m.road,originX,.04,originZ,32,.06,32);
        solid(originX,6.1,originZ,32,.55,12,m.platform);
        solid(originX,6.55,originZ,32,.35,12,m.trim);
        this.mesh(group,m.tollSign,originX,6.15,originZ+6.1,12,2.5,.045);
        this.mesh(group,m.tollSign,originX,6.15,originZ-6.1,12,2.5,.045).rotation.y=Math.PI;
        for(const x of [-15,-9,-3,3,9,15]){
          solid(originX+x,2.9,originZ-5,.55,5.8,.55,m.steel);
          solid(originX+x,2.9,originZ+5,.55,5.8,.55,m.steel);
        }
        for(const [i,x] of [-12,-6,0,6,12].entries()){
          const bx=originX+x-1.7;
          solid(bx,.24,originZ,2.4,.48,8,m.wall);
          solid(bx,1.35,originZ,1.8,2.2,2.6,m.white);
          for(const side of [-1,1])decor(this.box,m.vehicleGlass,bx+side*.92,1.8,originZ,.04,.95,1.9);
          solid(bx,2.65,originZ,2.1,.4,2.9,m.trim);
          solid(bx,.85,originZ+3.1,.4,1.7,.4,m.steel);
          decor(this.box,m.hostile,bx+1.5,1.48,originZ+3.1,2.8,.12,.13);
          for(const offset of [-9,-12,9,12])decor(this.box,m.marking,originX+x+2.9,.08,originZ+offset,.12,.02,2.2);
          decor(this.box,i%2?m.supply:m.streetLamp,originX+x,5.75,originZ+5.9,.5,.27,.15);
          decor(this.box,m.streetLamp,originX+x,5.79,originZ,2.8,.12,.4);
          lamps.push(new THREE.Vector3(originX+x,5.6,originZ));
        }
        for(const side of [-1,1]){
          rock(originX+side*15,originZ+12,2.2,1.6,2.4);
          solid(originX+side*13,.55,originZ-12,3,.9,.6,m.wall);
        }
      }else if(Math.abs(cx)===1&&cz===-1){
        const m=this.materials,side=Math.sign(cx),x=originX-side*6;
        this.mesh(group,m.pavement,originX,.03,originZ,32,.04,32);
        solid(x,2.4,originZ-6,12,4.8,10,m.white);
        solid(x,5,originZ-6,12.5,.4,10.5,m.trim);
        for(const offset of [-4,0,4])decor(this.box,m.vehicleGlass,x+offset,2.3,originZ-.97,2.1,1.65,.06);
        solid(x+side*9,1.6,originZ+8,5,3.2,7,m.brick);
        for(const offset of [-6,0,6]){
          car(x+offset,0,originZ+8,m.vehicleGreen);
          decor(this.box,m.marking,x+offset,.06,originZ+5,3.1,.02,.14);
        }
        for(const offset of [-12,12])rock(originX+side*10,originZ+offset,3,2,3);
      }else if(cx===0){
        for(const side of [-1,1]){
          if(!dry)for(const offset of [-13,-8,-3,4,10,15])tree(originX+side*11,originZ+offset);
          const scenery=variation(0,1);
          if(scenery<.28){solid(originX+side*12,1.7,originZ+5,5,3.4,5,this.materials.brick);solid(originX+side*12,3.55,originZ+5,5.5,.3,5.5,this.materials.tile)}
          else if(scenery<.51){car(originX+side*10,0,originZ+6,this.materials.crate);solid(originX+side*14,.7,originZ-5,2,1.4,2,this.materials.crate)}
          else if(scenery<.73){solid(originX+side*13,.6,originZ+3,5,1.2,.55,this.materials.wall);solid(originX+side*15,.6,originZ-4,.55,1.2,5,this.materials.wall)}
          for(const offset of [-10,0,11])rock(originX+side*variation(8.5,14),originZ+offset,variation(2,3.8),variation(1.2,2.6),variation(1.8,3.5));
        }
      }else{
        for(let i=0;i<(dry?5:17);i++){
          const x=originX+variation(-15,15),z=originZ+variation(-15,15);
          if(dry)rock(x,z,variation(1.6,4),variation(.9,2.7),variation(1.6,3.8));
          else tree(x,z);
        }
      }
    }else if(tamboSite){
      tamboLandmarks(this,{cx,cz,decor,solid,tree,ramp,lamps,variation});
    }else if(regional){
      destination(this,{cx,cz,solid,decor,tree,ramp,variation});
    }else if(this.map==='ipiales'){
      if(Math.abs(cx)<=1&&Math.abs(cz)<=1){
        const m=this.materials;
        if(cx===0&&cz===0){
          decor(this.box,m.toLajas,0,4.52,-11,8,1.21,.16);
          decor(this.box,m.toBridge,0,4.52,11,8,1.21,.16);
          for(const x of [-3.7,3.7])for(const z of [-11,11])decor(this.box,m.steel,x,6,z,.05,2,.05);
        }
        // Stop the slabs inside the perimeter wall. Flush outer edges compete
        // with the facade in the depth buffer, especially at grazing angles.
        const front=originZ-18+(cz===-1 ? .8 : 0);
        const back=originZ+18-(cz===1 ? .8 : 0);
        const slabStart=front-(cz===-1 ? .2 : 0),slabEnd=back+(cz===1 ? .2 : 0);
        const floorWidth=36-Math.abs(cx)*.6;
        this.mesh(group,m.pavement,originX-cx*.3,.045,(slabStart+slabEnd)/2,floorWidth,.08,slabEnd-slabStart);
        solid(originX,7.2,originZ,36,.4,36,m.trim);
        if(Math.abs(cx)===1)solid(originX+cx*17.6,3.5,(front+back)/2,.8,7,back-front,m.white);
        if(Math.abs(cz)===1){
          const facadeZ=originZ+Math.sign(cz)*17.6;
          for(const side of [-1,1])solid(originX+side*11.5,3.5,facadeZ,13,7,.8,m.white);
          solid(originX,5.1,facadeZ,10,3.8,.8,m.white);
          const sign=this.mesh(group,m.mallSign,originX,5.1,facadeZ+Math.sign(cz)*.46,9.5,3,.04);
          if(cz<0)sign.rotation.y=Math.PI;
          if(cx!==0){
            const advertising=this.mesh(group,cx<0?m.alkostoSign:m.cinemarkSign,originX,5.25,facadeZ+Math.sign(cz)*.5,8,2.3,.04);
            if(cz<0)advertising.rotation.y=Math.PI;
            sign.visible=false;
          }
        }
        // Deja un hueco real en el suelo superior para cada escalera.
        for(const side of [-1,1]){
          const x=originX+side*10,stairX=x+side*1.05;
          const left=x-3.5,right=x+3.5,holeLeft=stairX-1.25,holeRight=stairX+1.25;
          const holeStart=originZ-1.1,holeEnd=originZ+8.5;
          solid(x,3.15,(slabStart+holeStart)/2,7,.3,holeStart-slabStart,m.pavement);
          solid(x,3.15,(holeEnd+slabEnd)/2,7,.3,slabEnd-holeEnd,m.pavement);
          solid((left+holeLeft)/2,3.15,(holeStart+holeEnd)/2,holeLeft-left,.3,holeEnd-holeStart,m.pavement);
          solid((holeRight+right)/2,3.15,(holeStart+holeEnd)/2,right-holeRight,.3,holeEnd-holeStart,m.pavement);
        }
        for(const side of [-1,1]){
          const x=originX+side*10,z=originZ;
          const m=this.materials;
          // Interior ficticio con un atrio abierto y circulación en dos niveles.
          this.mesh(group,m.pavement,x,.05,z,14,.1,28);
          if(cz===0&&cx===0)this.mesh(group,m.mallSign,x,5.3,z+14.04,7.4,2.78,.025);
          const balcony=x+side*4.7;
          // The main slab already covers the landing up to x ± 3.5.
          solid(x+side*5.125,3.15,z,3.25,.3,26,m.pavement);
          roofs.push({x:balcony,z:z-5,y:3.3,w:3.8,d:6,indoor:true,accessible:true});
          solid(balcony-side*1.95,3.85,z-8,.12,1.1,10,m.mallGreen);
          solid(balcony-side*1.95,3.85,z+7.5,.12,1.1,11,m.mallGreen);
          // Rampa transitable con apariencia de escalera mecánica.
          const stairX=x+side*1.05;
          ramp('z',z+8,z-1,stairX,1.9,0,3.3);
          const anchor=cx===0?(cz===-1?(side<0?'alkosto':null):cz===0&&side>0?'cinemark':cz===1&&side<0?'happy':null):null;
          const names=['adidasSign','nikeSign','koajSign','tottoSign','popsSign','sportSign'];
          for(const offset of [-10,-4,2,8]){
            if(!anchor){
              for(const edge of [-1,1])solid(x+side*5.9,1.05,z+offset+edge*1.65,1.1,2.1,1.1,m.glass);
              solid(x+side*6.65,1.15,z+offset,.3,2.3,4.5,m.wall);
              const shop=this.mesh(group,m[names[Math.floor(variation(0,names.length))]],x+side*5.22,2.15,z+offset,4.1,.65,.04);
              shop.rotation.y=-side*Math.PI/2;
            }
            decor(this.box,m.streetLamp,x,6.85,z+offset,2.8,.12,.4);
          }
          if(anchor){
            const brand=m[anchor==='alkosto'?'alkostoSign':anchor==='cinemark'?'cinemarkSign':'happySign'];
            const entrance=x-side*2;
            solid(entrance,1.25,z-9,.45,2.5,9,m.wall);
            solid(entrance,1.25,z+9,.45,2.5,9,m.wall);
            const shopSign=this.mesh(group,brand,entrance-side*.29,2.55,z,6.7,.85,.04);
            shopSign.rotation.y=-side*Math.PI/2;
            for(const offset of [-8,-4,4,8]){
              if(anchor==='alkosto'){
                for(const depth of [.5,3]){
                  const shelf=x+side*depth;
                  solid(shelf,.8,z+offset,.95,1.6,2.6,m.steel);
                  for(const height of [.35,.85,1.35]){
                    decor(this.box,m.white,shelf,height,z+offset,1.15,.09,2.65);
                    for(const dz of [-.9,-.3,.3,.9])decor(this.box,dz<0?m.crate:m.mallOrange,shelf,height+.18,z+offset+dz,.52,.29,.43);
                  }
                }
              }else if(anchor==='cinemark'){
                for(const depth of [.5,3])solid(x+side*depth,.65,z+offset,1.4,1.3,.7,m.hostile);
              }else{
                solid(x+side*1.4,1.05,z+offset,1.1,2.1,1.2,m.mallOrange);
                decor(this.box,m.supply,x+side*.8,1.45,z+offset,.05,.7,.8);
              }
            }
          }
          for(const offset of (anchor?[]:cz%2===0?[-10,1,10]:[-7,7])){
            const tx=x-side*4.8,tz=z+offset;
            solid(tx,.85,tz,cz===-2?2.3:1.5,.15,1.1,m.crate);
            solid(tx,.4,tz,.25,.8,.25,m.steel);
            for(const dz of [-1,1]){
              solid(tx,.42,tz+dz,.65,.16,.65,m.mallOrange);
              solid(tx,.67,tz+dz*1.2,.65,.55,.12,m.mallOrange);
            }
          }
        }
      }else{
        const m=this.materials;
        if(Math.abs(cx)<=1){
          this.mesh(group,m.road,originX,.02,originZ,32,.04,32);
          for(const side of [-1,1])for(const offset of [-12,-6,6,12]){
            const x=originX+side*11,z=originZ+offset;
            decor(this.box,m.marking,x,.06,z-2,5,.02,.12);
            if(variation(0,1)<.6)car(x,0,z,m.vehicleGreen);
          }
          this.mesh(group,m.pavement,originX,.065,originZ,8,.04,36);
        }else{
          this.mesh(group,m.grass,originX,.025,originZ,31,.04,31);
          for(const x of [-11,-4,4,11])for(const z of [-11,11])tree(originX+x,originZ+z);
          this.mesh(group,m.pavement,originX,.055,originZ,4,.035,36);
          for(const side of [-1,1])solid(originX+side*5,.4,originZ,3,.8,.7,m.wall);
        }
      }
    }else if(reservedDistrict){
      districtBuildings(this,{cx,cz,solid,decor,tree,variation});
    }else if(['cartagena','medellin','bogota'].includes(this.map)){
      const historic=this.map!=='medellin';
      const central=cx===0&&cz===-1;
      if(central){
        this.mesh(group,this.materials.pavement,originX,.035,originZ,30,.04,30);
        for(const side of [-1,1])for(const offset of [-12,-6,6,12])tree(originX+offset,originZ+side*12);
        if(this.map==='cartagena'){
          clockTower(this,{solid,decor,originZ});
          solid(originX,3,originZ-13,24,6,4,this.materials.crate);
          for(const side of [-1,1])solid(originX+side*12,4,originZ-13,4,8,5,this.materials.wall);
          for(let i=-5;i<=5;i++)solid(originX+i*2,6.5,originZ-13,1,.9,3,this.materials.crate);
          for(const side of [-1,1]){
            solid(originX+side*14,1.8,originZ+4,2.5,3.6,19,this.materials.crate);
            for(const offset of [-3,5,11])solid(originX+side*14,4.1,originZ+offset,2.5,1,1.5,this.materials.wall);
          }
        }else if(this.map==='bogota'){
          solid(originX,4.5,originZ-13,22,9,7,this.materials.white);
          for(const side of [-1,1])solid(originX+side*8,7,originZ-12,3,14,4,this.materials.white);
          for(const x of [-7,-3,3,7])decor(this.cylinder,this.materials.wall,originX+x,3,originZ-9.3,.35,6,.35);
          solid(originX,.7,originZ,2.4,1.4,2.4,this.materials.wall);
          decor(this.sphere,this.materials.steel,originX,2.2,originZ,.65,1.6,.65);
          for(const side of [-1,1]){
            solid(originX+side*14,3.5,originZ+5,5,7,17,this.materials.white);
            for(const y of [2,5])for(const offset of [-5,0,5])decor(this.box,this.materials.glass,originX+side*11.45,y,originZ+5+offset,.06,1.7,1.6);
          }
        }else{
          for(const x of [-8,0,8])for(const z of [-5,5]){
            solid(originX+x,.45,originZ+z,2, .9,2,this.materials.wall);
            decor(this.sphere,this.materials.steel,originX+x,1.85,originZ+z,1.1,1.6,.85);
          }
          tower(originX-12,originZ-13,6,6,22);tower(originX+12,originZ-13,6,6,27);
          this.mesh(group,this.materials.grass,originX, .06,originZ+13,25,.04,4);
          for(const x of [-10,-5,0,5,10])tree(originX+x,originZ+13);
        }
      }else for(const sx of [-1,1])for(const sz of [-1,1]){
        const x=originX+sx*11,z=originZ+sz*11;
        if(variation(0,1)<.23){
          this.mesh(group,this.materials.grass,x,.028,z,12,.04,12);
          for(const dx of [-4,4])for(const dz of [-4,0,4])tree(x+dx,z+dz);
        }else if(historic){
          const height=variation(3.5,6.5),mat=this.materials[this.map==='cartagena'?['yellow','white','blue','brick'][Math.floor(variation(0,4))]:'white'];
          houses.push({x,z,w:10,d:10,h:height,face:-sz});
          solid(x,height/2,z,10,height,10,mat);
          solid(x,height+.18,z,10.5,.36,10.5,this.materials.tile);
          for(let floor=1.5;floor<height-.4;floor+=2.2)for(const dx of [-3,0,3]){
            decor(this.box,this.materials.glass,x+dx,floor,z-sz*5.03,1.1,1.2,.06);
            if(floor>2)decor(this.box,this.materials.trim,x+dx,floor-.7,z-sz*5.35,1.7,.15,.65);
          }
          roofs.push({x,z,y:height+.36,w:10,d:10});
        }else if(variation(0,1)<.5)tower(x,z,9,9,variation(12,32));
        else building(x,z,8,9,variation(4,8),-sx);
      }
    }else if(this.town){
      const paint=['wall','white','yellow','blue','brick'];
      // Casa de pueblo: fachada de color, puerta, ventanas y techo de teja.
      const house=(x,z,w,d,h,face)=>{
        houses.push({x,z,w,d,h,face});
        solid(x,h/2,z,w,h,d,this.materials[paint[Math.floor(variation(0,4.99))]]);
        solid(x,h+.15,z,w+.5,.3,d+.5,this.materials.tile);
        roofs.push({x,z,y:h+.3,w,d});
        const fz=z+face*(d/2+.03);
        decor(this.box,this.materials.dark,x,1,fz,1.1,2,.06);
        for(let floor=1.6;floor<h-.5;floor+=2.4)for(const dx of [-w*.3,w*.3])decor(this.box,this.materials.glass,x+dx,floor,fz,1,1,.06);
      };
      if(plaza){
        this.mesh(group,this.materials.grass,originX,.02,originZ,28,.04,28);
        this.mesh(group,this.materials.pavement,originX,.05,originZ,5,.03,36);
        this.mesh(group,this.materials.pavement,originX,.051,originZ,36,.03,5);
        // Parque de la Libertad: Policarpa (centro), Santa Cecilia con lira y «El hospedaje del Sol».
        const statue=(sx,sz,h)=>{
          solid(sx,.6,sz,1.6,1.2,1.6,this.materials.white);
          decor(this.cylinder,this.materials.trim,sx,1.2+h/2,sz,.28,h,.28);
          decor(this.sphere,this.materials.trim,sx,1.45+h,sz,.28,.3,.28);
          decor(this.box,this.materials.trim,sx+.4,1.1+h,sz,.12,.9,.12);
        };
        statue(originX,originZ+7,2);
        statue(originX-7,originZ+7,1.5);
        decor(this.box,this.materials.yellow,originX-6.5,3,originZ+7,.45,.55,.1);
        solid(originX+9.5,.5,originZ-3,1.2,1,1.2,this.materials.wall);
        decor(this.sphere,this.materials.yellow,originX+9.5,1.8,originZ-3,.8,.8,.3);
        // Alcaldía (este) y sede cultural (oeste) en el marco de la plaza.
        for(const [s,mat] of [[1,'white'],[-1,'blue']]){
          const bx=originX+s*15.8,bz=originZ+8;
          solid(bx,3,bz,4,6,12,this.materials[mat]);
          solid(bx,6.15,bz,4.5,.3,12.5,this.materials.tile);
          for(const y of [1.8,4.3])for(const k of [-4,0,4])decor(this.box,this.materials.glass,bx-s*2.03,y,bz+k,.06,1.3,1.8);
        }
        for(const x of [-11,-5,5,11])for(const z of [2,11])tree(originX+x,originZ+z);
        for(const x of [-8,8])solid(originX+x,.3,originZ-4,2.4,.6,.7,this.materials.bark);
        // Santuario de Jesús Nazareno, al norte de la plaza.
        const x=originX,z=originZ-6;
        solid(x,4,z-5,14,8,14,this.materials.yellow);
        solid(x,8.2,z-5,14.6,.4,14.6,this.materials.tile);
        for(const s of [-1,1]){
          solid(x+s*6,6.5,z+3,3.4,13,3.4,this.materials.yellow);
          solid(x+s*6,13.3,z+3,3.8,.6,3.8,this.materials.white);
          decor(this.sphere,this.materials.tile,x+s*6,13.6,z+3,1.7,2,1.7);
          decor(this.box,this.materials.dark,x+s*6,10.8,z+4.72,1.1,1.8,.06);
        }
        decor(this.sphere,this.materials.tile,x,8.3,z-7,4.5,4.5,4.5);
        // Diez cúpulas rojas sobre la nave izquierda.
        for(let i=0;i<10;i++)decor(this.sphere,this.materials.tile,x-5,8.45,z-11+i*1.3,.62,.8,.62);
        // Casa cural con mansardas, al lado del templo.
        solid(x+11.5,3,z-6,7,6,10,this.materials.yellow);
        solid(x+11.5,6.5,z-6,6.4,1,9.4,this.materials.tile);
        for(const k of [-2,2]){
          decor(this.box,this.materials.white,x+11.5+k,7.1,z-1.4,1.2,1.1,.5);
          for(const y of [1.6,4.2])decor(this.box,this.materials.glass,x+11.5+k,y,z-.97,1.2,1.4,.06);
        }
        decor(this.box,this.materials.white,x,15.6,z-7,.25,2,.25);
        decor(this.box,this.materials.white,x,16,z-7,1.1,.25,.25);
        decor(this.box,this.materials.dark,x,1.8,z+2.03,2.6,3.6,.08);
        decor(this.sphere,this.materials.glass,x,5.6,z+2,1.2,1.2,.1);
      }else if(cx===5&&cz===0){
        // Mirador El Diviso: monumento con banderas (distancia comprimida).
        solid(originX,1.5,originZ-7,6,3,1.5,this.materials.white);
        decor(this.box,this.materials.blue,originX,2,originZ-6.2,1.4,1.8,.08);
        ['yellow','blue','tile','white','yellow','blue'].forEach((mat,i)=>{
          const fx=originX-7.5+i*3;
          decor(this.cylinder,this.materials.trim,fx,3,originZ-4,.07,6,.07);
          decor(this.box,this.materials[mat],fx+.65,5.5,originZ-4,1.2,.8,.05);
        });
      }else if(urban){
        for(const sx of [-1,1])for(const sz of [-1,1]){
          if(cx===0&&cz===0&&sz===-1){
            // Colegio Sagrado Corazón (Bethlemitas), frente a la iglesia.
            const bx=originX+sx*11.5,bz=originZ-9.5;
            solid(bx,3.2,bz,12,6.4,7,this.materials.yellow);
            solid(bx,6.55,bz,12.5,.3,7.5,this.materials.tile);
            for(const y of [1.8,4.6])for(const k of [-4,0,4])for(const f of [-1,1])decor(this.box,this.materials.glass,bx+k,y,bz+f*3.53,1.6,1.5,.06);
            continue;
          }
          // Dos casas por esquina, pegadas como en el centro del pueblo.
          for(const k of [0,1])house(originX+sx*(8.5+k*6),originZ+sz*9,5.6,7,variation(3,6.8),-sz);
        }
      }else{
        for(let i=0;i<7;i++){
          const x=originX+variation(-16,16),z=originZ+variation(-16,16);
          if(Math.hypot(x-originX,z-originZ)>4)tree(x,z);
        }
        if(variation(0,1)<.3)house(originX+9,originZ-9,6,6,3,1);
      }
    }else for(const sx of [-1,1])for(const sz of [-1,1]){
      const x=originX+sx*11,z=originZ+sz*11;
      if(this.blackout){
        // Alternating industrial blocks leave both street axes open.
        const block=((cx*3+cz*5+(sx>0?1:0)+(sz>0?2:0))%6+6)%6;
        if(block===0||block===4)factory(x,z);
        else if(block===1)parking(x,z,8,9,-sx);
        else if(block===2)building(x,z,8,9,variation(5,8),-sx);
        else if(block===3)tower(x,z,8,9,variation(21,34));
        else{
          for(const side of [-1,1])for(let i=0;i<3;i++)
            solid(x+side*3,.85,z+i*3-3,2.5,1.7,2.5,this.materials.crate);
        }
        continue;
      }
      const initialPark=cx===0&&cz===0&&sx===1&&sz===-1;
      const complex=!initialPark&&!(cx===0&&cz===0&&sz===1)&&((cx===0&&cz===0&&sx===-1&&sz===-1)||variation(0,1)<.22);
      // En el sector inicial siempre hay un estacionamiento y una torre.
      const start=cx===0&&cz===0&&sz===1;
      const garage=!complex&&!initialPark&&((start&&sx===1)||(!start&&variation(0,1)<.2));
      const tall=!complex&&!garage&&!initialPark&&((start&&sx===-1)||(!start&&variation(0,1)<.32));
      const park=!complex&&!garage&&!tall&&(initialPark||variation(0,1)<.48);
      const industrial=!complex&&!garage&&!tall&&!park&&variation(0,1)<.48;
      const yard=!complex&&!garage&&!tall&&!park&&!industrial&&variation(0,1)<.27;
      if(garage){
        parking(x,z,8,9,-sx);
      }else if(tall){
        tower(x,z,8,9,variation(19,36));
      }else if(park){
        this.mesh(group,this.materials.grass,x,.028,z,12.6,.04,12.6);
        this.mesh(group,this.materials.pavement,x,.06,z,2.1,.035,12.6);
        this.mesh(group,this.materials.pavement,x,.06,z,12.6,.035,1.8);
        for(const tx of [-4,4])for(const tz of [-4,4])tree(x+tx+variation(-.6,.6),z+tz+variation(-.6,.6));
        for(const tx of [-5,5])for(const tz of [-2,2])tree(x+tx+variation(-.3,.3),z+tz+variation(-.3,.3));
        for(let i=0;i<5;i++){
          const bx=x+(i%2?1:-1)*variation(3,5),bz=z+variation(-5,5);
          solid(bx,.24,bz,1.45,.48,1.15,this.materials.grass);
          decor(this.sphere,this.materials.leavesLight,bx,.55,bz,.85,.6,.7);
        }
        fence(x,z+sz*6,true);
        solid(x+3,.28,z+.9,2.4,.56,.6,this.materials.bark);
        decor(this.box,this.materials.trim,x+3,.8,z+1.15,2.4,.55,.13);
      }else if(industrial){
        factory(x,z);
      }else if(yard){
        this.mesh(group,this.materials.ground,x,.025,z,12.5,.04,12.5);
        fence(x,z+sz*5.7,true);fence(x+sx*5.7,z,false);
        for(let c=0;c<3;c++){
          const bx=x-3+c*3,bz=z+variation(-3,3);
          solid(bx,.65,bz,1.75,1.3,1.8,this.materials.crate);
          if(c===1)solid(bx,1.65,bz,1.4,.7,1.4,this.materials.crate);
        }
        solid(x,.35,z-4,3.5,.7,.6,this.materials.wall);
      }else if(complex){
        const h=variation(3.5,5.7);
        const a=building(x-3,z,4.4,8.5,h,-1);
        const b=building(x+3,z,4.4,8.5,Math.max(4.5,h+variation(-.45,.45)),1);
        ramp('x',a.x+a.bw/2+.125,b.x-b.bw/2-.125,z+1,2.1,a.roof,b.roof);
        // Plataformas adicionales separadas por una distancia de salto.
        solid(a.x+a.bw/2+.45,a.roof+.4,z-2,.9,.8,1.4,this.materials.crate);
        solid(b.x-b.bw/2-.45,b.roof+.3,z-2,.9,.6,1.4,this.materials.crate);
      }else{
        building(x,z,8,9,variation(3.5,7.5),-sx);
        solid(x-sx*4,.4,z-sz*5.4,2.3,.8,.5,this.materials.wall);
      }
    }
    if(this.town&&!tamboSite&&((cx===0&&cz===0)||(cx===2&&cz===1)))
      tamboLandmarks(this,{cx,cz,decor,solid,tree,ramp,lamps,variation});
    if(!regional&&(localPlaza||reservedDistrict))plazaDetails(this,{cx,cz,group,solid,decor,variation});
    // Extender la escena fuera de la zona transitable sin bloquear al jugador.
    if(this.mapLimits){
      for(const axis of ['x','z']){
        const cell=axis==='x'?cx:cz;
        if(Math.abs(cell)!==this.mapLimits[axis])continue;
        if(this.map==='cocha'&&(cz<0||axis==='z'&&cx===0))continue;
        if(this.map==='mocoa'&&cz===-1)continue;
        const sign=Math.sign(cell),edge=sign*(this.mapLimits[axis]+.5)*SECTOR;
        const outside=(geo,mat,offset,y,depth,w,h,d)=>{
          const normal=edge+sign*depth;
          if(axis==='x')decor(geo,mat,normal,y,originZ+offset,d,h,w);
          else decor(geo,mat,originX+offset,y,normal,w,h,d);
        };
        outside(this.box,this.rural?this.materials.grass:this.materials.ground,0,-.22,24,36,.4,48);
        for(let i=-3;i<=3;i++){
          const n=Math.abs(Math.sin(cell*27+cx*43+cz*71+i*9));
          outside(this.sphere,this.materials.grass,i*6,-1,11+n*6,7,4+n*6,10);
          if(this.rural){
            for(let k=0;k<2;k++)decor(this.foliagePlane,this.materials.canopy,
              axis==='x'?edge+sign*(4+n*4):originX+i*5.7,4+n*3,
              axis==='z'?edge+sign*(4+n*4):originZ+i*5.7,10+n*4,9+n*6,1,k*Math.PI/2);
          }else{
            outside(this.cylinder,this.materials.bark,i*5.7,2,3+n*4,.31,4,.31);
            outside(this.sphere,this.materials.leaves,i*5.7,5,3+n*4,3,3+n*2,3);
          }
        }
      }
    }
    // Montañas únicamente fuera del límite transitable, nunca sobre calles o edificios.
    if(roadMap&&this.mapLimits){
      const edgeX=Math.abs(cx)===this.mapLimits.x,edgeZ=Math.abs(cz)===this.mapLimits.z;
      for(const axis of ['x','z']){
        if(axis==='x'?!edgeX:!edgeZ)continue;
        const sign=Math.sign(axis==='x'?cx:cz),boundary=sign*((axis==='x'?this.mapLimits.x:this.mapLimits.z)+.5)*SECTOR;
        for(const offset of [-12,0,12]){
          const width=variation(14,22),height=variation(12,28),outside=boundary+sign*(width/2+3);
          decor(this.sphere,dry?this.materials.rock:this.materials.mountain,axis==='x'?outside:originX+offset,-2,axis==='z'?outside:originZ+offset,width,height,width);
        }
      }
    }
    // Añade edificios de tres o cuatro plantas en sectores abiertos de mapas bajos.
    if(!mallApproach&&!localPlaza&&!reservedDistrict&&['cartagena','bogota','peaje','ipiales'].includes(this.map)&&!(this.map==='ipiales'&&Math.abs(cx)<=1&&Math.abs(cz)<=1)&&!plaza&&!(roadMap&&cx===0)&&!walls.some(w=>w.top>=8&&w.w>=4&&w.d>=4)){
      for(const [dx,dz] of [[11,11],[-11,11],[11,-11],[-11,-11],[0,12],[0,-12]]){
        const x=originX+dx,z=originZ+dz;
        if(walls.some(w=>Math.abs(x-w.x)<w.w/2+4&&Math.abs(z-w.z)<w.d/2+4))continue;
        tower(x,z,6,6,variation(14,34));break;
      }
    }
    let needsSign=!mallApproach&&!reservedDistrict&&this.materials.localSign&&(this.rural?cx===0&&cz===0:(cx+cz)%3===0);
    if(needsSign){
      for(const dx of (this.rural?[-3.6,3.6]:[5,-5,9,-9,13,-13])){
        const x=originX+(this.map==='cocha'?-9.4:this.map==='aponte'?-15:dx),z=originZ-(this.map==='aponte'?0:this.rural?3:6);
        if(walls.some(w=>Math.abs(w.x-x)<w.w/2+2.25&&Math.abs(w.z-z)<w.d/2+.7))continue;
        landmark(this,decor,solid,x,z);needsSign=false;break;
      }
    }
    // Reserve each approach before scattering rubble and parking vehicles.
    const approaches=[];
    for(const house of houses){
      const {x,z,w,d,h,face}=house;
      const span=Math.min(4.8,w-.4),depth=w<5?4:2.2,level=2.55;
      const deckZ=z+face*(d/2+depth/2),outer=deckZ+face*(depth/2-.1);
      const stairZ=outer-face*1.05;
      if(h<4.35||Math.abs(deckZ-originZ)+depth/2>17.9)continue;
      if(walls.some(b=>Math.abs(b.x-x)<(span+b.w)/2+.06&&
        Math.abs(b.z-deckZ)<(depth+b.d)/2-.001&&b.top>level-.23&&b.bottom<level+1.8))continue;
      const towardStreet=x>originX?-1:1;
      for(const side of [towardStreet,-towardStreet]){
        const end=x+side*span/2,start=end+side*4;
        if((start+side*1.8-originX)*(x-originX)<0)continue;
        const entry=start+side*1.4;
        if(Math.abs(entry-originX)>17.6)continue;
        if(walls.some(b=>b.top>.1&&b.bottom<level+1.8&&
          Math.abs(b.x-(entry+end)/2)<b.w/2+Math.abs(entry-end)/2+.3&&
          Math.abs(b.z-stairZ)<b.d/2+.9))continue;
        const m=this.materials;
        approaches.push({x:(entry+end)/2,z:stairZ,w:Math.abs(entry-end),d:1.56});
        ramp('x',start,end,stairZ,1.56,0,level);
        const deck=solid(x,level-.11,deckZ,span,.22,depth,m.platform);
        deck.userData.accessLanding=true;
        deck.userData.balcony=true;
        // Cover clears a standing sightline (1.70 m) and hides a crouched one (1.08 m).
        solid(x,level+.61,outer,span,1.22,.2,m.wall);
        solid(x-side*(span/2-.1),level+.61,deckZ-face*.1,.2,1.22,depth-.2,m.wall);
        decor(this.box,m.trim,x,level+1.25,outer,span+.04,.06,.24);
        for(const offset of [-1,0,1]){
          const bx=x+offset*(span/2-.21);
          decor(this.box,m.trim,bx,level+.6,outer+face*.115,.1,1.2,.05);
          if(offset)decor(this.box,m.steel,bx,level-.32,deckZ,.13,.2,depth-.06);
        }
        break;
      }
    }
    // Daños ambientales deterministas para que cada sector conserve su aspecto.
    if(!mallApproach&&!localPlaza&&!reservedDistrict&&!this.rural&&!this.duel&&variation(0,1)<.88){
      const m=this.materials;
      const free=(x,z,r)=>!approaches.some(a=>Math.abs(x-a.x)<a.w/2+r+.65&&Math.abs(z-a.z)<a.d/2+r+.65)&&!walls.some(w=>Math.abs(x-w.x)<w.w/2+r&&Math.abs(z-w.z)<w.d/2+r&&w.bottom<1.4&&w.top>.1);
      const mallInside=this.map==='ipiales'&&Math.abs(cx)<=1&&Math.abs(cz)<=1;
      const clearRoute=(x,z)=>mallInside?Math.abs(x-originX)>3:roadMap?cx!==0||Math.abs(x-originX)>5:!urban||Math.abs(x-originX)>3&&Math.abs(z-originZ)>3;
      const debrisWalls=walls.filter(w=>w.bottom<.1&&w.top>2&&w.w>2&&w.d>1);
      let burningRubble=false;
      for(let i=0;i<(mallInside?7:13);i++){
        const wall=debrisWalls.length?debrisWalls[i%debrisWalls.length]:null;
        const x=wall?wall.x+variation(-wall.w/2,wall.w/2):originX+variation(-15,15);
        const z=wall?wall.z+(i%2?1:-1)*(wall.d/2+variation(.8,2)):originZ+variation(-15,15);
        if(!free(x,z,.5)||!clearRoute(x,z)||Math.abs(x-originX)>16||Math.abs(z-originZ)>16||Math.hypot(x,z)<3)continue;
        const h=variation(.25,1.3),w=variation(.65,1.9);
        const burning=!burningRubble&&w>1&&h<1;
        solid(x,h/2,z,w,h,variation(.6,1.5),burning?m.scorch:i%2?m.brick:m.wall);
        if(burning){
          burningRubble=true;
          for(let j=0;j<7;j++){
            const a=j*2.4;
            const shard=this.mesh(group,j%2?m.brick:m.scorch,x+Math.sin(a)*w*.38,h+.04,z+Math.cos(a)*.33,.46,.18,.32);
            shard.rotation.set(.35*Math.sin(a),a,.42*Math.cos(a));
            decor(this.sphere,m.fireGlow,x+Math.cos(a)*.34,h+.16,z+Math.sin(a)*.28,.07,.04,.045);
          }
          addFire(this,group,effects,x,h+.05,z,false);
        }
        decor(this.sphere,m.scorch,x,.075,z,variation(.8,1.7),.022,variation(.6,1.3));
        if(i%3===0)decor(this.sphere,m.bloodMark,x+.4,.09,z+.3,.75,.022,.48);
      }
      for(const wall of walls.filter(w=>w.top>2.2&&w.bottom<.1&&w.w>3&&w.d>2).slice(0,4)){
        for(const side of [-1,1]){
          const z=wall.z+side*(wall.d/2+.025),x=wall.x+variation(-wall.w*.3,wall.w*.3);
          decor(this.box,m.scorch,x,1.4,z,variation(.7,1.5),variation(1.2,2.1),.045);
          for(let j=0;j<4;j++)decor(this.box,m.dark,x+variation(-.7,.7),variation(.4,2.1),z+side*.03,.12,.12,.04);
        }
      }
      let site=null;
      for(let i=0;i<24;i++){
        const x=originX+variation(-14,14),z=originZ+variation(-14,14);
        if(free(x,z,mallInside?1.7:2.15)&&clearRoute(x,z)&&Math.hypot(x,z)>5){site={x,z};break}
      }
      if(site){
        const {x,z}=site;
        if(!mallInside&&variation(0,1)<.72){
          const damagedPaint=placeCar(x,0,z,true);
          decor(this.sphere,m.scorch,x,.045,z,1.75,.032,2.65);
          if(!this.wreckHood){
            this.wreckHood=this.box.clone();
            const {position,uv}=this.wreckHood.attributes;
            for(let i=0;i<uv.count;i++)uv.setXY(i,.16+position.getZ(i)*.24,.5+position.getX(i)*.86);
          }
          const hood=new THREE.Mesh(this.wreckHood,damagedPaint);
          hood.position.set(x,1.21,z-1.42);hood.scale.set(1.56,.07,.94);group.add(hood);
          hood.rotation.x=.65;
          addFire(this,group,effects,x,.96,z-1.15,true);
          if(!this.blackout&&(seed>>>11)%3===0)addShort(this,group,effects,x+.43,.98,z-1.89,seed,-1,0,null,'car');
        }else if(!mallInside){
          addHydrant(this,group,effects,decor,x,z);
        }
      }
    }
    // Accesos exteriores en edificios sin rampa, incluidos edificios especiales.
    for(const {x,y,z} of parked){
      // Si choca con un muro se corre a un hueco libre; si no hay, no se pone.
      const spot=[[0,0],[1.5,0],[-1.5,0],[0,1.5],[0,-1.5],[3,0],[-3,0],[0,3],[0,-3]].map(([dx,dz])=>[x+dx,z+dz]).find(([px,pz])=>!walls.some(w=>w.top>y+.15&&w.bottom<y+1.5&&Math.abs(w.x-px)<w.w/2+1.2&&Math.abs(w.z-pz)<w.d/2+2.15));
      if(spot)placeCar(spot[0],y,spot[1]);
    }
    const mallInterior=this.map==='ipiales'&&Math.abs(cx)<=1&&Math.abs(cz)<=1;
    const structural=walls.filter(w=>!localPlaza&&!reservedDistrict&&!mallInterior&&!w.ramp&&w.top>=2.8&&w.w>=3&&w.d>=3&&w.top-w.bottom>=.2&&
      [...this.facadeMaterials,this.materials.trim,this.materials.tile,this.materials.white,this.materials.yellow,this.materials.blue,this.materials.platform].includes(w.mesh.material));
    for(const wall of structural){
      if(structural.some(other=>other!==wall&&other.top>wall.top+.09&&Math.abs(other.x-wall.x)<.6&&Math.abs(other.z-wall.z)<.6&&other.w>=wall.w*.8&&other.d>=wall.d*.8))continue;
      if(!roofs.some(roof=>Math.abs(roof.x-wall.x)<roof.w/2&&Math.abs(roof.z-wall.z)<roof.d/2&&wall.w<=roof.w+1&&wall.d<=roof.d+1))roofs.push({x:wall.x,z:wall.z,y:wall.top,w:wall.w,d:wall.d});
    }
    const overlapsRamp=(axis,start,end,side,width)=>{
      const extendedEnd=end+Math.sign(end-start)*1.4;
      const x=axis==='x'?(start+extendedEnd)/2:side,z=axis==='z'?(start+extendedEnd)/2:side;
      const w=axis==='x'?Math.abs(extendedEnd-start):width,d=axis==='z'?Math.abs(extendedEnd-start):width;
      if(this.town&&urban&&(Math.abs(x-originX)<w/2+2.4||Math.abs(z-originZ)<d/2+2.4))return true;
      return walls.some(other=>(other.ramp||other.mesh.userData.accessLanding)&&Math.abs(x-other.x)<(w+other.w)/2+.5&&Math.abs(z-other.z)<(d+other.d)/2+.5);
    };
    const accessClear=(axis,start,end,side,width,height)=>{
      const obstacles=walls;
      const length=Math.abs(end-start),direction=Math.sign(end-start);
      // Evita accesos que nacen en otro sector que puede desaparecer al moverse.
      const entrance=start-direction*1.8;
      if(Math.abs(entrance-(axis==='x'?originX:originZ))>SECTOR/2-.25||Math.abs(end-(axis==='x'?originX:originZ))>SECTOR/2||Math.abs(side-(axis==='x'?originZ:originX))+width/2>SECTOR/2)return false;
      // Comprueba el recorrido entero, el ancho útil y la salida a nivel de calle.
      for(let along=-1.8;along<length-.25;along+=.25){
        const coordinate=start+direction*along,y=height*clamp(along/length,0,1);
        const x=axis==='x'?coordinate:side,z=axis==='z'?coordinate:side;
        if(obstacles.some(w=>Math.abs(x-w.x)<w.w/2+(axis==='x'?.14:width/2+.15)&&Math.abs(z-w.z)<w.d/2+(axis==='z'?.14:width/2+.15)&&y<wallTop(w,x,z)-.08&&y+1.85>wallBottom(w,x,z)+.015))return false;
      }
      return true;
    };
    const lifts=[];
    for(const roof of roofs){
      if(!this.networked&&roof.y>=16.8&&roof.w>=3&&roof.d>=3){
        const lift=buildLift(this,roof,walls,solid,group,originX,originZ);
        if(lift){lifts.push(lift);roof.accessible=true;continue}
      }
      towerAccess.get(roof)?.();
      const hasRamp=roof.accessible||roof.indoor||walls.some(w=>w.ramp&&Math.abs(w.top-roof.y)<.4&&Math.abs(w.x-roof.x)<roof.w/2+3&&Math.abs(w.z-roof.z)<roof.d/2+6);
      const width=2.5;
      let best=null,bestScore=Infinity;
      for(const grade of (roof.y>=25?[1.4,1.7,2,2.3,2.6]:roof.y>=12?[.8,1.1,1.4,1.7]:[.8]))for(const axis of ['x','z'])for(const sign of [-1,1])for(const offset of [0,-.25,.25,-.33,.33]){
        const length=Math.max(5,roof.y/grade);
        const center=axis==='x'?roof.x:roof.z,half=(axis==='x'?roof.w:roof.d)/2;
        const side=(axis==='x'?roof.z:roof.x)+offset*(axis==='x'?roof.d:roof.w);
        const end=center+sign*(half+.4),start=end+sign*length;
        if(overlapsRamp(axis,start,end,side,width)||!accessClear(axis,start,end,side,width,roof.y))continue;
        let score=(grade-.8)*10;
        for(let t=0;t<1;t+=.08){
          const along=start+(end-start)*t,x=axis==='x'?along:side,z=axis==='z'?along:side,height=roof.y*t;
          if(walls.some(w=>Math.abs(x-w.x)<w.w/2+width/2&&Math.abs(z-w.z)<w.d/2+width/2&&height<wallTop(w,x,z)-.05&&height+1.7>wallBottom(w,x,z)))score+=25;
          if(Math.abs(x-originX)>SECTOR/2||Math.abs(z-originZ)>SECTOR/2)score+=2;
        }
        if(score<bestScore){bestScore=score;best={axis,start,end,side}}
      }
      roof.accessible=hasRamp||!!best;
      if(best&&!hasRamp){
        ramp(best.axis,best.start,best.end,best.side,width,0,roof.y);
        const center=best.axis==='x'?roof.x:roof.z,direction=Math.sign(center-best.end),landing=best.end+direction*.65;
        const platform=solid(best.axis==='x'?landing:best.side,roof.y-.10,best.axis==='z'?landing:best.side,best.axis==='x'?1.3:width,.24,best.axis==='z'?1.3:width,this.materials.platform);platform.userData.accessLanding=true;
      }
      if(roof.y>=7.5){
        let slide=null,slideScore=Infinity;
        for(const grade of (roof.y>=25?[1.45,1.75,2.05,2.35,2.65]:roof.y>=12?[.85,1.15,1.45,1.75]:[.85]))for(const axis of ['x','z'])for(const sign of [-1,1])for(const offset of [0,-.25,.25,-.33,.33]){
          const center=axis==='x'?roof.x:roof.z,half=(axis==='x'?roof.w:roof.d)/2;
          const side=(axis==='x'?roof.z:roof.x)+offset*(axis==='x'?roof.d:roof.w),end=center+sign*(half+.4),start=end+sign*Math.max(5,roof.y/grade);
          if(overlapsRamp(axis,start,end,side,2.5)||!accessClear(axis,start,end,side,2.5,roof.y))continue;
          let score=(grade-.85)*10;
          for(let t=.05;t<1;t+=.08){
            const along=start+(end-start)*t,x=axis==='x'?along:side,z=axis==='z'?along:side,height=roof.y*t;
            if(walls.some(w=>Math.abs(x-w.x)<w.w/2+1.2&&Math.abs(z-w.z)<w.d/2+1.2&&height<wallTop(w,x,z)+.15&&height+1.7>wallBottom(w,x,z)))score+=25;
            if(Math.abs(x-originX)>SECTOR/2||Math.abs(z-originZ)>SECTOR/2)score+=2;
          }
          if(score<slideScore){slideScore=score;slide={axis,start,end,side}}
        }
        if(slide){
          ramp(slide.axis,slide.start,slide.end,slide.side,2.5,0,roof.y,true);
          const center=slide.axis==='x'?roof.x:roof.z,landing=slide.end+Math.sign(center-slide.end)*.65;
          const platform=solid(slide.axis==='x'?landing:slide.side,roof.y-.095,slide.axis==='z'?landing:slide.side,slide.axis==='x'?1.3:2.5,.24,slide.axis==='z'?1.3:2.5,this.materials.slide);platform.userData.accessLanding=true;
        }
      }
    }
    // Conserva únicamente árboles con espacio suficiente para el tronco y toda la copa.
    const keptTrees=[],discardedParts=new Set();
    for(const tree of trees){
      const radius=tree.r*1.15;
      const overlaps=keptTrees.some(other=>Math.hypot(tree.x-other.x,tree.z-other.z)<radius+other.r*1.15+.25)||walls.some(w=>w.mesh!==tree.trunk&&w.mesh.material!==this.materials.bark&&Math.abs(w.x-tree.x)<w.w/2+radius&&Math.abs(w.z-tree.z)<w.d/2+radius&&(w.ramp||w.mesh.userData.accessLanding||w.top>1.4&&w.bottom<tree.h));
      if(overlaps){group.remove(tree.trunk);const index=walls.findIndex(w=>w.mesh===tree.trunk);if(index>=0)walls.splice(index,1);for(const part of tree.parts)discardedParts.add(part)}
      else keptTrees.push(tree);
    }
    // Señales de ocupación y grafitis decorativos, sin colisiones adicionales.
    const facadeMarks=[];
    const placeFacadeMark=(wall,mat,width,height,upper=false)=>{
      const occupied=[...decoration,...facadeMarks,...walls.filter(other=>other!==wall).map(other=>({x:other.x,y:(other.top+other.bottom)/2,z:other.z,w:other.w,h:other.top-other.bottom,d:other.d}))];
      for(const axis of ['z','x'])for(const sign of [-1,1]){
        const span=axis==='z'?wall.w:wall.d;
        if(span<width+.5)continue;
        for(const y of upper?[wall.top-.75,wall.top-1.35,wall.top-2]:[.75,1.25,2.15,.5])for(const offset of [0,-.27,.27,-.36,.36]){
          if(y-height/2<.15||y+height/2>wall.top-.15||Math.abs(offset*span)+width/2>span/2-.18)continue;
          const x=axis==='z'?wall.x+offset*span:wall.x+sign*(wall.w/2+.055);
          const z=axis==='x'?wall.z+offset*span:wall.z+sign*(wall.d/2+.055);
          const w=axis==='z'?width:.02,d=axis==='x'?width:.02;
          if(occupied.some(o=>Math.abs(x-o.x)<(w+o.w)/2+.12&&Math.abs(y-o.y)<(height+o.h)/2+.12&&Math.abs(z-o.z)<(d+o.d)/2+.15))continue;
          const mark=this.mesh(group,mat,x,y,z,width,height,.012);
          mark.rotation.y=axis==='x'?sign*Math.PI/2:sign<0?Math.PI:0;
          facadeMarks.push({x,y,z,w,h:height,d});return;
        }
      }
    };
    for(const wall of walls.filter(w=>!w.ramp&&w.bottom<.1&&w.top>2.3&&w.w>2.5&&w.d>.35)){
      if(needsSign&&wall.w>4){
        placeFacadeMark(wall,this.materials.localSign,3.6,1.2,true);
        needsSign=facadeMarks.length===0;
      }
      if(this.rural)continue;
      if(variation(0,1)<.42){
        const mat=this.graffitiMaterials[Math.floor(variation(0,this.graffitiMaterials.length))];
        placeFacadeMark(wall,mat,Math.min(wall.w*.65,2.5),.85);
      }
      if(wall.top>3&&wall.w>3&&variation(0,1)<.25){
        placeFacadeMark(wall,this.factionFlags[Math.floor(variation(0,this.factionFlags.length))],1.6,.9,true);
      }
    }
    if(!this.rural&&(seed>>>8)%4===0)addWallLeak(this,group,effects,decor,walls,decoration);
    if(lamps.length&&((seed>>>12)%100<42||(this.blackout&&cx===0&&cz===0))){
      const lamp=lamps[(seed>>>5)%lamps.length];
      addShort(this,group,effects,lamp.x,lamp.y,lamp.z,seed^0x61fe,1,0,lamp);
    }
    if(!tamboSite&&!this.rural&&!this.blackout)igniteWindow(this,group,effects,decoration,walls,seed,decor);
    // Instancing mantiene bajos los costos de renderizado de la vegetación y detalles.
    const batches=new Map(),matrix=new THREE.Matrix4(),rotation=new THREE.Euler(),scale=new THREE.Vector3();
    decoration.push(...wheels);
    for(const item of decoration){
      if(discardedParts.has(item))continue;
      const id=item.geometry.uuid+item.mat.uuid;
      if(!batches.has(id))batches.set(id,[]);
      batches.get(id).push(item);
    }
    for(const items of batches.values()){
      const mesh=new THREE.InstancedMesh(items[0].geometry,items[0].mat,items.length);
      items.forEach((item,i)=>{
        if(item.yaw||item.pitch)matrix.makeRotationFromEuler(rotation.set(item.pitch,item.yaw,0,'YXZ')).scale(scale.set(item.w,item.h,item.d));
        else matrix.makeScale(item.w,item.h,item.d);
        matrix.setPosition(item.x,item.y,item.z);mesh.setMatrixAt(i,matrix);
      });
      mesh.computeBoundingSphere();group.add(mesh);
    }
    const supplySites=[];
    for(const [index,roof] of roofs.entries()){
      if(roof.y<3||roof.w<3||roof.d<3)continue;
      const kind=!this.networked&&roof.y>=25?'power':!this.networked&&roof.y>=16.8?'shield':null;
      if(kind)supplySites.push([kind,roof.x,roof.y+.45,roof.z,kind+':roof-'+index,roof]);
    }
    const lowRoofs=[...roofs.entries()].filter(([,r])=>r.accessible&&!r.indoor&&r.y>=3&&r.y<8&&r.w>=3&&r.d>=3).sort((a,b)=>a[1].y-b[1].y);
    for(const kind of ['health','ammo'])for(const [index,roof] of lowRoofs)supplySites.push([kind,roof.x,roof.y+.45,roof.z,kind+':roof-'+index,roof]);
    const placed=new Set();
    for(const [kind,preferredX,siteY,preferredZ,suffix,roof] of supplySites){
      let y=siteY;
      const common=kind==='health'||kind==='ammo';
      if(common&&placed.has(kind))continue;
      const id=key+':'+suffix;
      if(this.collected.has(id)){if(common)placed.add(kind);continue}
      const validSite=(x,z)=>{
        if(Math.abs(x-originX)>16||Math.abs(z-originZ)>16)return false;
        if(roof&&(Math.abs(x-roof.x)>roof.w/2-.9||Math.abs(z-roof.z)>roof.d/2-.9||!walls.some(w=>!w.ramp&&Math.abs(w.top-roof.y)<.12&&Math.abs(w.x-x)<w.w/2-.3&&Math.abs(w.z-z)<w.d/2-.3)))return false;
        if(supplies.some(s=>Math.abs(s.y-y)<1.5&&Math.hypot(s.object.position.x-x,s.object.position.z-z)<2.5))return false;
        const feet=y-.45+(roof?0:this.groundAt(x,z));
        const clearance=roof?.65:1.2;
        return !walls.some(w=>Math.abs(w.x-x)<w.w/2+clearance&&Math.abs(w.z-z)<w.d/2+clearance&&((!roof&&(w.ramp||w.mesh.userData.accessLanding))||w.bottom<feet+1.8&&wallTop(w,x,z)>feet+.1));
      };
      let x=preferredX,bz=preferredZ;
      if(!validSite(x,bz)){
        const limit=roof?Math.ceil(Math.max(roof.w,roof.d)/2):18;
        const step=roof ? .5 : 1;
        let found=false;
        for(let radius=step;radius<=limit&&!found;radius+=step)for(let i=0;i<16;i++){
          const angle=i*Math.PI/8;
          x=preferredX+Math.sin(angle)*radius;bz=preferredZ+Math.cos(angle)*radius;
          if(validSite(x,bz)){found=true;break}
        }
        if(!found)continue;
      }
      if(!roof)y+=this.groundAt(x,bz);
      this.materials.shieldSupply??=new THREE.MeshStandardMaterial({color:0x669bff,emissive:0x2244aa,emissiveIntensity:.8,metalness:.35,roughness:.38});
      this.materials.powerSupply??=new THREE.MeshStandardMaterial({color:0xff8122,emissive:0xff5300,emissiveIntensity:1.25,metalness:.35,roughness:.38});
      const object=this.mesh(group,this.materials[kind==='power'?'powerSupply':kind==='shield'?'shieldSupply':kind==='health'?'supply':'ammo'],x,y,bz,.65,.45,.65);
      const color=kind==='power'?'#ff822a':kind==='shield'?'#7eaaff':kind==='health'?'#61f5b0':'#ffcb55';
      const labelKey=kind+'SupplyLabel',glowKey=kind+'SupplyGlow';
      if(!this.materials[labelKey]){
        const canvas=document.createElement('canvas');canvas.width=384;canvas.height=112;
        const ctx=canvas.getContext('2d');ctx.fillStyle='rgba(7,16,26,.88)';ctx.fillRect(5,5,374,90);
        ctx.strokeStyle=color;ctx.lineWidth=4;ctx.strokeRect(5,5,374,90);
        ctx.fillStyle='#ffffff';ctx.font='900 54px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(kind==='power'?'TIRO LETAL':kind==='shield'?'ESCUDO':kind==='health'?'SALUD':'MUNICIÓN',192,50,354);
        ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(178,95);ctx.lineTo(206,95);ctx.lineTo(192,112);ctx.fill();
        const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.textures.push(texture);
        this.materials[labelKey]=new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false,fog:false});
        this.materials[glowKey]=new THREE.MeshBasicMaterial({color,transparent:true,opacity:.24,side:THREE.BackSide,blending:THREE.AdditiveBlending,depthWrite:false});
      }
      const label=new THREE.Sprite(this.materials[labelKey]);
      label.position.set(0,1.2,0);label.scale.set(1.8,.72,1);object.add(label);
      const halo=new THREE.Mesh(this.box,this.materials[glowKey]);halo.scale.set(1.16,1.25,1.16);object.add(halo);
      supplies.push({id,kind,object,y,halo});
      placed.add(kind);
    }
    // Batch static opaque boxes by material. Collision meshes keep their
    // original world matrices even after detaching from the render tree.
    const floors=group.children.filter(mesh=>mesh.geometry===this.box&&!mesh.isInstancedMesh&&mesh.scale.y<=.25&&mesh.scale.x>=1&&mesh.scale.z>=1);
    const animated=new Set([...smoke.map(item=>item.puff),...effects.map(item=>item.object),...supplies.map(item=>item.object)]);
    for(const lift of lifts){animated.add(lift.wall.mesh);animated.add(lift.frame)}
    for(const effect of effects)if(effect.jet)animated.add(effect.jet);
    batchStaticBoxes(group,this.box,animated);
    freezeStaticChunk(group,animated);
    const renderBounds=new THREE.Box3().setFromObject(group).expandByScalar(22);
    this.scene.add(group);this.chunks.set(key,{group,walls,lifts,supplies,roofs,smoke,lamps,effects,floors,renderBounds,cx,cz});
  }
  unloadChunk(key){
    const chunk=this.chunks.get(key);
    if(!chunk)return;
    this.scene.remove(chunk.group);
    chunk.group.traverse(object=>{
      if(object.isInstancedMesh)object.dispose();
      if(object.userData.rampGeometry)object.geometry.dispose();
    });
    this.chunks.delete(key);
  }
  streamChunks(cx,cz){
    const center=cx+','+cz;
    const peerCell=this.coop&&this.authority&&this.peerPose?Math.round(this.peerPose.x/SECTOR)+','+Math.round(this.peerPose.z/SECTOR):'';
    const scoped=this.zoomTarget>1;
    if(center===this.lastStreamCenter&&peerCell===this.lastStreamPeer&&scoped===this.lastStreamScoped&&this.time<(this.nextStreamCheck||0))return;
    this.lastStreamCenter=center;this.lastStreamPeer=peerCell;this.lastStreamScoped=scoped;this.nextStreamCheck=this.time+.12;
    const desired=new Set();
    if(this.mission?.fortKey&&!this.mission.done)desired.add(this.mission.fortKey);
    for(let x=cx-1;x<=cx+1;x++)for(let z=cz-1;z<=cz+1;z++)desired.add(x+','+z);
    if(this.authority&&!this.duel){
      const reach=1+Math.floor(combatSkill(this.wave)*3);
      for(const bot of this.bots){
        const pos=bot.group.position,x=Math.round(pos.x/SECTOR),z=Math.round(pos.z/SECTOR);
        if(Math.max(Math.abs(x-cx),Math.abs(z-cz))>(bot.droneOperator?4:reach))continue;
        desired.add(x+','+z);
        desired.add((x+Math.sign(cx-x))+','+(z+Math.sign(cz-z)));
      }
    }
    if(this.coop&&this.authority&&this.peerPose){
      const px=Math.round(this.peerPose.x/SECTOR),pz=Math.round(this.peerPose.z/SECTOR);
      for(let x=px-1;x<=px+1;x++)for(let z=pz-1;z<=pz+1;z++)desired.add(x+','+z);
    }
    // Carga sectores lejanos en la dirección de la mira.
    if(this.zoomTarget>1){
      const p=this.camera.position;
      if(center!==this.chunkCenter||this.time>=(this.nextScopeStream||0)||!this.scopeCells){
        this.nextScopeStream=this.time+.4;this.scopeCells=new Set();
        for(let distance=45;distance<=145;distance+=18){
          const x=Math.round((p.x-Math.sin(this.yaw)*distance)/SECTOR);
          const z=Math.round((p.z-Math.cos(this.yaw)*distance)/SECTOR);
          this.scopeCells.add(x+','+z);
        }
      }
      for(const key of this.scopeCells)desired.add(key);
    }else this.scopeCells=null;
    if(this.mapLimits)for(const key of desired){const [x,z]=key.split(',').map(Number);if(Math.abs(x)>this.mapLimits.x||Math.abs(z)>this.mapLimits.z)desired.delete(key)}
    const signature=[...desired].sort().join('|');
    if(this.chunkSignature===signature)return;
    this.chunkCenter=center;this.chunkSignature=signature;
    for(const key of desired){
      const [x,z]=key.split(',').map(Number);this.generate(x,z);
    }
    for(const key of this.chunks.keys())if(!desired.has(key))this.unloadChunk(key);
    this.wallCache=[...this.chunks.values()].flatMap(chunk=>chunk.walls);
    this.lifts=[...this.chunks.values()].flatMap(chunk=>chunk.lifts);
    this.wallIndex=new WallIndex(this.wallCache);
    this.slideWalls=this.wallCache.filter(w=>w.ramp?.slide);
    this.wallMeshes=this.wallCache.map(w=>w.mesh);
    this.wallRevision++;
    this.visibilityCache.clear();
  }
  updateChunkVisibility(){
    this.camera.updateMatrixWorld(true);
    this.renderProjection.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);
    this.renderFrustum.setFromProjectionMatrix(this.renderProjection);
    // Skip complete rigs outside the view. Their simulation and hitboxes stay active.
    for(const units of [this.bots,this.attackDrones,this.trucks,this.turrets]){
      for(const unit of units){
        this.unitBounds.center.copy(unit.group.position);
        this.unitBounds.center.y+=unit.drone?0:.9;
        this.unitBounds.radius=unit.truck===true?5:unit.drone?2.6:3;
        unit.group.visible=this.renderFrustum.intersectsSphere(this.unitBounds);
      }
    }
    // El humo, las aves y las chispas usan tiempo absoluto e independiente de la física.
    const refreshEffects=graphics.fps!==30||this.time>=(this.nextEffectsAt??0);
    if(refreshEffects)this.nextEffectsAt=this.time+(this.renderScale.underLoad ? .095 : .06);
    for(const chunk of this.chunks.values()){
      // Rendering visibility never unloads collision walls or enemies.
      chunk.group.visible=this.renderFrustum.intersectsBox(chunk.renderBounds);
      // Visual effects use absolute time. Update once per rendered frame,
      // even when physics needs two steps. Pickups stay in the simulation.
      if(!refreshEffects)continue;
      if(!chunk.group.visible){
        for(const effect of chunk.effects)if(effect.lamp)animateShort(effect,this.time,this.reducedMotion);
        continue;
      }
      chunk.group.userData.updateBirds?.(this.time,this.camera.position);
      for(const {puff,x,y,z,phase} of chunk.smoke){
        const age=(this.time*.19+phase)%1,scale=.35+age*1.65;
        puff.position.set(x+age*3,y+age*9,z+age*1.5);
        puff.scale.set(scale,scale*.85,scale);
      }
      for(const effect of chunk.effects){
        if(effect.kind==='water')animateSpray(effect,this.time);
        else if(effect.kind==='short')animateShort(effect,this.time,this.reducedMotion);
        else animateFire(effect,this.time);
      }
    }
  }
  get walls(){
    const terrain=this.wallCache||[...this.chunks.values()].flatMap(chunk=>chunk.walls);
    const perimeter=this.mission&&!this.mission.done?this.mission.perimeter:null;
    return perimeter?.length?[...terrain,...perimeter]:terrain;
  }
  shotWalls(){
    const perimeter=this.mission&&!this.mission.done?this.mission.perimeter:null;
    if(!perimeter?.length)return this.wallMeshes;
    if(this.mission.shotRevision!==this.wallRevision||!this.mission.shotMeshes){
      this.mission.shotMeshes=this.wallMeshes.concat(perimeter.map(w=>w.mesh));
      this.mission.shotRevision=this.wallRevision;
    }
    return this.mission.shotMeshes;
  }
  get dynamicCollisionWalls(){
    const units=[];
    for(const truck of this.trucks||[]){
      const p=truck.group.position,yaw=truck.group.rotation.y,cos=Math.abs(Math.cos(yaw)),sin=Math.abs(Math.sin(yaw));
      units.push({x:p.x,z:p.z,w:3.1*cos+6.2*sin,d:6.2*cos+3.1*sin,bottom:p.y,top:p.y+2.35,mesh:truck.group,unit:truck});
    }
    if(this.mission&&!this.mission.done){
      const {min,max}=this.mission.target;
      units.push({x:(min.x+max.x)/2,z:(min.z+max.z)/2,w:max.x-min.x,d:max.z-min.z,bottom:Math.max(0,min.y),top:max.y,mesh:this.mission.group});
    }
    return units;
  }
  get collisionWalls(){
    const units=this.dynamicCollisionWalls;
    return units.length?[...this.walls,...units]:this.walls;
  }
  nearbyWalls(minX,minZ,maxX,maxZ,includeUnits=false){
    const terrain=this.wallIndex?.query(minX,minZ,maxX,maxZ)||this.wallCache||this.walls;
    const mission=this.mission&&!this.mission.done?this.mission:null;
    let walls=terrain;
    if(mission?.perimeter.length){
      mission.perimeterIndex??=new WallIndex(mission.perimeter,4);
      const extra=mission.perimeterIndex.query(minX,minZ,maxX,maxZ);
      if(extra.length)walls=terrain.concat(extra);
    }
    if(!includeUnits)return walls;
    if(!this.trucks?.length){
      if(!mission)return walls;
      const {min,max}=mission.target;
      if(max.x<minX||min.x>maxX||max.z<minZ||min.z>maxZ)return walls;
    }
    for(const w of this.dynamicCollisionWalls){
      if(w.x+w.w/2<minX||w.x-w.w/2>maxX||w.z+w.d/2<minZ||w.z-w.d/2>maxZ)continue;
      if(walls===terrain)walls=terrain.slice();
      walls.push(w);
    }
    return walls;
  }
  blocked(x,z,r=.35,feet=0,height=1.72,ignoredUnit=null){
    if(this.mapLimits&&(Math.abs(x)+r>(this.mapLimits.x+.5)*SECTOR-1||Math.abs(z)+r>(this.mapLimits.z+.5)*SECTOR-1))return true;
    return this.nearbyWalls(x-r,z-r,x+r,z+r,true).some(w=>{
      if(ignoredUnit&&w.unit===ignoredUnit)return false;
      const margin=w.mesh.userData.accessLanding?Math.min(r,.08):r;
      return Math.abs(x-w.x)<w.w/2+margin&&Math.abs(z-w.z)<w.d/2+margin&&feet<wallTop(w,x,z)-.035&&feet+height>wallBottom(w,x,z)+.035;
    });
  }
  groundAt(x,z){
    if(this.town)return poolFloor(x,z);
    if(this.map==='cartagena')return bayHeight(x,z);
    if(this.map==='cocha')return cochaHeight(x,z);
    return this.map==='aponte'?schoolHeight(x,z):this.map==='mocoa'?riverBed(x,z):0;
  }
  surfaceAt(x,z,maxHeight,r=BODY_RADIUS){
    let top=this.groundAt(x,z);
    for(const w of this.nearbyWalls(x-r,z-r,x+r,z+r,true)){
      const margin=w.mesh.userData.accessLanding?Math.min(r,.08):r;
      if(Math.abs(x-w.x)>=w.w/2+margin||Math.abs(z-w.z)>=w.d/2+margin)continue;
      const height=wallTop(w,x,z);
      if(height<=maxHeight+.001)top=Math.max(top,height);
    }
    return top;
  }
  visibleFloorAt(x,z,maxHeight){
    let top=this.surfaceAt(x,z,maxHeight,0);
    const chunk=this.chunks.get(Math.round(x/SECTOR)+','+Math.round(z/SECTOR));
    for(const mesh of chunk?.floors||[]){
      if(mesh.geometry!==this.box||mesh.isInstancedMesh||mesh.scale.y>.25||mesh.scale.x<1||mesh.scale.z<1)continue;
      const height=mesh.position.y+mesh.scale.y/2;
      if(height<=maxHeight&&height>top&&Math.abs(x-mesh.position.x)<=mesh.scale.x/2&&Math.abs(z-mesh.position.z)<=mesh.scale.z/2)top=height;
    }
    return top;
  }
  walkingHeight(x,z,feet,r=BODY_RADIUS,maxStep=.4){
    const surface=this.surfaceAt(x,z,feet+maxStep,r);
    return Math.abs(surface-feet)<=maxStep?surface:feet;
  }
  slideAt(x,z,feet){
    return this.slideWalls.find(w=>Math.abs(x-w.x)<w.w/2&&Math.abs(z-w.z)<w.d/2&&Math.abs(wallTop(w,x,z)-feet)<.3);
  }
  safeLanding(x,z,feet){
    return feet-this.surfaceAt(x,z,feet+1,.18)<=2;
  }
  movePlayer(dx,dz,dt){
    const p=this.camera.position;
    let feet=p.y-(this.eyeHeight||EYE_HEIGHT);
    if(!this.crouching&&this.blocked(p.x,p.z,BODY_RADIUS,feet,EYE_HEIGHT))this.setCrouch(true);
    this.crouchBlend+=(Number(this.crouching)-this.crouchBlend)*(1-Math.exp(-dt*13));
    this.eyeHeight=EYE_HEIGHT-.62*this.crouchBlend;
    const height=this.eyeHeight+.02;
    if(this.grounded)this.jumpsUsed=0;
    if(this.jumpQueued&&!this.crouching&&this.localAlive&&(this.grounded||this.jumpsUsed===1)){
      this.verticalSpeed=this.grounded?6.8:6.3;this.grounded=false;this.jumpsUsed++;
    }
    this.jumpQueued=false;
    this.verticalSpeed-=16*dt;
    let nextFeet=feet+this.verticalSpeed*dt;
    if(this.verticalSpeed>0){
      for(const w of this.nearbyWalls(p.x-BODY_RADIUS,p.z-BODY_RADIUS,p.x+BODY_RADIUS,p.z+BODY_RADIUS,true))if(Math.abs(p.x-w.x)<w.w/2+BODY_RADIUS&&Math.abs(p.z-w.z)<w.d/2+BODY_RADIUS){
        const bottom=wallBottom(w,p.x,p.z);
        if(feet+height<=bottom&&nextFeet+height>=bottom){nextFeet=bottom-height-.02;this.verticalSpeed=0}
      }
    }
    if(this.verticalSpeed<=0){
      const surface=this.surfaceAt(p.x,p.z,feet+.05);
      if(nextFeet<=surface){
        const impact=-this.verticalSpeed;
        nextFeet=surface;this.verticalSpeed=0;this.grounded=true;
        if(!this.networked&&impact>13&&this.localAlive)this.callbacks.damage(impact>=21?1000:Math.round((impact-12)*5),false);
      }
      else this.grounded=false;
    }
    feet=nextFeet;
    const slide=this.grounded&&this.slideAt(p.x,p.z,feet);
    if(slide){
      const {axis,start,end,from,to}=slide.ramp,down=Math.sign(start-end)*Math.sign(to-from);
      const drift=down*dt*9;
      if(axis==='x'){dx=drift;dz=clamp(dz,-dt*2,dt*2)}else{dz=drift;dx=clamp(dx,-dt*2,dt*2)}
    }
    const step=(x,z)=>{
      const top=this.grounded?this.walkingHeight(x,z,feet,BODY_RADIUS,.48):feet;
      if(!this.blocked(x,z,BODY_RADIUS,top,height)){feet=top;p.x=x;p.z=z}
    };
    // Pequeños pasos horizontales conservan el contacto incluso en rampas empinadas.
    const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.065));
    for(let i=0;i<steps;i++){step(p.x+dx/steps,p.z);step(p.x,p.z+dz/steps)}
    p.y=feet+this.eyeHeight;
  }
  setSensitivity(value){this.sensitivity=clamp(Number(value)||1,.25,2)}
  setScopeSensitivity(value){this.scopeSensitivity=clamp(Number(value)||.45,.1,1.5)}
  setFireSensitivity(value){this.fireSensitivity=clamp(Number(value)||.75,.2,2)}
  setMoveSensitivity(value){this.moveSensitivity=clamp(Number(value)||1,.4,1.6)}
  lookSensitivity(){return zoomLookSensitivity(this.sensitivity,this.scopeSensitivity,this.zoom)}
  setCrouch(active){
    if(!active&&this.blocked(this.camera.position.x,this.camera.position.z,BODY_RADIUS,this.camera.position.y-this.eyeHeight,EYE_HEIGHT+.02))return;
    this.crouching=!!active;
    if(active)this.runningFast=false;
    this.controls?.classList.toggle('sprinting',this.runningFast);
    document.querySelector('#crouch-btn')?.setAttribute('aria-pressed',String(this.crouching));
  }
  clearInput(){
    this.callbacks.stopFire?.();
    this.setMissionInteraction(false);
    this.callbacks.missionInteraction?.(false);
    this.keys.clear();this.joy={x:0,y:0};this.runningFast=false;this.jumpQueued=false;
    this.setGamepadInput();
    this.setFireStick();
    this.moveVelocity?.set(0,0);
    this.controls.classList.remove('sprinting');
    this.controls.querySelector('i').style.transform='';
    this.callbacks.movement?.(0,0,0);
  }
  setGamepadInput(x=0,y=0,lookX=0,lookY=0,sprint=false){
    this.gamepadInput={x,y,lookX,lookY,sprint};
  }
  dragLook(dx,dy){
    if(this.paused||!this.localAlive)return;
    const sensitivity=.004*this.lookSensitivity();
    this.yaw-=dx*sensitivity;
    this.pitch=clamp(this.pitch-dy*sensitivity,-1.15,1.15);
  }
  setFireStick(x=0,y=0){
    this.fireLook.x=clamp(x,-1,1);this.fireLook.y=clamp(y,-1,1);
  }
  setPaused(active){this.paused=!!active;if(active){this.cancelMelee();this.clearInput()}}
  setTeamAlive(local,peer){
    if(this.localAlive&&!local)this.clearInput();
    this.localAlive=!!local;this.peerAlive=!!peer;
  }
  requestRespawn(){this.cancelMelee();this.respawnPending=true}
  respawn(){
    this.respawnPending=false;const p=this.camera.position;
    let site=null;
    for(let radius=2;radius<=16&&!site;radius+=2)for(let i=0;i<16;i++){
      const angle=i*Math.PI/8,x=p.x+Math.sin(angle)*radius,z=p.z+Math.cos(angle)*radius;
      if(this.chunks.has(Math.round(x/SECTOR)+','+Math.round(z/SECTOR))&&!this.blocked(x,z,.5,0,2)&&this.bots.every(bot=>Math.hypot(bot.group.position.x-x,bot.group.position.z-z)>4)){site={x,z};break}
    }
    if(site)p.set(site.x,EYE_HEIGHT,site.z);else p.set(0,EYE_HEIGHT,0);
    this.verticalSpeed=0;this.grounded=true;this.jumpsUsed=0;this.crouching=false;this.crouchBlend=0;this.eyeHeight=EYE_HEIGHT;this.clearInput();
  }
  bindControls(){
    const signal=this.abort.signal;
    const on=(target,event,fn)=>target.addEventListener(event,fn,{signal});
    on(window,'resize',()=>this.resize());
    const jumpButton=document.querySelector('#jump-btn');
    const crouchButton=document.querySelector('#crouch-btn');
    const setRun=active=>{this.runningFast=active;this.controls.classList.toggle('sprinting',active)};
    setRun(false);
    crouchButton.setAttribute('aria-pressed','false');
    on(crouchButton,'click',()=>{if(!this.paused&&this.localAlive)this.setCrouch(!this.crouching)});
    on(jumpButton,'pointerdown',e=>{e.preventDefault();if(!this.paused&&this.localAlive)this.jumpQueued=true});
    on(window,'blur',()=>{this.keys.clear();this.joy={x:0,y:0};setRun(false)});
    on(document,'keydown',e=>{
      if(this.paused||!this.localAlive)return;
      if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight','KeyR','KeyF','KeyC','ControlLeft','ControlRight'].includes(e.code)){
        e.preventDefault();this.keys.add(e.code);
        if(['KeyC','ControlLeft','ControlRight'].includes(e.code)&&!e.repeat)this.setCrouch(!this.crouching);
        if(e.code==='KeyR'&&!e.repeat)this.callbacks.reload();
        if(e.code==='Space'&&!e.repeat)this.jumpQueued=true;
        if(e.code==='KeyF'&&!e.repeat)this.callbacks.fire();
      }
    });
    on(document,'keyup',e=>{this.keys.delete(e.code);if(e.code==='KeyF')this.callbacks.stopFire?.()});
    let pointer=null,px=0,py=0;
    on(this.canvas,'pointerdown',e=>{if(this.paused||!this.localAlive)return;pointer=e.pointerId;px=e.clientX;py=e.clientY;this.canvas.setPointerCapture(pointer)});
    on(this.canvas,'pointermove',e=>{
      if(e.pointerId!==pointer||this.paused||!this.localAlive)return;
      this.dragLook(e.clientX-px,e.clientY-py);
      px=e.clientX;py=e.clientY;
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])
      on(this.canvas,event,e=>{if(e.pointerId===pointer)pointer=null});
    const stick=this.controls.querySelector('i');
    let movePointer=null;
    const move=e=>{
      if(e.pointerId!==movePointer||this.paused||!this.localAlive)return;
      const r=this.controls.getBoundingClientRect(),radius=r.width*.36;
      const vector=stickVector(e.clientX,e.clientY,r.left+r.width/2,r.top+r.height/2,radius,.10);
      const strength=Math.hypot(vector.x,vector.y),scaled=Math.pow(strength,1/this.moveSensitivity);
      const factor=strength?scaled/strength:0;
      setRun(!this.crouching&&scaled>=(this.runningFast?.52:.68));
      this.joy={x:vector.x*factor,y:vector.y*factor};
      const visualScale=this.controls.offsetWidth/Math.max(1,r.width);
      stick.style.transform='translate('+vector.visualX*visualScale+'px,'+vector.visualY*visualScale+'px)';
    };
    on(this.controls,'pointerdown',e=>{if(this.paused||!this.localAlive)return;movePointer=e.pointerId;this.controls.setPointerCapture(movePointer);move(e)});
    on(this.controls,'pointermove',move);
    for(const event of ['pointerup','pointercancel','lostpointercapture'])
      on(this.controls,event,e=>{if(e.pointerId===movePointer){movePointer=null;this.joy={x:0,y:0};stick.style.transform='';setRun(false)}});
  }
  resize(){
    this.applyGraphics();
    const canvas=this.renderer.domElement;
    const width=canvas.clientWidth||innerWidth,height=canvas.clientHeight||innerHeight;
    if(!width||!height)return;
    this.renderer.setSize(width,height,false);
    this.camera.aspect=width/height;this.camera.updateProjectionMatrix();
    if(this.paused&&this.running)this.renderer.render(this.scene,this.camera);
  }
  setZoom(zoom){this.zoomTarget=zoom}
  setWeapon(weapon){
    if(!VIRTUAL_WEAPONS.has(weapon))return this.weaponRevision;
    if(this.weapon!==weapon){this.weapon=weapon;this.weaponRevision++}
    this.reloading=false;return this.weaponRevision;
  }
  setReloading(active){this.reloading=!!active}
  truckOnLand(x,z){
    if(this.town){
      if(tamboSector(Math.round(x/SECTOR),Math.round(z/SECTOR)))return x<=-90&&Math.abs(z)<2;
      return true;
    }
    if(this.map!=='cocha'&&this.map!=='mocoa'&&this.map!=='cartagena')return true;
    // Reservar espacio para girar el camión de 3,1 x 6,2 m junto a la orilla.
    if(this.groundAt(x,z)<0)return false;
    for(const [dx,dz] of TRUCK_CLEARANCE){
      if(this.groundAt(x+dx,z+dz)<0)return false;
    }
    return true;
  }
  reinforcementSite(radius,sites){
    const p=this.camera.position;
    for(let i=0;i<100;i++){
      const angle=random(0,Math.PI*2),distance=random(14,32);
      const x=p.x+Math.sin(angle)*distance,z=p.z+Math.cos(angle)*distance;
      if(!this.chunks.has(Math.round(x/SECTOR)+','+Math.round(z/SECTOR)))continue;
      if(!this.truckOnLand(x,z)||this.blocked(x,z,radius,0,3)||sites.some(s=>Math.hypot(s.destination.x-x,s.destination.z-z)<10))continue;
      const destination=new THREE.Vector3(x,0,z);
      for(const yaw of [0,Math.PI/2,Math.PI,Math.PI*1.5].sort(()=>Math.random()-.5)){
        const direction=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
        const start=destination.clone().addScaledVector(direction,14);
        let clear=true;
        for(let step=-4;step<=17;step++){
          const point=destination.clone().addScaledVector(direction,step);
          if(!this.truckOnLand(point.x,point.z)||this.blocked(point.x,point.z,1.45,0,2.8)){clear=false;break}
        }
        if(clear)return {destination,start,yaw};
      }
    }
    return null;
  }
  createTruck(){
    const group=new THREE.Group(),hitboxes=[];
    this.buildWarTruck(group,hitboxes);
    for(const side of [-1,1]){
      const badge=this.mesh(group,this.materials.enemyInsignia,side*1.36,1.7,.8,2.2,1.12,.035);
      badge.rotation.y=side*Math.PI/2;
    }
    this.mesh(group,this.materials.enemyInsignia,0,1.75,2.96,1.6,.9,.035);
    batchRigidParts(group);
    if(this.blackout)group.userData.lamp=attachLamp(this,group,true);
    return {group,hitboxes};
  }
  recycleTruck({group,hitboxes}){
    if(this.spareTrucks.length>=8){disposeRigidBatches(group);return}
    for(const {wheel} of group.userData.wheels)wheel.rotation.set(0,0,0);
    this.spareTrucks.push({group,hitboxes});
  }
  clearReinforcements(){
    for(const truck of this.trucks){this.scene.remove(truck.group);this.recycleTruck(truck)}
    for(const turret of this.turrets)this.scene.remove(turret.group);
    this.trucks=[];this.turrets=[];
  }
  setFactionBadge(texture){
    const m=this.materials;
    m.enemyInsignia.map=texture;
    m.enemyRed.color.set(0xffffff);
    m.enemyRed.map=texture;
    m.enemyRed.needsUpdate=true;
  }
  prepareReinforcements(){
    this.clearReinforcements();
    const m=this.materials;
    const faction=Math.floor(Math.random()*this.enemyInsignias.length);
    this.setFactionBadge(this.enemyInsignias[faction]);
    const reserved=this.mission?.kind==='rescue'?RESCUE_GUARDS:0;
    const infantryCount=Math.max(0,this.waveSize-reserved-(dogWave(this.wave)?5:0));
    const truckCount=Math.ceil(infantryCount/TRUCK_CAPACITY);
    for(let i=0;i<truckCount;i++){
      const site=this.reinforcementSite(1.6,this.trucks);
      if(!site)continue;
      const {group,hitboxes}=this.spareTrucks.pop()||this.createTruck();
      group.position.copy(site.start);group.rotation.y=site.yaw;group.visible=true;
      const passengers=Math.min(TRUCK_CAPACITY,infantryCount-i*TRUCK_CAPACITY);
      this.scene.add(group);this.trucks.push({group,hitboxes,health:260,destination:site.destination,arrived:false,truck:true,passengers});
    }
    for(const truck of this.trucks.slice(0,Math.min(3,1+Math.floor(this.wave/2)))){
      const group=new THREE.Group(),head=new THREE.Group();group.add(head);head.position.y=.62;
      const hitboxes=[this.mesh(group,m.dark,0,.13,0,1.3,.26,1.3),this.mesh(group,m.steel,0,.38,0,.45,.5,.45),this.mesh(head,m.gunMetal,0,0,0,.65,.45,.9),this.mesh(head,m.steel,0,.08,1,.18,.18,1.6),this.mesh(head,m.crate,.43,0,0,.35,.5,.65),this.mesh(head,m.hostile,0,.28,0,.22,.12,.22)];
      group.position.copy(truck.group.position).add(new THREE.Vector3(0,2.4,0));
      this.scene.add(group);this.turrets.push({group,head,hitboxes,health:120,nextShot:this.time+3,burst:0,turret:true,truck});
    }
    this.reinforcementWave=this.wave;
  }
  buildWarTruck(group,hitboxes){
    const m=this.materials;
    if(!m.camo){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#4a5236';ctx.fillRect(0,0,128,128);
      for(let i=0;i<70;i++){ctx.fillStyle=['#2b3022','#6a6440','#3b4a2c','#1d2019'][i%4];ctx.beginPath();ctx.ellipse(random(0,128),random(0,128),random(6,20),random(4,12),random(0,3),0,Math.PI*2);ctx.fill()}
      const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.textures.push(texture);
      m.camo=new THREE.MeshStandardMaterial({map:texture,metalness:.45,roughness:.6});
      m.headlight=new THREE.MeshBasicMaterial({color:0xfff1b0});
    }
    const box=(mat,x,y,z,w,h,depth,tilt=0,turn=0,roll=0)=>{const part=this.mesh(group,mat,x,y,z,w,h,depth);part.rotation.set(tilt,turn,roll);return part};
    const tube=(mat,x,y,z,size,length,axis='z')=>{const part=new THREE.Mesh(this.cylinder,mat);part.position.set(x,y,z);part.scale.set(size,length,size);if(axis==='z')part.rotation.x=Math.PI/2;if(axis==='x')part.rotation.z=Math.PI/2;group.add(part);return part};
    // Casco blindado con morro inclinado.
    hitboxes.push(box(m.dark,0,.72,0,2.3,.4,5.9),box(m.camo,0,1.5,.8,2.55,1.3,4),box(m.camo,0,1.3,-1.9,2.5,.95,1.5),box(m.camo,0,1.85,-1.65,2.35,.2,1.5,.42),box(m.camo,0,1.05,-2.85,2.4,.2,.75,-.65));
    // Visores blindados, faldones inclinados y remaches.
    for(const x of [-.55,.55])box(m.vehicleGlass,x,2.02,-1.3,.8,.22,.1,-.25);
    for(const side of [-1,1]){
      box(m.camo,side*1.17,2.1,.8,.12,.5,3.9,0,0,side*.45);
      box(m.camo,side*1.55,1.12,.2,.14,.35,5);
      for(const z of [-.8,.2,1.2,2.2])box(m.steel,side*1.29,1.45,z,.06,.9,.08);
      // Ametralladora lateral, escape humeante y antena con banderín.
      box(m.gunMetal,side*1.42,1.65,-1.4,.3,.3,.45);tube(m.gunMetal,side*1.46,1.65,-2.05,.1,1);
      tube(m.dark,side*1.05,2.1,2.75,.22,1.3,'y');tube(m.steel,side*1.05,2.8,2.75,.3,.12,'y');
      tube(m.steel,side*1.1,3,2.2,.035,1.7,'y');box(m.hostile,side*1.1,3.72,2.38,.03,.22,.36);
      // Faros con rejilla.
      box(m.headlight,side*.85,1.3,-2.68,.3,.18,.06);box(m.steel,side*.85,1.3,-2.73,.04,.26,.04);
      for(const z of [-2.1,.75,2.1]){
        // Cada rueda es un grupo propio para que pueda rodar y girar.
        const wheel=new THREE.Group();wheel.position.set(side*1.4,.62,z);wheel.rotation.order='YXZ';group.add(wheel);
        wheel.add(tube(m.dark,0,0,0,1.24,.55,'x'),tube(m.camo,side*.29,0,0,.66,.08,'x'),tube(m.steel,side*.35,0,0,.24,.12,'x'),box(m.steel,side*.36,0,0,.04,.56,.09),box(m.steel,side*.36,0,0,.04,.09,.56));
        if(graphics.segments>12)for(let k=0;k<8;k++){const angle=k*Math.PI/4;wheel.add(box(m.dark,0,Math.sin(angle)*.62,Math.cos(angle)*.62,.58,.13,.2,-angle))}
        (group.userData.wheels??=[]).push({wheel,side,front:z<-1});
      }
    }
    // Ariete delantero con púas.
    box(m.steel,0,.8,-3.15,2.8,.28,.2);
    for(const x of [-1.1,-.55,0,.55,1.1])box(m.gunMetal,x,.8,-3.35,.14,.14,.4,0,Math.PI/4);
    for(let x=-.9;x<=.9;x+=.3)box(m.dark,x,1.3,-2.67,.1,.45,.05);
    // Puerta trasera, repuesto y sacos de arena.
    box(m.dark,0,1.5,2.83,1.9,1.2,.06);tube(m.dark,0,.95,3,.8,.25);
    for(const z of [1.35,2.05,2.6])for(const x of [-.85,-.3,.3,.85])box(m.crate,x,2.24,z,.5,.18,.3,0,x*.15);
  }
  spinWheels(truck,dt){
    const {position,rotation,userData}=truck.group,last=truck.last;
    truck.last={x:position.x,z:position.z,yaw:rotation.y};
    if(!last||!userData.wheels||dt<=0)return;
    // Avance en la dirección del frente y cambio de rumbo desde el cuadro anterior.
    const forward=-(position.x-last.x)*Math.sin(rotation.y)-(position.z-last.z)*Math.cos(rotation.y);
    const turn=Math.atan2(Math.sin(rotation.y-last.yaw),Math.cos(rotation.y-last.yaw));
    const steer=clamp(turn/dt*.3,-.5,.5);
    for(const {wheel,side,front} of userData.wheels){
      // Al girar, las ruedas de un lado recorren más que las del otro.
      wheel.rotation.x-=(forward+side*1.4*turn)/.68;
      if(front)wheel.rotation.y+=(steer-wheel.rotation.y)*Math.min(1,dt*8);
    }
  }
  updateTrucks(dt){
    for(const truck of this.trucks){
      this.spinWheels(truck,dt);
      if(truck.arrived){this.patrolTruck(truck,dt);continue}
      const delta=truck.destination.clone().sub(truck.group.position),distance=delta.length();
      if(distance<.2){truck.group.position.copy(truck.destination);truck.arrived=true;continue}
      const p=this.camera.position,px=p.x-truck.group.position.x,pz=p.z-truck.group.position.z;
      if(p.y-this.eyeHeight<2.35&&Math.hypot(px,pz)<4.2&&px*delta.x+pz*delta.z>0)continue;
      truck.group.position.addScaledVector(delta,Math.min(1,dt*6/distance));
    }
  }
  patrolTruck(truck,dt){
    // Espera a que bajen los soldados y luego recorre el mapa hasta que termine la ronda.
    truck.stopUntil??=this.time+8;
    if(truck.passengers>0&&this.time<truck.stopUntil)return;
    truck.patrol=true;
    const pos=truck.group.position;
    if(!truck.route){
      if(this.time<(truck.retryAt||0))return;
      truck.route=this.truckRoute(pos,truck);
      if(!truck.route){truck.retryAt=this.time+1;return}
    }
    const delta=truck.route.clone().sub(pos),distance=delta.length();
    if(distance<.3){truck.route=null;return}
    const yaw=Math.atan2(-delta.x,-delta.z),turn=Math.atan2(Math.sin(yaw-truck.group.rotation.y),Math.cos(yaw-truck.group.rotation.y));
    truck.group.rotation.y+=Math.sign(turn)*Math.min(Math.abs(turn),dt*2.2);
    if(Math.abs(turn)>.15)return;
    // Frena si el jugador está delante, para no atravesarlo.
    const p=this.camera.position,px=p.x-pos.x,pz=p.z-pos.z;
    if(Math.hypot(px,pz)<5&&px*delta.x+pz*delta.z>0)return;
    pos.addScaledVector(delta,Math.min(1,dt*5/distance));
  }
  truckRoute(from,truck){
    for(let i=0;i<30;i++){
      const angle=random(0,Math.PI*2),length=random(8,26);
      const x=from.x+Math.sin(angle)*length,z=from.z+Math.cos(angle)*length;
      if(!this.chunks.has(Math.round(x/SECTOR)+','+Math.round(z/SECTOR)))continue;
      let clear=true;
      for(let step=1;step<=length+1&&clear;step++){
        const t=Math.min(1,step/length);
        const px=from.x+(x-from.x)*t,pz=from.z+(z-from.z)*t;
        clear=this.truckOnLand(px,pz)&&!this.blocked(px,pz,1.45,0,2.8,truck);
      }
      if(clear)return new THREE.Vector3(x,from.y,z);
    }
    return null;
  }
  updateTurrets(){
    const p=this.camera.position;
    for(const turret of this.turrets){
      turret.group.position.copy(turret.truck.group.position).add(new THREE.Vector3(0,2.4,0));
      const pos=turret.group.position,dist=Math.hypot(p.x-pos.x,p.z-pos.z);
      if(dist>32||!this.localAlive)continue;
      turret.head.rotation.y=Math.atan2(p.x-pos.x,p.z-pos.z);
      const from=new THREE.Vector3(pos.x,pos.y+.72,pos.z);
      if(this.time<turret.nextShot||this.lineBlocked(from,p))continue;
      turret.burst++;
      turret.nextShot=this.time+(turret.burst>=6?2.4:.12);
      if(turret.burst>=6)turret.burst=0;
      const target=p.clone(),hit=Math.random()<.35;
      if(!hit)target.x+=random(.65,2)*(Math.random()<.5?-1:1);
      this.trace(from,target);this.botGunSound('smg',from);
      if(!hit)this.bulletFlyby(from,target);
      if(hit)this.callbacks.damage(3,false);
    }
  }
  spawnZombie(){
    const p=this.coop&&this.peerAlive&&(!this.localAlive||this.waveSpawned%2===1)?this.peerEye():this.camera.position;
    let site=null;
    for(let i=0;i<36;i++){
      const angle=random(0,Math.PI*2),distance=random(12,26);
      const x=p.x+Math.sin(angle)*distance,z=p.z+Math.cos(angle)*distance;
      if(!this.chunks.has(Math.round(x/SECTOR)+','+Math.round(z/SECTOR))||this.blocked(x,z,.55)||this.bots.some(b=>Math.hypot(b.group.position.x-x,b.group.position.z-z)<1.8))continue;
      site=new THREE.Vector3(x,0,z);break;
    }
    if(!site)return false;
    const leaper=this.waveSpawned%5===2&&this.bots.filter(b=>b.leaper).length<2;
    const bloater=!leaper&&this.waveSpawned%8===4;
    const runner=!leaper&&!bloater&&this.wave>=3&&Math.random()<Math.min(.45,.12+this.wave*.025);
    this.bots.push(this.createZombie(site,runner,leaper,bloater));
    return true;
  }
  createZombie(site,runner,leaper=false,bloater=false){
    const m=this.materials;
    if(!this.zombieParts){
      this.zombieParts=zombieParts(graphics.segments);
      const weathering=combatTexture();
      this.textures.push(weathering);
      m.zombieBody=new THREE.MeshStandardMaterial({map:weathering,vertexColors:true,roughness:.94});
      m.leaperBody=new THREE.MeshStandardMaterial({map:weathering,color:0xb6c7b5,vertexColors:true,roughness:.84});
      m.leaperEyes=new THREE.MeshBasicMaterial({color:0xbaf752});
      m.zombieEyes=new THREE.MeshBasicMaterial({color:0xffdc84});
      m.runnerEyes=new THREE.MeshBasicMaterial({color:0xff7a46});
    }
    const group=new THREE.Group(),rig=new THREE.Group(),hitboxes=[];group.add(rig);group.position.copy(site);
    const joint=(parent,x,y,z)=>{const pivot=new THREE.Group();pivot.position.set(x,y,z);parent.add(pivot);return pivot};
    const part=(parent,key,material=leaper?m.leaperBody:m.zombieBody)=>{
      const mesh=new THREE.Mesh(this.zombieParts[key],material);
      mesh.matrixAutoUpdate=false;
      parent.add(mesh);
      return mesh;
    };
    // Keep the original collision volumes independent of clothing, fingers and detail level.
    const hit=(parent,x,y,z,w,h,d,geometry=this.sphere)=>{
      const mesh=new THREE.Mesh(geometry,m.zombieBody);
      mesh.position.set(x,y,z);mesh.scale.set(w,h,d);
      mesh.visible=false;mesh.userData.batchedHitbox=true;
      mesh.updateMatrix();mesh.matrixAutoUpdate=false;
      parent.add(mesh);hitboxes.push(mesh);
    };
    const shirt=runner?'runner':'walker';
    const spine=joint(rig,0,1.02,0),torso=joint(spine,0,-1.02,0);
    part(torso,leaper?'beast':bloater?'bloater':shirt);part(joint(rig,0,.96,0),'hips');
    if(bloater)hit(torso,0,1.2,.08,.43,.41,.41);
    else hit(torso,0,1.28,0,.27,.35,.16);
    hit(rig,0,.96,0,.25,.15,.16);
    const neck=joint(torso,0,1.59,0),head=joint(neck,0,.09,0);
    part(head,leaper?'beastHead':'head');part(head,leaper?'beastEyes':'eyes',leaper?m.leaperEyes:runner?m.runnerEyes:m.zombieEyes);
    hit(head,0,.07,0,.135,.19,.13);
    if(leaper)hit(head,0,.026,.175,.097,.071,.125);
    head.traverse(piece=>{piece.userData.head=true});
    const legs=[],arms=[];
    for(const side of [-1,1]){
      const hip=joint(rig,side*.13,.94,0),knee=joint(hip,0,-.43,0),ankle=joint(knee,0,-.41,0),toe=joint(ankle,0,-.06,.07);
      part(hip,leaper?'hindThigh':'thigh');part(knee,leaper?'hindShin':'shin');part(toe,leaper?'paw':'shoe');
      hit(hip,0,-.2,0,.12,.24,.12);
      hit(knee,0,-.2,0,.085,.23,.085);
      hit(toe,0,0,0,.19,.10,.29,this.box);
      legs.push({hip,knee,ankle,toe});
      const shoulder=joint(torso,side*(bloater?.38:.26),1.46,0),elbow=joint(shoulder,0,-.32,0),wrist=joint(elbow,0,-.30,0);
      part(shoulder,leaper?'haunch':shirt+'Sleeve');part(elbow,'forearm');part(wrist,'hand'+side);
      if(leaper)part(wrist,'claws'+side);
      if(bloater){
        hip.position.x=side*.19;
        hip.scale.set(1.52,1,1.52);
        shoulder.scale.set(1.32,1,1.32);
      }
      hit(shoulder,0,-.14,0,.105,.19,.105);
      hit(elbow,0,-.14,0,.08,.19,.08);
      hit(wrist,0,-.035,0,.075,.10,.055);
      arms.push({shoulder,elbow,wrist});
    }
    const gun=joint(rig,0,0,0);gun.visible=false;
    this.scene.add(group);
    return {group,rig,spine,neck,head,legs,arms,gun,hitboxes,zombie:true,runner,leaper,bloater,nextLeap:this.time+.45,id:this.wave+':'+this.waveSpawned,
      health:Math.min(210,80+this.wave*8)*(bloater?2:1),speed:bloater?1.85:leaper?3.25:runner?random(5.1,6.2):random(1.7,2.5)+Math.min(1,this.wave*.055),
      nextShot:0,decisionAt:0,goal:null,path:[],strafe:this.waveSpawned%2?1:-1,stuckTime:0,crouch:0,verticalSpeed:0,grounded:true,jumpAt:0,walkPhase:random(0,6),walkBlend:0,wasGrounded:true};
  }
  burstZombie(bot){
    const center=bot.group.position.clone();center.y+=1.1;
    const hurt=(eye,peer)=>{
      const distance=center.distanceTo(eye);
      if(distance<3.8&&!this.lineBlocked(center,eye))
        this.callbacks.damage(Math.ceil(85*(1-distance/3.8)),peer);
    };
    bot.burst=true;
    this.explodeUnit(bot);
    this.bloodImpact(center,100);
    this.damageBot(bot,bot.health);
    if(this.localAlive)hurt(this.camera.position,false);
    if(this.coop&&this.peerAlive)hurt(this.peerEye(),true);
  }
  updateZombie(bot,dt,target,targetPeer){
    if(bot.knockback&&this.time<bot.knockedUntil){bot.leap=null;this.updateKnockback(bot,dt);return}
    if(bot.knockback){bot.knockback=null;bot.rig.rotation.set(0,0,0);bot.rig.position.y=0;bot.decisionAt=0}
    const pos=bot.group.position,feet=target.clone();feet.y=Math.max(this.groundAt(target.x,target.z),target.y-this.eyeHeight);
    const distance=Math.hypot(feet.x-pos.x,feet.z-pos.z);
    const close=distance<(bot.bloater?2:1.55)&&Math.abs(feet.y-pos.y)<.85&&!this.lineBlocked(pos.clone().add(new THREE.Vector3(0,1.25,0)),target);
    if(bot.bloater&&(close||bot.burstAt)){
      bot.burstAt??=this.time+.85;
      bot.walkBlend=0;
      this.poseLegs(bot,dt,0,bot.grounded,bot.verticalSpeed);
      this.poseZombie(bot,clamp(1-(bot.burstAt-this.time)/.85,0,1));
      if(this.time>=bot.burstAt)this.burstZombie(bot);
      return;
    }
    if(bot.leaper&&!close&&!bot.attackAt&&bot.grounded&&this.time>=bot.nextLeap&&this.takeDecisionSlot()){
      bot.leap=chaseLeap(this,pos,feet);
      bot.nextLeap=this.time+(bot.leap?bot.leap.duration+random(.55,1.15):.48);
      if(bot.leap){bot.goal=null;bot.path=[];bot.group.rotation.y=Math.atan2(bot.leap.to.x-pos.x,bot.leap.to.z-pos.z)}
    }
    if(bot.leap){
      advanceLeap(this,bot,dt);
      bot.walkBlend=0;
      this.poseLegs(bot,dt,0,bot.grounded,bot.verticalSpeed);
      this.poseZombie(bot,0);
      return;
    }
    if(close){bot.goal=null;bot.path=[];bot.decisionAt=0}
    else if(this.time>=bot.decisionAt&&this.takeDecisionSlot()){
      const stride=bot.leaper&&bot.grounded?roofStride(this,pos,feet):null;
      bot.goal=stride||feet;
      const climbing=feet.y-pos.y>.4;
      const needsPath=climbing||this.lineBlocked(pos.clone().add(new THREE.Vector3(0,.9,0)),feet.clone().add(new THREE.Vector3(0,.9,0)));
      // Conserva el acceso elegido aunque el jugador se mueva por la azotea.
      if(stride)bot.path=[];
      else if(!needsPath){if(!bot.path[0]?.stair)bot.path=[]}
      else if(!climbing||!bot.path.some(node=>node.stair))bot.path=this.pathTo(pos,feet,true);
      bot.decisionAt=this.time+random(.65,1.05);
    }
    const oldX=pos.x,oldZ=pos.z;
    bot.verticalSpeed-=16*dt;
    const floor=this.surfaceAt(pos.x,pos.z,pos.y+.05,.4),next=pos.y+bot.verticalSpeed*dt;
    if(next<=floor){pos.y=floor;bot.verticalSpeed=0;bot.grounded=true}else{pos.y=next;bot.grounded=false}
    this.moveBot(bot,dt);
    const traveled=Math.hypot(pos.x-oldX,pos.z-oldZ);
    bot.walkPhase+=traveled*3.6;
    bot.walkBlend+=(Math.min(1,traveled/Math.max(.001,dt*2))-bot.walkBlend)*(1-Math.exp(-dt*8));
    const yaw=traveled>.001?Math.atan2(pos.x-oldX,pos.z-oldZ):Math.atan2(target.x-pos.x,target.z-pos.z);
    bot.group.rotation.y+=Math.atan2(Math.sin(yaw-bot.group.rotation.y),Math.cos(yaw-bot.group.rotation.y))*(1-Math.exp(-dt*9));
    this.poseLegs(bot,dt,bot.walkBlend,bot.grounded,bot.verticalSpeed);
    if(close&&this.time>=bot.nextShot&&!bot.attackAt)bot.attackAt=this.time+.28;
    const attack=bot.attackAt?clamp(1-(bot.attackAt-this.time)/.28,0,1):Math.max(0,(bot.attackBlend||0)-dt*3.4);
    this.poseZombie(bot,attack);
    if(bot.attackAt&&this.time>=bot.attackAt){
      bot.attackAt=0;bot.nextShot=this.time+(bot.runner?.9:1.3);
      if(close&&(targetPeer||this.localAlive))this.callbacks.damage(Math.min(24,9+this.wave)+(bot.runner?3:0),targetPeer);
    }
  }
  poseZombie(bot,attack){
    bot.attackBlend=attack;
    const phase=bot.walkPhase,motion=bot.walkBlend,runner=bot.runner;
    const sway=Math.sin(phase)*motion,breath=Math.sin(this.time*2.6+phase*.23);
    bot.spine.rotation.x=(runner?.29:.18)+motion*.12+attack*.24+breath*.022;
    if(bot.bloater){
      const swell=1+attack*(.30+.055*Math.sin(this.time*31));
      bot.spine.scale.set(swell,1,swell);
      bot.spine.rotation.x=.07+breath*.04-attack*.16;
    }
    const flying=bot.leaper&&!bot.grounded;
    if(bot.leaper){
      bot.spine.rotation.x=flying?1.03:1.54-.23*attack;
      if(!flying){
        bot.rig.position.y=-.27+breath*.008+motion*.017*Math.cos(2*phase);
        bot.spine.rotation.y=0;
        bot.spine.rotation.z=0;
        for(const [i,{hip,knee,ankle,toe}] of bot.legs.entries()){
          const step=phase+i*Math.PI,lift=Math.max(0,-Math.cos(step))*motion;
          const bend=.84+.21*lift,swing=Math.sin(step)*motion*.38;
          hip.rotation.set(-bend+swing,0,(i?1:-1)*.16);
          knee.rotation.x=2*bend;
          ankle.rotation.x=-bend-swing;
          toe.rotation.x=0;
        }
      }
    }
    bot.rig.rotation.z=bot.leaper?0:sway*(runner?.042:.085);
    bot.neck.rotation.x=-bot.spine.rotation.x*.85+.04*breath;
    bot.head.rotation.z=(runner?-.055:.13)+sway*.075;
    for(const [i,arm] of bot.arms.entries()){
      const side=i?1:-1;
      if(bot.leaper&&!flying){
        // Patas diagonales en fase. El codo se flexiona al levantar la garra.
        const lift=Math.max(0,-side*Math.cos(phase))*motion;
        const bend=.34+lift*.42;
        const swing=side*sway*.46-.14-attack*.44;
        arm.shoulder.rotation.set(-bot.spine.rotation.x+bend+swing,0,side*.09);
        arm.elbow.rotation.x=-2*bend;
        arm.wrist.rotation.set(bend-swing-.79,0,-side*.09);
        continue;
      }
      const reach=bot.leaper?-2.4:runner?-.55+side*sway*.72:-1.12+side*(.24+sway*.18);
      arm.shoulder.rotation.set(THREE.MathUtils.lerp(reach,-2.05,attack),-side*.12,side*.16);
      arm.elbow.rotation.x=THREE.MathUtils.lerp(runner?-1.08:-.38+side*breath*.09,-.18,attack);
      arm.wrist.rotation.set(.39-attack*.48+breath*.1,side*.24,side*.17);
    }
  }
  spawn(){
    if(this.zombies)return this.spawnZombie();
    if(this.wave===1&&this.initialMission==='rescue'&&!this.mission)return false;
    const p=this.coop&&this.peerAlive&&(!this.localAlive||this.waveSpawned%2===1)?this.peerEye():this.camera.position;
    if(!this.networked&&dogWave(this.wave)&&(this.waveSpawned>=2||TEST_DOGS_FROM_START&&this.wave===1&&!this.mission)&&this.dogsSpawned<5){
      if(this.spawnDog(p)){this.dogsSpawned++;return true}
      return false;
    }
    let x,z,y=0,bestScore=-Infinity,transport=null;
    const roleRoll=Math.random();
    const operator=!this.networked&&this.dronesLaunched<5&&this.bots.filter(b=>b.droneOperator&&!b.launchedDrone).length<2&&roleRoll<.22;
    let role=operator?'marksman':roleRoll<.12?'assault':'flanker';
    const rescue=this.mission?.kind==='rescue';
    const guardIndex=rescue?this.mission.guardsSpawned:this.waveSpawned;
    const guarding=this.mission&&!this.mission.done&&guardIndex<(rescue?RESCUE_GUARDS:2);
    if(guarding){
      const pos=this.mission.group.position;
      if(rescue&&guardIndex>=6){
        const [dx,dz]=perimeterRoute[guardIndex-6];
        x=pos.x+dx;z=pos.z+dz;
      }else if(rescue&&guardIndex>=2){
        const [offset,depth]=guardIndex<4?[2,15]:[5,-2];
        x=pos.x+(guardIndex%2?offset:-offset);z=pos.z+depth;
      }else if(this.mission.kind==='rescue'){
        role='marksman';
        const side=guardIndex===0?-1:1;
        x=pos.x+side*(this.mission.compoundSize-1.5);z=pos.z-this.mission.compoundSize+2.3;y=3.1;
      }
      for(let i=0;i<24;i++){
        if(x!=null)break;
        const angle=random(0,Math.PI*2),distance=this.mission.kind==='rescue'?random(2.5,this.mission.compoundSize-1.6):random(2.5,5);
        const gx=pos.x+Math.sin(angle)*distance,gz=pos.z+Math.cos(angle)*distance;
        if(!this.blocked(gx,gz,.6)&&this.bots.every(b=>Math.hypot(b.group.position.x-gx,b.group.position.z-gz)>2)){x=gx;z=gz;break}
      }
    }
    if(x==null&&!this.networked){
      for(const truck of this.trucks.slice().sort(()=>Math.random()-.5)){
        if(!truck.arrived||truck.patrol||truck.passengers<=0||truck.group.position.distanceTo(p)>48)continue;
        for(const offset of [-1.6,0,1.6]){
          const exit=truck.group.localToWorld(new THREE.Vector3(offset,0,3.8));
          if(this.blocked(exit.x,exit.z,.6)||Math.hypot(exit.x-p.x,exit.z-p.z)<8||this.bots.some(b=>b.group.position.distanceTo(exit)<2))continue;
          x=exit.x;z=exit.z;transport=truck;break;
        }
        if(x!=null)break;
      }
      if(x==null&&this.trucks.some(truck=>!truck.arrived&&truck.passengers>0))return false;
    }
    if(x==null){
    for(let i=0;i<36;i++){
      const angle=this.yaw+random(-Math.PI,Math.PI),distance=random(16,34);
      const sx=p.x-Math.sin(angle)*distance,sz=p.z-Math.cos(angle)*distance;
      if(!this.chunks.has(Math.round(sx/SECTOR)+','+Math.round(sz/SECTOR)))continue;
      if(this.blocked(sx,sz,.6)||!this.bots.every(b=>Math.hypot(b.group.position.x-sx,b.group.position.z-sz)>3))continue;
      const localX=Math.abs(sx-Math.round(sx/SECTOR)*SECTOR),localZ=Math.abs(sz-Math.round(sz/SECTOR)*SECTOR);
      const offRoad=localX>5&&localZ>5;
      const concealed=this.lineBlocked(new THREE.Vector3(sx,1.4,sz),p);
      const score=(offRoad?3:0)+(concealed?2:0)+Math.random()*2;
      if(score>bestScore){bestScore=score;x=sx;z=sz;y=0}
    }
    }
    if(x==null)return false;
    // Los guardias y los refuerzos a pie también consumen plazas de la ronda.
    if(!transport){
      const reserved=this.trucks.reduce((sum,truck)=>sum+truck.passengers,0);
      const pendingDogs=!this.networked&&dogWave(this.wave)?5-this.dogsSpawned:0;
      if(reserved>=this.waveSize-this.waveSpawned-pendingDogs)transport=this.trucks.find(truck=>truck.passengers>0);
    }
    if(transport)transport.passengers--;
    if(guarding&&rescue)this.mission.guardsSpawned++;
    const model=this.createSoldier(x,y,z);
    this.equipSoldier(model,randomWeapon());
    const skill=combatSkill(this.wave);
    this.bots.push({...model,id:this.wave+':'+this.waveSpawned,health:Math.min(240,112+this.wave*8),nextShot:this.time+random(1,2)*(1-skill*.55),phase:random(0,6),speed:random(3.6,4.8)*(1+skill*.65),strafe:this.waveSpawned%2===0?-1:1,
      role,guardIndex,post:guarding&&this.mission.kind==='rescue'?model.group.position.clone():null,droneOperator:operator&&!guarding,decisionAt:0,goal:null,lastSeen:p.clone(),coverUntil:0,shots:0,reloadUntil:0,
      cover:null,peekUntil:0,hideUntil:0,contactAt:-Infinity,stuckTime:0,
      crouch:0,verticalSpeed:0,grounded:true,jumpAt:0,recoil:0,walkPhase:0,walkBlend:0,guard:guarding?this.mission.group.position.clone():null});
    return true;
  }
  createSoldier(x,y,z,player=false){
    const playerUniform=player&&!(this.duel&&this.rivalCharacter?.bot);
    const group=new THREE.Group(),rig=new THREE.Group(),hitboxes=[];group.add(rig);
    const detailed=DETAILED_SOLDIERS,m=this.materials;
    const part=(parent,mat,x,y,z,w,h,d,geometry=this.box)=>{
      const material=playerUniform&&mat===this.materials.uniform?this.materials.playerUniform:playerUniform&&mat===this.materials.armor?this.materials.playerArmor:mat;
      const actualGeometry=detailed?(geometry===this.box?this.soldierBox:geometry===this.sphere?this.soldierSphere:geometry):geometry;
      const mesh=new THREE.Mesh(actualGeometry,material);mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);hitboxes.push(mesh);return mesh;
    };
    const joint=(parent,x,y,z)=>{const pivot=new THREE.Group();pivot.position.set(x,y,z);parent.add(pivot);return pivot};
    const spine=joint(rig,0,1.05,0),torso=joint(spine,0,-1.05,0);
    part(torso,this.materials.uniform,0,1.28,0,.30,.32,.18,this.sphere);
    // Volumen de la pelvis y del pantalón, conectado con ambos muslos.
    const pelvis=joint(rig,0,0,0);
    part(pelvis,this.materials.uniform,0,.96,-.012,.30,.16,.19,this.sphere);
    part(pelvis,this.materials.uniform,0,.87,.005,.21,.13,.16,this.sphere);
    part(pelvis,this.materials.dark,0,1.04,0,.54,.085,.33);
    part(rig,this.materials.armor,0,1.34,.105,.48,.44,.20);
    part(rig,this.materials.armor,0,1.30,-.11,.45,.44,.15);
    part(rig,playerUniform?this.materials.playerPatch:this.materials.hostile,0,1.47,.215,.24,.075,.035);
    if(!playerUniform){
      this.mesh(rig,this.materials.enemyInsignia,0,1.43,.25,.32,.18,.022);
      this.mesh(rig,this.materials.enemyInsignia,0,1.36,-.215,.34,.19,.022);
    }
    for(const side of [-1,1]){
      part(rig,this.materials.dark,side*.18,1.38,.19,.055,.35,.06);
      part(rig,this.materials.uniform,side*.18,1.11,.22,.14,.19,.11);
      part(rig,this.materials.dark,side*.18,1.19,.28,.14,.04,.02);
    }
    if(detailed){
      // Silueta continua del uniforme, chaleco con bolsillos, cinturón y mochila.
      part(torso,m.uniform,0,1.18,-.025,.245,.29,.16,this.sphere);
      part(torso,m.uniform,0,1.46,-.015,.255,.16,.155,this.sphere);
      part(torso,m.armor,0,1.36,.16,.35,.29,.12);
      part(torso,m.dark,0,1.28,-.205,.36,.40,.19);
      part(torso,m.uniform,0,1.31,-.29,.32,.33,.10);
      for(const side of [-1,1]){
        part(torso,m.dark,side*.19,1.49,0,.075,.19,.29);
        for(let i=0;i<2;i++){
          const x=side*(.065+i*.11);
          part(torso,m.armor,x,1.17,.255,.092,.15,.10);
          part(torso,m.dark,x,1.24,.31,.087,.026,.012);
        }
        part(torso,m.uniform,side*.21,1.06,.04,.15,.16,.22);
      }
      part(torso,m.steel,0,1.005,.19,.095,.055,.032);
      part(torso,m.dark,0,1.54,-.15,.25,.13,.10);
    }
    part(rig,this.materials.uniform,0,1.59,0,.13,.12,.13,this.sphere);
    const neck=joint(rig,0,1.60,0),head=joint(neck,0,.09,0);
    const headStart=hitboxes.length;
    if(detailed){
      const helmetVariant=player?(this.rivalCharacter?.helmet??2):Math.random()<.5?0:1+Math.floor(Math.random()*3);
      const tacticalHelmet=helmetVariant!==0;
      const goggles=helmetVariant===2||helmetVariant===3;
      const masked=!tacticalHelmet&&(!player||this.duel);
      m.eyeWhite??=new THREE.MeshStandardMaterial({color:0xe5ded2,roughness:.55});
      m.iris??=new THREE.MeshStandardMaterial({color:0x554033,roughness:.4});
      m.faceShadow??=new THREE.MeshStandardMaterial({color:0x74523e,roughness:.85});
      part(head,m.skin,0,.065,.015,.142,.18,.135,this.sphere);
      part(head,m.skin,0,-.043,.04,.106,.085,.105,this.sphere);
      if(!masked){
        part(head,m.skin,0,.058,.143,.023,.038,.026,this.sphere);
        part(head,m.skin,0,.025,.155,.032,.013,.017,this.sphere);
      }
      if(tacticalHelmet){
        const shell=helmetVariant===3?m.armor:m.uniform;
        part(head,shell,0,.192,-.012,.184,.137,.184,this.sphere);
        part(head,m.armor,0,.157,-.012,.186,.034,.181,this.sphere);
        for(const side of [-1,1]){
          part(head,shell,side*.152,.115,-.025,.045,.091,.115,this.sphere);
          const strap=part(head,m.dark,side*.135,-.014,.035,.021,.13,.022);strap.rotation.x=-.25;
        }
        part(head,m.dark,0,-.09,.073,.16,.025,.035);
        part(head,m.dark,0,.205,.174,.073,.065,.035);
      }else part(head,playerUniform?m.playerArmor:m.dark,0,.203,-.025,.164,.095,.161,this.sphere);
      if(masked){
        if(!this.scarfGeometry){
          const positions=[],uvs=[],indices=[],columns=20,rows=12;
          for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
            const v=row/rows,u=col/columns,t=u*2-1,edge=Math.abs(t);
            const top=.077-.036*edge,bottom=-.185+.15*edge;
            const x=t*.151,y=THREE.MathUtils.lerp(top,bottom,v);
            const z=.027+.153*Math.sqrt(Math.max(0,1-t*t))-.041*v*v+.004*Math.sin(t*17)*Math.sin(v*Math.PI);
            positions.push(x,y,z);uvs.push(u,1-v);
            if(row<rows&&col<columns){const a=row*(columns+1)+col,b=a+columns+1;indices.push(a,b,a+1,a+1,b,b+1)}
          }
          this.scarfGeometry=new THREE.BufferGeometry();
          this.scarfGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
          this.scarfGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
          this.scarfGeometry.setIndex(indices);this.scarfGeometry.computeVertexNormals();
        }
        const scarf=new THREE.Mesh(this.scarfGeometry,m.enemyRed);head.add(scarf);hitboxes.push(scarf);
      }else part(head,m.faceShadow,0,-.041,.142,.045,.008,.008,this.sphere);
      for(const side of [-1,1]){
        part(head,m.skin,side*.136,.055,.005,.025,.047,.023,this.sphere);
        part(head,m.faceShadow,side*.065,.104,.128,.037,.016,.013,this.sphere);
        const eye=part(head,m.eyeWhite,side*.065,.105,.141,.029,.008,.009,this.sphere);eye.rotation.z=side*.18;
        part(head,m.iris,side*.065,.105,.149,.009,.0075,.004,this.sphere);
        part(head,m.dark,side*.065,.105,.153,.0045,.006,.002,this.sphere);
        const brow=part(head,m.dark,side*.065,.119,.140,.041,.009,.011,this.sphere);brow.rotation.z=side*.30;
        if(!masked)part(head,m.skin,side*.092,.052,.105,.035,.022,.012,this.sphere);
        part(head,m.dark,side*.137,.025,.036,.012,.105,.025);
      }
      if(goggles){
        const height=helmetVariant===2?.106:.218;
        part(head,m.dark,0,height,-.015,.188,.028,.182,this.sphere);
        part(head,m.armor,0,height,.155,.302,.088,.059);
        for(const side of [-1,1]){
          const lens=part(head,m.visor,side*.074,height,.194,.126,.058,.025,this.sphere);lens.rotation.y=side*.12;
        }
        part(head,m.dark,0,height,.195,.026,.06,.022);
      }else part(head,m.armor,0,.163,.105,.29,.025,.07);
    }else{
      part(head,m.skin,0,.075,.015,.148,.20,.145,this.sphere);
      part(head,m.skin,0,.045,.135,.037,.045,.035,this.sphere);
      part(head,playerUniform?m.playerArmor:m.dark,0,.186,-.015,.185,.126,.177,this.sphere);
      part(head,m.visor,0,.095,.133,.275,.065,.055);
      if(!playerUniform){
        part(head,m.enemyRed,0,.005,.13,.25,.13,.075,this.sphere);
        this.mesh(head,m.enemyInsignia,0,.008,.172,.19,.09,.014);
      }
      for(const side of [-1,1])part(head,m.dark,side*.145,.07,0,.055,.12,.11);
    }
    if(player&&this.duel){
      // Keep cosmetic accessories out of raycasts for every duelist.
      hitboxes.length=headStart;
      const target=part(head,m.dark,0,.096,.01,.18,.224,.189,this.sphere);
      target.visible=false;
    }
    head.traverse(piece=>{piece.userData.head=true});
    const legs=[],arms=[];
    for(const side of [-1,1]){
      const hip=joint(rig,side*.16,.94,0);
      const knee=joint(hip,0,-.43,0);
      part(hip,this.materials.uniform,0,-.095,-.012,.148,.165,.15,this.sphere);
      part(hip,this.materials.uniform,0,-.21,0,.127,.245,.135,this.sphere);
      part(knee,this.materials.armor,0,-.035,.055,.115,.085,.075,this.sphere);
      part(knee,this.materials.uniform,0,-.21,0,.09,.23,.095,this.sphere);
      const ankle=joint(knee,0,-.41,0);
      part(ankle,this.materials.dark,0,0,.055,.105,.10,.165,this.sphere);
      const toe=joint(ankle,0,-.06,.07);
      part(toe,this.materials.dark,0,0,0,.20,.09,.31);
      if(detailed){
        part(hip,m.uniform,side*.075,-.18,.015,.085,.16,.105,this.sphere);
        part(hip,m.armor,side*.068,-.15,.035,.095,.17,.12);
        part(hip,m.dark,0,-.33,0,.21,.042,.23);
        part(knee,m.armor,0,-.04,.085,.15,.17,.095);
        part(knee,m.dark,0,-.34,0,.17,.15,.19);
        part(toe,m.dark,0,-.038,.035,.205,.039,.31);
        for(let i=0;i<3;i++)part(ankle,m.steel,0,-.014-i*.028,.128,.105,.012,.018);
      }
      legs.push({hip,knee,ankle,toe});
      const shoulder=joint(rig,side*.30,1.48,0);
      const elbow=joint(shoulder,0,-.32,0);
      part(shoulder,this.materials.armor,0,-.045,0,.13,.125,.13,this.sphere);
      if(playerUniform){const patch=this.mesh(shoulder,this.materials.playerPatch,side*.13,-.06,0,.16,.1,.012);patch.rotation.y=side*Math.PI/2}
      else{
        const scarf=new THREE.Mesh(this.sphere,this.materials.enemyRed);
        scarf.position.set(0,-.13,0);scarf.scale.set(.145,.13,.145);shoulder.add(scarf);
        const patch=this.mesh(shoulder,this.materials.enemyInsignia,side*.155,-.13,0,.19,.13,.022);patch.rotation.y=side*Math.PI/2;
      }
      part(shoulder,this.materials.uniform,0,-.19,0,.10,.18,.10,this.sphere);
      part(elbow,this.materials.uniform,0,-.13,0,.09,.17,.09,this.sphere);
      const wrist=joint(elbow,0,-.30,0);
      part(wrist,this.materials.glove,0,0,0,.07,.085,.065,this.sphere);
      if(detailed){
        part(shoulder,m.uniform,0,-.11,0,.115,.16,.11,this.sphere);
        part(elbow,m.armor,0,-.02,-.045,.14,.10,.095);
        part(elbow,m.dark,0,-.25,0,.13,.065,.12);
        for(let i=0;i<4;i++)part(wrist,m.glove,side*.035,-.035+i*.022,.038,.035,.017,.052,this.sphere);
        part(wrist,m.glove,-side*.045,.015,.015,.033,.044,.045,this.sphere);
      }
      arms.push({shoulder,elbow,wrist});
    }
    const gun=joint(rig,.07,1.33,.23),guns={},gunHitboxes={};
    const weapon=(id,build)=>{
      const root=new THREE.Group();gun.add(root);const pieces=[];
      const block=(mat,x,y,z,w,h,d,geometry=this.box)=>{
        const mesh=new THREE.Mesh(geometry,mat);mesh.position.set(x,y,z);mesh.scale.set(w,h,d);root.add(mesh);pieces.push(mesh);return mesh;
      };
      const barrel=(z,length,r)=>{
        const mesh=block(this.materials.steel,0,.025,z,r,length,r,this.cylinder);mesh.rotation.x=Math.PI/2;
        const muzzle=block(this.materials.dark,0,.025,z+length/2,.018,.012,.018,this.cylinder);muzzle.rotation.x=Math.PI/2;
      };
      build(block,barrel);root.visible=false;guns[id]=root;gunHitboxes[id]=pieces;
    };
    weapon('revolver',(block,barrel)=>{
      block(this.materials.steel,0,0,.09,.12,.13,.25);
      const cylinder=block(this.materials.steel,0,-.005,.065,.075,.15,.075,this.cylinder);cylinder.rotation.x=Math.PI/2;
      barrel(.255,.24,.035);
      const grip=block(this.materials.dark,0,-.10,-.015,.08,.18,.10);grip.rotation.x=.23;
      block(this.materials.dark,0,.084,.30,.022,.024,.035);
    });
    weapon('shotgun',(block,barrel)=>{
      block(this.materials.steel,0,0,.13,.12,.14,.32);
      barrel(.48,.55,.038);
      const tube=block(this.materials.dark,0,-.043,.38,.027,.38,.027,this.cylinder);tube.rotation.x=Math.PI/2;
      block(this.materials.dark,0,-.035,.39,.115,.10,.22);
      for(let i=0;i<5;i++)block(this.materials.steel,0,-.034,.31+i*.035,.12,.09,.012);
      block(this.materials.dark,0,-.12,.015,.08,.23,.095);
      block(this.materials.dark,0,-.015,-.16,.09,.13,.31);
    });
    weapon('smg',(block,barrel)=>{
      block(this.materials.gunMetal,0,0,.20,.15,.18,.43);
      block(this.materials.steel,0,.015,.45,.117,.13,.23);
      barrel(.62,.24,.035);
      block(this.materials.dark,0,-.18,.22,.09,.28,.115);
      block(this.materials.dark,0,-.105,.015,.09,.18,.11);
      block(this.materials.steel,0,.015,-.15,.07,.07,.34);
      block(this.materials.dark,0,.13,.18,.105,.11,.13);
      block(this.materials.steel,0,.177,.18,.065,.05,.10);
    });
    // El torso, la cabeza y el arma comparten la articulación de la espalda.
    for(const child of [...rig.children]){
      if(child!==spine&&child!==pelvis&&!legs.some(leg=>leg.hip===child))torso.add(child);
    }
    batchRigidParts(group);
    group.position.set(x,y,z);this.scene.add(group);
    if(this.blackout)group.userData.lamp=attachLamp(this,torso);
    const model={group,rig,spine,neck,bodyHitboxes:hitboxes,hitboxes:[],legs,arms,head,gun,guns,gunHitboxes,weapon:'',weaponRevision:-1,recoil:0,walkPhase:0,jumpBlend:0,landing:0,wasGrounded:true};
    this.equipSoldier(model,'revolver');this.poseArms(model,0,0);
    return model;
  }
  spawnDog(player){
    let site=null;
    for(let i=0;i<36;i++){
      const angle=random(0,Math.PI*2),distance=random(10,24),x=player.x+Math.sin(angle)*distance,z=player.z+Math.cos(angle)*distance;
      if(this.chunks.has(Math.round(x/SECTOR)+','+Math.round(z/SECTOR))&&!this.blocked(x,z,.55,0,1.1)&&this.bots.every(b=>Math.hypot(b.group.position.x-x,b.group.position.z-z)>1.8)){site=new THREE.Vector3(x,0,z);break}
    }
    if(!site)return false;
    const group=new THREE.Group(),rig=new THREE.Group(),hitboxes=[];group.add(rig);group.position.copy(site);
    const m=this.materials;
    if(!m.dogFur){
      m.dogFur=new THREE.MeshStandardMaterial({color:0x292b2d,roughness:.95,map:m.uniform.map});
      m.dogDark=new THREE.MeshStandardMaterial({color:0x101113,roughness:.83});
      m.dogNose=new THREE.MeshStandardMaterial({color:0x08090a,roughness:.3});
      m.dogEye=new THREE.MeshStandardMaterial({color:0xb68b3e,emissive:0x59300c,emissiveIntensity:.35,roughness:.22});
      m.dogMouth=new THREE.MeshStandardMaterial({color:0x2d151a,roughness:.65});
      m.dogTooth=new THREE.MeshStandardMaterial({color:0xe7dcc1,roughness:.45});
      m.dogEar=new THREE.MeshStandardMaterial({color:0x393032,roughness:.9});
    }
    const part=(parent,material,x,y,z,sx,sy,sz,geometry=this.soldierSphere)=>{
      const piece=new THREE.Mesh(geometry,material);piece.position.set(x,y,z);piece.scale.set(sx,sy,sz);parent.add(piece);hitboxes.push(piece);return piece;
    };
    const joint=(parent,x,y,z)=>{const pivot=new THREE.Group();pivot.position.set(x,y,z);parent.add(pivot);return pivot};
    part(rig,m.dogFur,0,.72,-.08,.25,.29,.59);
    part(rig,m.dogDark,0,.77,-.37,.26,.27,.32);
    part(rig,m.armor,0,.80,.04,.28,.27,.43);
    for(const side of [-1,1]){part(rig,m.enemyInsignia,side*.282,.79,.03,.025,.21,.33,this.box);part(rig,m.dark,side*.24,.66,.15,.045,.18,.30,this.box)}
    const neck=joint(rig,0,.77,.42);part(neck,m.dogFur,0,.15,.04,.18,.27,.20);
    const head=joint(neck,0,.28,.13);const skull=part(head,m.dogFur,0,.04,.08,.19,.19,.25);skull.userData.head=true;
    part(head,m.dogFur,0,.005,.27,.145,.13,.24);
    part(head,m.dogDark,0,-.065,.32,.137,.075,.20);
    part(head,m.dogNose,0,-.014,.49,.105,.065,.075);
    const jaw=joint(head,0,-.09,.12);part(jaw,m.dogFur,0,-.045,.20,.125,.065,.22);part(jaw,m.dogMouth,0,.002,.21,.104,.025,.18);
    const ears=[];
    for(const side of [-1,1]){
      const ear=joint(head,side*.125,.16,-.015);ear.rotation.z=-side*.24;
      const outer=part(ear,m.dogFur,0,.115,0,.075,.19,.045,this.soldierSphere);outer.rotation.x=-.16;
      part(ear,m.dogEar,0,.115,.035,.043,.13,.015);ears.push(ear);
      part(head,m.dogFur,side*.13,-.025,.13,.085,.13,.16);
      const brow=part(head,m.dogDark,side*.105,.115,.235,.092,.035,.060);brow.rotation.z=side*.32;
      part(head,m.dogEye,side*.116,.072,.252,.046,.027,.021);
      part(head,m.dogNose,side*.118,.071,.270,.018,.023,.009);
      part(head,m.dogNose,side*.05,-.025,.55,.026,.015,.009);
      for(let i=0;i<5;i++){
        const z=.20+i*.053;
        part(head,m.dogTooth,side*(.099-i*.004),-.097,z,.018,.026,.019);
        part(jaw,m.dogTooth,side*(.095-i*.004),.015,z-.10,.017,.025,.018);
      }
      const upperFang=part(head,m.dogTooth,side*.09,-.12,.39,.027,.09,.028,this.cylinder);upperFang.rotation.z=Math.PI;
      part(jaw,m.dogTooth,side*.083,.035,.30,.026,.064,.025,this.cylinder);
    }
    head.traverse(piece=>{if(piece.isMesh)piece.userData.head=true});
    const legs=[];
    for(const side of [-1,1])for(const front of [1,-1]){
      const hip=joint(rig,side*.19,.66,front*.34),knee=joint(hip,0,-.30,0),ankle=joint(knee,0,-.25,0);
      part(hip,m.dogFur,0,-.13,0,.095,.19,.10);part(knee,m.dogDark,0,-.11,0,.065,.15,.065);part(ankle,m.dogDark,0,-.08,.045,.085,.07,.12);legs.push({hip,knee,ankle,side,front});
    }
    const tail=joint(rig,0,.74,-.57),tailTip=joint(tail,0,-.10,-.25);part(tail,m.dogFur,0,-.05,-.13,.075,.075,.23);part(tailTip,m.dogDark,0,-.04,-.15,.055,.055,.18);
    batchRigidParts(group);
    this.scene.add(group);
    this.bots.push({group,rig,hitboxes,neck,head,jaw,ears,legs,tail,tailTip,dog:true,health:85,id:this.wave+':dog:'+this.dogsSpawned,phase:random(0,6.28),speed:6.6+combatSkill(this.wave)*1.7,goal:null,path:[],decisionAt:0,nextShot:0,retreatUntil:0,walkPhase:0,walkBlend:0,crouch:0,verticalSpeed:0,grounded:true,jumpAt:0,strafe:Math.random()<.5?-1:1,stuckTime:0,coverUntil:0});
    return true;
  }
  updateDog(dog,dt,target){
    const pos=dog.group.position,feet=target.clone();feet.y=Math.max(this.groundAt(feet.x,feet.z),feet.y-EYE_HEIGHT);
    const distance=Math.hypot(feet.x-pos.x,feet.z-pos.z),retreating=this.time<dog.retreatUntil;
    const pan=(Math.cos(this.yaw)*(pos.x-target.x)-Math.sin(this.yaw)*(pos.z-target.z))/Math.max(1,distance);
    if(distance<30&&this.time>=(dog.nextBark||0)&&this.time>=(this.nextPackBark||0)){
      dog.nextBark=this.time+random(2.7,5);this.nextPackBark=this.time+.85;
      dogFeedback(distance,pan,false);
    }
    if(this.time>=dog.decisionAt){
      const delta=feet.clone().sub(pos);delta.y=0;delta.normalize();
      dog.goal=retreating?pos.clone().addScaledVector(delta,-3.4):feet;
      dog.path=this.pathTo(pos,dog.goal);dog.decisionAt=this.time+.65;
    }
    if(!retreating&&!dog.pounceUntil&&dog.grounded&&distance<3&&Math.abs(target.y-pos.y)<2.3&&this.time>=dog.nextShot&&!this.lineBlocked(pos.clone().add(new THREE.Vector3(0,.85,0)),target)){
      dog.pounceUntil=this.time+.48;dog.pounceAt=this.time;dog.verticalSpeed=5.8;dog.grounded=false;dog.goal=feet;dog.path=[];
      dogFeedback(distance,pan,true);dog.nextBark=this.time+2.4;
      dog.decisionAt=dog.pounceUntil;dog.nextShot=this.time+2;
    }
    if(dog.pounceUntil&&(distance<1.35||this.time>=dog.pounceUntil)){
      if(distance<1.65&&Math.abs(target.y-pos.y)<2.1&&!this.lineBlocked(pos.clone().add(new THREE.Vector3(0,.75,0)),target)){
        dog.biteAt=this.time;this.callbacks.damage(10+Math.round(combatSkill(this.wave)*6),false);
      }
      dog.pounceUntil=0;dog.retreatUntil=this.time+1.25;dog.decisionAt=0;
    }
    const old=pos.clone();dog.verticalSpeed-=16*dt;
    const floor=this.surfaceAt(pos.x,pos.z,pos.y+.05,.30),next=pos.y+dog.verticalSpeed*dt;
    if(next<=floor){pos.y=floor;dog.verticalSpeed=0;dog.grounded=true}else{pos.y=next;dog.grounded=false}
    this.moveBot(dog,dt);
    const traveled=Math.hypot(pos.x-old.x,pos.z-old.z),speed=traveled/Math.max(.001,dt);
    dog.walkPhase+=traveled*2.9;
    dog.walkBlend+=(Math.min(1,speed/4)-dog.walkBlend)*(1-Math.exp(-dt*15));
    if(traveled>.001){const yaw=Math.atan2(pos.x-old.x,pos.z-old.z);dog.group.rotation.y+=Math.atan2(Math.sin(yaw-dog.group.rotation.y),Math.cos(yaw-dog.group.rotation.y))*(1-Math.exp(-dt*13))}
    const gallop=clamp((speed-2.2)/3.3,0,1),stride=dog.walkBlend;
    for(const leg of dog.legs){
      const offset=(leg.front>0?0:Math.PI)+(leg.side>0?.55:0),phase=dog.walkPhase+offset;
      const reach=Math.sin(phase),lift=Math.max(0,-Math.cos(phase));
      leg.hip.rotation.x=reach*stride*(.50+gallop*.48);
      leg.knee.rotation.x=lift*stride*(.55+gallop*.48);
      leg.ankle.rotation.x=-leg.knee.rotation.x*.7+reach*.20*stride;
      leg.hip.rotation.z=leg.side*(.04+lift*.06)*stride;
    }
    const bite=Math.max(0,1-(this.time-(dog.biteAt??-Infinity))/.35),pounce=dog.pounceUntil?1:0;
    const bound=Math.sin(dog.walkPhase*2)*stride*gallop;
    dog.rig.rotation.x=-.34*pounce+bound*.14;
    dog.rig.scale.z=1+bound*.09;
    if(pounce)for(const leg of dog.legs){leg.hip.rotation.x=leg.front>0?-.65:.55;leg.knee.rotation.x=leg.front>0?.15:.7}
    const snarl=distance<5&&!retreating?.24:.06;
    dog.jaw.rotation.x=Math.max(snarl+Math.sin(this.time*11+dog.phase)*.045,pounce*.65,bite*.85);dog.neck.rotation.x=-Math.max(pounce*.2,bite*.30);dog.head.rotation.y=Math.sin(this.time*3+dog.phase)*.08;dog.tail.rotation.y=Math.sin(this.time*7+dog.phase)*.30;dog.tailTip.rotation.y=Math.sin(this.time*7+dog.phase-1)*.35;
    for(const ear of dog.ears)ear.rotation.x=.10+stride*.15+pounce*.26;
    dog.rig.position.y=Math.max(0,Math.sin(dog.walkPhase*2))*stride*(.045+gallop*.10);
  }
  equipSoldier(model,weapon,revision){
    if(!VIRTUAL_WEAPONS.has(weapon)||!model.guns?.[weapon])return;
    if(Number.isInteger(revision)){
      if(revision<model.weaponRevision)return;
      model.weaponRevision=revision;
    }
    if(model.weapon===weapon)return;
    for(const [id,gun] of Object.entries(model.guns))gun.visible=id===weapon;
    model.weapon=weapon;model.hitboxes=[...model.bodyHitboxes,...model.gunHitboxes[weapon]];
  }
  setPeerWeapon(weapon,revision){
    if(this.peerAvatar&&Number.isInteger(revision))this.equipSoldier(this.peerAvatar,weapon,revision);
  }
  poseArms(model,pitch,reloading){
    const gun=model.gun;
    const gait=model.walkBlend||0,breath=Math.sin(this.time*2.7+(model.phase||0));
    gun.rotation.set(-pitch*.72+reloading*.38-model.recoil*.13+breath*.008,Math.sin(model.walkPhase)*gait*.025,-reloading*.45);
    gun.position.set(.07+Math.sin(model.walkPhase)*gait*.012,1.33-reloading*.15+breath*.006,.23-model.recoil*.085);
    if(model.bashBlend){
      const swing=model.bashBlend;
      gun.rotation.y+=swing*1.16;
      gun.rotation.z-=swing*.32;
      gun.position.x-=swing*.17;
      gun.position.z+=swing*.25;
      model.spine.rotation.x+=swing*.19;
    }
    gun.updateMatrix();
    for(let i=0;i<2;i++){
      const arm=model.arms[i],shoulder=arm.shoulder,elbow=arm.elbow;
      const support=i===0;
      const grip=new THREE.Vector3(support?-.055:.005,support?-.035:-.085,support?(model.weapon==='revolver'?.10:.24):.01);
      grip.applyMatrix4(gun.matrix);
      const delta=grip.sub(shoulder.position),length=clamp(delta.length(),.08,.615),direction=delta.normalize();
      const inward=new THREE.Vector3(support?-.22:.22,-1,-.14);
      inward.addScaledVector(direction,-inward.dot(direction)).normalize();
      const upper=.32,lower=.30;
      const along=(length*length+upper*upper-lower*lower)/(2*length);
      const bend=Math.sqrt(Math.max(0,upper*upper-along*along));
      const elbowVector=direction.clone().multiplyScalar(along).addScaledVector(inward,bend);
      const lowerVector=direction.clone().multiplyScalar(length).sub(elbowVector);
      shoulder.quaternion.setFromUnitVectors(ARM_DOWN,elbowVector.normalize());
      lowerVector.applyQuaternion(shoulder.quaternion.clone().invert()).normalize();
      elbow.quaternion.setFromUnitVectors(ARM_DOWN,lowerVector);
      arm.wrist.rotation.set(-.12+reloading*.25,0,support?-.12:.10);
    }
  }
  setPeerPose(pose){
    if(!this.peerAvatar||!pose||!['x','y','z','yaw','pitch'].every(k=>Number.isFinite(pose[k])))return;
    this.setPeerWeapon(pose.weapon,pose.weaponRevision);
    this.peerPose={
      x:pose.x,y:Math.max(0,pose.y),z:pose.z,yaw:pose.yaw,pitch:clamp(pose.pitch,-1.15,1.15),
      moving:clamp(Number(pose.moving)||0,0,1),grounded:pose.grounded!==false,
      verticalSpeed:clamp(Number(pose.verticalSpeed)||0,-20,10),reloading:!!pose.reloading,crouch:clamp(Number(pose.crouch)||0,0,1)
    };
  }
  peerShot(weapon){
    if(!this.peerAvatar||!this.peerPose)return;
    const model=this.peerAvatar,pose=this.peerPose;
    model.recoil=1;
    const from=model.gun.getWorldPosition(new THREE.Vector3());
    const direction=new THREE.Vector3(-Math.sin(pose.yaw)*Math.cos(pose.pitch),Math.sin(pose.pitch),-Math.cos(pose.yaw)*Math.cos(pose.pitch));
    const range=weapon==='shotgun'?SHOTGUN_RANGE:70;
    this.ray.set(from,direction);this.ray.far=range;
    const obstacle=this.ray.intersectObjects(this.shotWalls(),false)[0];
    this.trace(from,obstacle?.point||from.clone().addScaledVector(direction,range));
  }
  updatePeer(dt){
    if(!this.peerAvatar||!this.peerPose)return;
    const model=this.peerAvatar,pose=this.peerPose,p=model.group.position;
    const blend=1-Math.exp(-dt*15);
    const distance=Math.hypot(p.x-pose.x,p.z-pose.z,p.y-pose.y);
    const t=distance>15?1:blend,oldX=p.x,oldZ=p.z;
    p.x+=(pose.x-p.x)*t;p.y+=(pose.y-p.y)*t;p.z+=(pose.z-p.z)*t;
    const target=pose.yaw+Math.PI;
    const turn=Math.atan2(Math.sin(target-model.group.rotation.y),Math.cos(target-model.group.rotation.y));
    model.group.rotation.y+=turn*blend;
    const traveled=Math.hypot(p.x-oldX,p.z-oldZ);
    model.walkPhase+=traveled*4.8;this.updateGaitDirection(model,p.x-oldX,p.z-oldZ,dt);
    model.recoil*=Math.exp(-dt*15);
    this.poseLegs(model,dt,this.peerAlive?pose.moving:0,pose.grounded,pose.verticalSpeed,this.peerAlive?pose.crouch:1);
    model.head.rotation.x=-pose.pitch*.35;
    model.rig.rotation.z=Math.sin(model.walkPhase)*pose.moving*.035;
    model.reloadBlend=(model.reloadBlend||0)+((pose.reloading?1:0)-(model.reloadBlend||0))*(1-Math.exp(-dt*9));
    this.poseArms(model,pose.pitch,model.reloadBlend);
  }
  updateGaitDirection(model,dx,dz,dt){
    const length=Math.hypot(dx,dz),yaw=model.group.rotation.y;
    const side=length>.001?(dx*Math.cos(yaw)-dz*Math.sin(yaw))/length:0;
    const forward=length>.001?(dx*Math.sin(yaw)+dz*Math.cos(yaw))/length:0;
    const blend=1-Math.exp(-dt*10);
    model.gaitSide=(model.gaitSide||0)+(side-(model.gaitSide||0))*blend;
    model.gaitForward=(model.gaitForward||0)+(forward-(model.gaitForward||0))*blend;
  }
  poseLegs(model,dt,moving,grounded,verticalSpeed,crouch=0){
    if(grounded&&!model.wasGrounded)model.landing=1;
    model.wasGrounded=grounded;
    model.landing=(model.landing||0)*Math.exp(-dt*12);
    const tuck=grounded?0:clamp(1-Math.abs(verticalSpeed)/10,.35,1);
    model.jumpBlend=(model.jumpBlend||0)+(tuck-(model.jumpBlend||0))*(1-Math.exp(-dt*16));
    const jump=model.jumpBlend,landing=model.landing;
    const side=model.gaitSide||0,forward=model.gaitForward??1,lateral=Math.abs(side),stance=Math.atan2(side,Math.max(.5,Math.abs(forward)))*.26;
    for(let i=0;i<2;i++){
      const phase=model.walkPhase+i*Math.PI;
      const swing=Math.sin(phase)*moving*(1-jump),lift=Math.max(0,-Math.cos(phase))*moving*(1-jump);
      const {hip,knee,ankle,toe}=model.legs[i];
      const legSide=i===0?-1:1;
      const sideStep=side*swing*.48;
      hip.rotation.set(swing*.78*forward-jump*.92-crouch*.88-landing*.35,stance+Math.sin(phase)*moving*.045,legSide*(.045+lift*.055+lateral*moving*.07)+sideStep);
      knee.rotation.x=.07+lift*(1.08-lateral*.36)+jump*1.62+crouch*1.60+landing*.72;
      ankle.rotation.x=-(hip.rotation.x+knee.rotation.x)*.82+Math.max(0,Math.cos(phase))*moving*.18;
      ankle.rotation.z=-hip.rotation.z*.75;
      toe.rotation.x=-Math.max(0,Math.cos(phase))*moving*.20;
    }
    model.rig.scale.y=1-crouch*.09;
    model.rig.position.y=-Math.cos(model.walkPhase*2)*moving*.024*(1-jump)-crouch*.31-landing*.10+Math.sin(this.time*2)*.009;
    model.spine.rotation.set(moving*.10*Math.max(0,forward)+crouch*.16+landing*.09,Math.sin(model.walkPhase)*moving*.07-stance*.25,Math.cos(model.walkPhase)*moving*.035-side*moving*.07);
    model.neck.rotation.y=-model.spine.rotation.y*.65;
  }
  removeSupply(id){
    if(typeof id!=='string'||!/^-?\d+,-?\d+:(health|ammo|shield|power)(:roof-\d+)?$/.test(id))return;
    this.collected.add(id);
    for(const chunk of this.chunks.values()){
      chunk.supplies=chunk.supplies.filter(s=>{
        if(s.id!==id)return true;
        chunk.group.remove(s.object);return false;
      });
    }
  }
  receiveBotShot(from,to,weapon='revolver',hit=false){
    if(![from,to].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)))return;
    const origin=new THREE.Vector3(...from);
    const destination=new THREE.Vector3(...to);
    this.trace(origin,destination);this.botGunSound(weapon,origin);
    if(!hit||destination.distanceTo(this.camera.position)>1)this.bulletFlyby(origin,destination);
  }
  peerEye(){
    if(!this.peerPose)return this.camera.position;
    return new THREE.Vector3(this.peerPose.x,this.peerPose.y+EYE_HEIGHT-.62*(this.peerPose.crouch||0),this.peerPose.z);
  }
  botSnapshot(){
    return {
      wave:this.wave,waveKills:this.waveKills,waveSize:this.waveSize,waveSpawned:this.waveSpawned,kills:this.kills,
      bots:this.bots.map(b=>({
        id:b.id,x:b.group.position.x,y:b.group.position.y,z:b.group.position.z,yaw:b.group.rotation.y,
        health:b.health,bloater:b.bloater||undefined,leaper:b.leaper||undefined,runner:b.runner,attack:b.attackBlend,bash:b.bashBlend||undefined,weapon:b.weapon,moving:b.walkBlend,crouch:b.crouch,grounded:b.grounded,
        verticalSpeed:b.verticalSpeed,pitch:b.aimPitch||0,aimYaw:b.aimYaw||0,reloading:b.reloadUntil>this.time,recoil:b.recoil
      }))
    };
  }
  publishBots(reliable=false,burstId){
    if(this.coop&&this.authority)this.callbacks.bots?.({...this.botSnapshot(),burstId},reliable);
  }
  applyBotSnapshot(snapshot){
    if(!this.coop||this.authority||!snapshot||!Array.isArray(snapshot.bots)||snapshot.bots.length>12)return;
    if(!['wave','waveKills','waveSize','waveSpawned','kills'].every(k=>Number.isInteger(snapshot[k])&&snapshot[k]>=0))return;
    const current=new Map(this.bots.map(b=>[b.id,b])),next=[];
    for(const data of snapshot.bots){
      if(typeof data.id!=='string'||!/^\d+:\d+$/.test(data.id)||!['x','y','z','yaw','health'].every(k=>Number.isFinite(data[k]))||data.health<=0)continue;
      let bot=current.get(data.id);
      if(!bot){
        bot=this.zombies?this.createZombie(new THREE.Vector3(data.x,data.y,data.z),data.runner===true,data.leaper===true,data.bloater===true):this.createSoldier(data.x,data.y,data.z);bot.id=data.id;
        bot.group.rotation.y=data.yaw;bot.replica=true;
      }
      current.delete(data.id);if(!bot.zombie)this.equipSoldier(bot,data.weapon);
      bot.health=data.health;bot.targetPose=data;next.push(bot);
    }
    for(const bot of current.values()){
      if(bot.bloater&&bot.id===snapshot.burstId){
        this.explodeUnit(bot);
        this.bloodImpact(bot.group.position.clone().add(new THREE.Vector3(0,1.1,0)),100);
      }
      this.scene.remove(bot.group);disposeRigidBatches(bot.group);
    }
    this.bots=next;
    const changed=this.wave!==snapshot.wave;
    const progressChanged=changed||this.waveKills!==snapshot.waveKills||this.waveSpawned!==snapshot.waveSpawned||this.kills!==snapshot.kills;
    Object.assign(this,{wave:snapshot.wave,waveKills:snapshot.waveKills,waveSize:snapshot.waveSize,waveSpawned:snapshot.waveSpawned,kills:snapshot.kills});
    if(progressChanged)this.reportProgress();
    if(changed)this.callbacks.wave?.(this.wave);
  }
  updateReplicas(dt){
    const blend=1-Math.exp(-dt*13);
    for(const b of this.bots){
      const q=b.targetPose,p=b.group.position;if(!q)continue;
      const t=Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)>15?1:blend,oldX=p.x,oldZ=p.z;
      p.x+=(q.x-p.x)*t;p.y+=(q.y-p.y)*t;p.z+=(q.z-p.z)*t;
      const turn=Math.atan2(Math.sin(q.yaw-b.group.rotation.y),Math.cos(q.yaw-b.group.rotation.y));
      b.group.rotation.y+=turn*blend;b.walkPhase+=Math.hypot(p.x-oldX,p.z-oldZ)*4.8;this.updateGaitDirection(b,p.x-oldX,p.z-oldZ,dt);
      b.recoil=Math.max(b.recoil*Math.exp(-dt*15),q.recoil||0);
      this.poseLegs(b,dt,q.moving||0,q.grounded!==false,q.verticalSpeed||0,q.crouch||0);
      if(b.zombie){
        b.grounded=q.grounded!==false;
        b.walkBlend=q.moving||0;
        this.poseZombie(b,clamp(Number(q.attack)||0,0,1));
        continue;
      }
      b.aimYaw=(b.aimYaw||0)+(clamp(Number(q.aimYaw)||0,-1.1,1.1)-(b.aimYaw||0))*blend;
      b.spine.rotation.y+=b.aimYaw;
      b.head.rotation.x=-(q.pitch||0)*.35;
      b.reloadBlend=(b.reloadBlend||0)+((q.reloading?1:0)-(b.reloadBlend||0))*blend;
      b.bashBlend=clamp(Number(q.bash)||0,-.45,1);
      this.poseArms(b,q.pitch||0,b.reloadBlend);
    }
  }
  applyCoopHit(id,damage){
    if(!this.coop||!this.authority||!Number.isFinite(damage)||damage<=0)return false;
    const bot=this.bots.find(b=>b.id===id&&b.health>0);
    if(!bot)return false;
    this.damageBot(bot,damage);return true;
  }
  lineBlocked(from,to){
    const direction=to.clone().sub(from),distance=direction.length();
    this.ray.set(from,direction.normalize());this.ray.far=distance;
    const minX=Math.min(from.x,to.x),maxX=Math.max(from.x,to.x),minZ=Math.min(from.z,to.z),maxZ=Math.max(from.z,to.z);
    const candidates=this.nearbyWalls(minX,minZ,maxX,maxZ);
    return this.ray.intersectObjects(candidates.map(w=>w.mesh),false).length>0;
  }
  cachedLineBlocked(observer,target,from,to){
    if(!mobileRuntime)return this.lineBlocked(from,to);
    if(this.visibilityMission!==this.mission||this.visibilityMissionDone!==this.mission?.done){
      this.visibilityMission=this.mission;this.visibilityMissionDone=this.mission?.done;this.visibilityCache.clear();
    }
    return this.visibilityCache.query(observer,target,from,to,this.time,this.wallRevision,(a,b)=>this.lineBlocked(a,b));
  }
  takeDecisionSlot(){
    if(this.decisionSlots<=0)return false;
    this.decisionSlots--;return true;
  }
  createTracer(){
    const line=new THREE.Group(),core=new THREE.Mesh(new THREE.CylinderGeometry(.018,.028,1,5),new THREE.MeshBasicMaterial({color:0xfff4d0,transparent:true,fog:false,depthWrite:false}));
    const glow=new THREE.Mesh(new THREE.CylinderGeometry(.055,.08,1,5),new THREE.MeshBasicMaterial({color:0xff9b35,transparent:true,opacity:.48,blending:THREE.AdditiveBlending,depthWrite:false}));
    line.add(core,glow);
    return {line,core,glow};
  }
  trace(from,to,local=false){
    const delta=to.clone().sub(from),length=delta.length();if(length<.01)return;
    const direction=delta.normalize(),duration=Math.max(local ? .11 : .065,Math.min(.18,length/240));
    const {line,core,glow}=this.freeTracers.pop()||this.createTracer();
    core.material.opacity=1;glow.material.opacity=.48;
    line.scale.setScalar(1);
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction);line.position.copy(from);this.scene.add(line);
    if(local){
      const initial=Math.min(1,length);
      line.scale.set(.45,initial,.45);
      line.position.addScaledVector(direction,initial/2);
    }
    this.tracers.push({line,from:from.clone(),direction,length,local,end:local?to.clone():null,start:this.time,duration,expires:this.time+duration,core,glow});
  }
  botGunSound(weapon,from){
    const delta=from.clone().sub(this.camera.position),distance=delta.length();
    const pan=(Math.cos(this.yaw)*delta.x-Math.sin(this.yaw)*delta.z)/Math.max(1,distance);
    distantShotFeedback(weapon,distance,pan);
  }
  bulletFlyby(from,to){
    if(!this.localAlive||this.time<(this.nextFlyby||0))return;
    const direction=to.clone().sub(from),length=direction.length();
    if(length<.1)return;
    direction.normalize();
    const p=this.camera.position,along=p.clone().sub(from).dot(direction);
    if(along<0||along>length+3)return;
    const closest=from.clone().addScaledVector(direction,along);
    const delta=closest.clone().sub(p),distance=delta.length();
    if(distance<.25||distance>=2.5||this.lineBlocked(from,closest))return;
    const pan=(Math.cos(this.yaw)*delta.x-Math.sin(this.yaw)*delta.z)/Math.max(.25,distance);
    this.nextFlyby=this.time+.10;bulletFlybyFeedback(distance,pan);
  }
  explosionSound(strength){
    try{
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)return;
      this.explosionAudio??=new Context();
      const audio=this.explosionAudio,now=audio.currentTime,duration=.75+strength*.25;
      audio.resume?.();
      const length=Math.floor(audio.sampleRate*duration),buffer=audio.createBuffer(1,length,audio.sampleRate),data=buffer.getChannelData(0);
      for(let i=0;i<length;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/length,2.2);
      const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
      source.buffer=buffer;filter.type='lowpass';filter.frequency.setValueAtTime(720+strength*180,now);filter.frequency.exponentialRampToValueAtTime(90,now+duration);
      gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.22+strength*.08,now+.012);gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
      source.connect(filter).connect(gain).connect(audio.destination);source.start(now);
    }catch{}
  }
  launchAttackDrone(bot,surveillance=false,slot=0){
    const group=new THREE.Group(),m=this.materials;
    const origin=bot.group.position.clone();group.position.copy(origin).add(new THREE.Vector3(0,2.3,0));
    const hitboxes=[this.mesh(group,m.gunMetal,0,0,0,1.05,.34,1.45),this.mesh(group,m.vehicleGlass,0,.04,.62,.65,.23,.35)];
    const flagKey=surveillance?'surveillanceFlag':'droneFlag'+this.dronesLaunched;
    const flag=m[flagKey]??=new THREE.MeshBasicMaterial({map:m.enemyInsignia.map});
    flag.map=m.enemyInsignia.map;
    this.mesh(group,flag,0,.18,0,.86,.035,1.16);
    this.mesh(group,flag,0,-.18,0,.86,.035,1.16);
    const rotors=[];
    for(const x of [-1,1])for(const z of [-1,1]){
      const arm=this.mesh(group,m.gunMetal,x*.58,0,z*.65,1.35,.12,.15);arm.rotation.y=-x*z*.65;
      hitboxes.push(arm,this.mesh(group,m.dark,x*1.08,.06,z*.98,.34,.24,.34));
      const rotor=new THREE.Group();rotor.position.set(x*1.08,.24,z*.98);group.add(rotor);
      hitboxes.push(this.mesh(rotor,m.steel,0,0,0,1.1,.035,.12),this.mesh(rotor,m.steel,0,0,0,.12,.035,1.1));rotors.push(rotor);
    }
    // Batch before adding the detachable payload.
    batchRigidParts(group);
    if(this.blackout)droneSignals(this,group);
    const payload=this.mesh(group,m.dark,0,-.36,0,.32,.38,.62);
    this.mesh(group,m.hostile,0,.02,-.74,.22,.08,.06);
    this.scene.add(group);
    hitboxes.push(payload);
    this.attackDrones.push({group,hitboxes,rotors,payload,operator:bot,health:65,drone:true,surveillance,launchTime:this.time,dropTime:0,attackReady:0,reloadUntil:0,slot,phase:surveillance?slot*Math.PI/2:random(0,6.28)});
    if(surveillance){
      const angle=this.time*.35+slot*Math.PI/2,radius=bot.compoundSize*.85;
      group.position.set(origin.x+Math.sin(angle)*radius,9,origin.z+Math.cos(angle)*radius);
      return;
    }
    this.dronesLaunched++;this.nextDroneLaunch=this.time+random(12,28);
    this.callbacks.droneAlert?.('DRON ENEMIGO EN EL AIRE');
  }
  dropDroneBomb(drone){
    drone.group.remove(drone.payload);
    drone.hitboxes=drone.hitboxes.filter(mesh=>mesh!==drone.payload);
    const bomb=new THREE.Mesh(this.sphere,this.materials.gunMetal);
    bomb.scale.set(.23,.4,.23);bomb.position.copy(drone.group.position);this.scene.add(bomb);
    let sound=null;try{sound=startBombFallSound()}catch{}
    for(const bot of this.bots){
      if(bot.dog||bot.zombie||bot.health<=0)continue;
      const pos=bot.group.position,dx=pos.x-bomb.position.x,dz=pos.z-bomb.position.z;
      const radius=drone.surveillance?5:13;
      if(Math.hypot(dx,dz)>radius+1||this.lineBlocked(bomb.position,pos.clone().add(new THREE.Vector3(0,1,0))))continue;
      const angle=Math.atan2(dx,dz);
      for(const turn of [0,.65,-.65,1.3,-1.3]){
        const x=pos.x+Math.sin(angle+turn)*5,z=pos.z+Math.cos(angle+turn)*5;
        if(this.blocked(x,z,.45,pos.y)||!this.safeLanding(x,z,pos.y))continue;
        bot.escapeBomb=new THREE.Vector3(x,pos.y,z);
        bot.evadeUntil=this.time+Math.sqrt(Math.max(0,bomb.position.y-pos.y)/6)+.25;
        bot.recoveryUntil=0;bot.cover=null;bot.decisionAt=bot.evadeUntil;
        break;
      }
    }
    this.droneBombs.push({object:bomb,velocity:0,sound,surveillance:drone.surveillance});
    this.callbacks.droneAlert?.('¡BOMBA AÉREA! BUSCA COBERTURA');
  }
  updateAttackDrones(dt){
    if(this.networked)return;
    const p=this.camera.position;
    const fort=this.mission?.kind==='rescue'&&!this.mission.done?this.mission:null;
    let inRange=false;
    if(fort){
      const center=fort.group.position;
      const dx=Math.max(0,Math.abs(p.x-center.x)-fort.compoundSize);
      const dz=Math.max(0,Math.abs(p.z-center.z)-fort.compoundSize);
      inRange=this.localAlive&&Math.hypot(dx,dz)<=30;
      fort.alert=inRange;
      // Skip destroyed drones without replacing them.
      for(let i=0;i<RESCUE_DRONES;i++){
        if(this.attackDrones.some(d=>d.operator===fort&&d.slot===fort.strikeSlot))break;
        fort.strikeSlot=(fort.strikeSlot+1)%RESCUE_DRONES;
      }
    }
    if(!fort&&this.localAlive&&this.dronesLaunched<5&&this.attackDrones.length<3&&this.time>=this.nextDroneLaunch){
      const candidates=this.bots.filter(bot=>bot.droneOperator&&!bot.launchedDrone&&bot.health>0&&bot.group.position.distanceTo(p)<DRONE_OPERATOR_RANGE&&this.onRooftop(bot.group.position,true));
      if(candidates.length&&Math.random()<dt*.35){const bot=candidates[Math.floor(Math.random()*candidates.length)];bot.launchedDrone=true;this.launchAttackDrone(bot)}
    }
    if(!this.attackDrones.length&&!this.droneBombs.length)return;
    if(this.altitudeRevision!==this.wallRevision||this.altitudeMission!==this.mission||this.altitudeMissionDone!==this.mission?.done){
      this.altitudeRevision=this.wallRevision;this.altitudeMission=this.mission;this.altitudeMissionDone=this.mission?.done;
      this.droneAltitude=16;
      for(const wall of this.walls)this.droneAltitude=Math.max(this.droneAltitude,wall.top+6);
    }
    const altitude=this.droneAltitude;
    for(const drone of [...this.attackDrones]){
      const pos=drone.group.position;
      if(drone.surveillance){
        if(this.mission!==drone.operator||this.mission.done){disposeRigidBatches(drone.group);this.scene.remove(drone.group);this.attackDrones.splice(this.attackDrones.indexOf(drone),1);continue}
        const center=fort.group.position,angle=this.time*.35+drone.phase,radius=fort.compoundSize*.85;
        const attacking=inRange&&drone.slot===fort.strikeSlot&&this.time>=fort.nextStrike;
        if(attacking&&!drone.attackReady){
          drone.attackReady=this.time+2;
          for(const guard of this.bots)if(guard.guard){guard.contactAt=this.time;guard.lastSeen=p.clone();guard.decisionAt=0}
          droneWarningFeedback();this.callbacks.droneAlert?.('¡DRON DE ATAQUE! BUSCA COBERTURA');
        }
        if(!attacking)drone.attackReady=0;
        const desired=attacking?new THREE.Vector3(p.x,11,p.z):new THREE.Vector3(center.x+Math.sin(angle)*radius,9,center.z+Math.cos(angle)*radius);
        const delta=desired.sub(pos);
        pos.addScaledVector(delta,Math.min(1,dt*10/Math.max(.001,delta.length())));
        drone.group.rotation.y=angle+Math.PI/2;
        for(const rotor of drone.rotors)rotor.rotation.y+=dt*55;
        if(drone.reloadUntil&&this.time>=drone.reloadUntil){
          drone.reloadUntil=0;drone.group.add(drone.payload);drone.hitboxes.push(drone.payload);
        }
        if(attacking&&!drone.reloadUntil&&this.time>=drone.attackReady&&Math.hypot(pos.x-p.x,pos.z-p.z)<2){
          this.dropDroneBomb(drone);
          drone.reloadUntil=this.time+6;drone.attackReady=0;
          fort.strikeSlot=(fort.strikeSlot+1)%RESCUE_DRONES;fort.nextStrike=this.time+2.5;
        }
        continue;
      }
      const operatorAlive=this.bots.includes(drone.operator)&&drone.operator.health>0;
      if(!operatorAlive){disposeRigidBatches(drone.group);this.scene.remove(drone.group);this.attackDrones.splice(this.attackDrones.indexOf(drone),1);continue}
      const home=drone.operator.group.position.clone().add(new THREE.Vector3(0,2.3,0));
      if(drone.reloadUntil){
        pos.copy(home);
        if(this.time>=drone.reloadUntil){
          drone.reloadUntil=0;drone.dropTime=0;drone.attackReady=0;drone.warned=false;drone.launchTime=this.time;
          drone.group.add(drone.payload);drone.hitboxes.push(drone.payload);
          this.callbacks.droneAlert?.('DRON RECARGADO Y EN VUELO');
        }
        continue;
      }
      for(const rotor of drone.rotors)rotor.rotation.y+=dt*55;
      const age=this.time-drone.launchTime;
      const desired=new THREE.Vector3(p.x+Math.sin(age*.5+drone.phase)*1.8,altitude,p.z+Math.cos(age*.5+drone.phase)*1.8);
      if(drone.dropTime){
        desired.copy(home);
        if(Math.hypot(pos.x-home.x,pos.z-home.z)>2){
          desired.y=altitude;
          if(pos.y<altitude-1){desired.x=pos.x;desired.z=pos.z}
        }
      }else if(age>45){drone.dropTime=this.time;continue}
      else if(pos.y<altitude-1){desired.x=pos.x;desired.z=pos.z}
      const delta=desired.sub(pos),distance=delta.length();
      pos.addScaledVector(delta,Math.min(1,dt*(drone.dropTime?12:9)/Math.max(.001,distance)));
      drone.group.rotation.y=Math.atan2(delta.x,delta.z);
      if(!drone.dropTime&&!drone.warned&&this.localAlive&&Math.hypot(pos.x-p.x,pos.z-p.z)<30&&this.time>=(this.nextDroneWarning||0)){
        drone.warned=true;this.nextDroneWarning=this.time+4;
        droneWarningFeedback();this.callbacks.droneAlert?.('¡ALERTA DE DRON!');
      }
      if(!drone.dropTime&&pos.y>=altitude-2&&Math.hypot(pos.x-p.x,pos.z-p.z)<4&&!drone.attackReady){
        drone.attackReady=this.time+3;
        this.callbacks.droneAlert?.('¡DRON EN POSICIÓN! DERRÍBALO');
      }
      if(!drone.dropTime&&drone.attackReady&&this.time>=drone.attackReady&&pos.y>=altitude-2&&Math.hypot(pos.x-p.x,pos.z-p.z)<2.5){
        drone.dropTime=this.time;
        this.dropDroneBomb(drone);
      }
      if(drone.dropTime&&pos.distanceTo(home)<.5){
        drone.reloadUntil=this.time+8;
        drone.group.remove(drone.payload);drone.hitboxes=drone.hitboxes.filter(mesh=>mesh!==drone.payload);
      }
    }
    for(const bomb of [...this.droneBombs]){
      const pos=bomb.object.position,oldY=pos.y;bomb.velocity+=12*dt;pos.y-=bomb.velocity*dt;
      bomb.sound?.update(pos.distanceTo(p));
      const floor=this.surfaceAt(pos.x,pos.z,oldY,.15);
      if(pos.y<=floor){
        pos.y=floor;bomb.sound?.stop();this.droneBombs.splice(this.droneBombs.indexOf(bomb),1);
        this.explodeUnit({group:bomb.object,surveillance:bomb.surveillance},false,true);
      }
    }
  }
  prepareBloaterEffects(){
    const m=this.materials;
    if(m.bloatGas)return;
    const wet=color=>new THREE.MeshStandardMaterial({color,roughness:.23,transparent:true,depthWrite:false});
    m.bloatBlood=wet(0xa10719);
    m.bloatGuts=wet(0x9c293b);
    m.bloatBile=wet(0x91db12);
    m.bloatBile.emissive.setHex(0x294500);
    const curve=new THREE.CatmullRomCurve3([[-1,0,0],[-.5,.36,.16],[0,0,.06],[.38,-.42,0],[.88,.04,-.2]].map(p=>new THREE.Vector3(...p)));
    this.gutGeometry=new THREE.TubeGeometry(curve,12,.21,6,false);
    // Niebla de bordes suaves, compartida por todas las nubes.
    const pixels=new Uint8Array(64*64*4);
    for(let i=0;i<4096;i++){
      const x=i%64-31.5,y=(i>>6)-31.5;
      const r=Math.hypot(x,y)/32;
      const alpha=Math.max(0,1-r*r)**2*(.78+.13*Math.sin(x*.42+y*.17)+.09*Math.cos(y*.5));
      pixels.set([255,255,255,Math.round(255*alpha)],i*4);
    }
    const map=new THREE.DataTexture(pixels,64,64);
    map.magFilter=THREE.LinearFilter;map.needsUpdate=true;this.textures.push(map);
    m.bloatGas=new THREE.SpriteMaterial({map,color:0x91ba36,opacity:.59,transparent:true,depthWrite:false});
  }
  explodeUnit(unit,truck=false,bomb=false){
    const strength=bomb?2.25:truck?1.9:1.3,origin=unit.group.position.clone();origin.y+=truck?1.2:.8;
    this.scene.remove(unit.group);
    const objects=[];
    if(graphics.fps===60&&!this.renderScale.underLoad){
      const light=new THREE.PointLight(unit.bloater?0xbaff42:0xff7a25,truck?55:34,truck?18:12,2);light.position.copy(origin);this.scene.add(light);
      objects.push({object:light,kind:'light'});
    }
    const addParticle=(kind,count,material,speed,scale)=>{
      const factor=this.renderScale.underLoad ? .45 : 1;
      const remaining=Math.floor(graphics.limit*(this.renderScale.underLoad ? .5 : 1))-this.activeParticles;
      count=Math.min(Math.ceil(count*graphics.particles*factor),remaining);
      for(let i=0;i<count;i++){
        const pool=this.freeParticles.get(material);
        const item=pool?.pop()||{
          object:kind==='gas'?new THREE.Sprite(material.clone()):
            new THREE.Mesh(kind==='guts'?this.gutGeometry:kind==='debris'?this.box:this.sphere,material.clone()),
          kind,material,velocity:new THREE.Vector3(),spin:new THREE.Vector3()
        };
        const {object}=item;
        this.activeParticles++;
        object.rotation.set(0,0,0);
        object.material.opacity=material.opacity;
        object.position.set(random(-.5,.5),random(-.2,.5),random(-.5,.5)).multiplyScalar(strength).add(origin);
        object.scale.setScalar(scale*random(.65,1.35));this.scene.add(object);
        item.velocity.set(random(-1,1),random(.25,1.25),random(-1,1)).normalize().multiplyScalar(speed*random(.65,1.25)*strength);
        item.spin.set(random(-5,5),random(-5,5),random(-5,5));
        objects.push(item);
      }
    };
    if(unit.bloater){
      this.prepareBloaterEffects();
      const m=this.materials;
      addParticle('gas',10,m.bloatGas,.78,1.65);
      addParticle('guts',7,m.bloatGuts,3.1,.22);
      addParticle('bile',21,m.bloatBile,4.1,.065);
      addParticle('spray',24,m.bloatBlood,4.6,.057);
      for(const item of objects){
        if(item.kind==='light')continue;
        item.landed=false;
        item.floor=unit.group.position.y;
        if(item.kind==='gas'){
          item.velocity.y=random(.12,.43);
          item.object.material.rotation=random(0,6.28);
          item.object.material.color.setHex(Math.random()<.5?0x96c83c:0x648d24);
        }else if(item.kind!=='guts'){
          item.object.scale.y*=2.2;
          item.object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),item.velocity.clone().normalize());
        }
      }
    }else{
      addParticle('fire',bomb?26:truck?13:8,this.materials.fireCore,5.2,bomb?.55:.32);
      if(bomb)addParticle('fire',20,this.materials.fireGlow,3.2,.75);
      addParticle('smoke',bomb?22:truck?15:9,this.materials.warSmoke,2.2,.48);
      addParticle('debris',bomb?7:truck?18:10,this.materials.gunMetal,7,.18);
    }
    this.explosions.push({age:0,duration:unit.bloater?4.2:bomb?3.2:truck?2.25:1.8,objects});
    this.cameraShake=Math.max(this.cameraShake,truck?.18:.11);
    navigator.vibrate?.(truck?[90,35,140]:[65,30,95]);
    try{explosionFeedback(strength,origin.distanceTo(this.camera.position))}catch{this.explosionSound(strength)}
    if(!this.networked&&!unit.bloater)this.pendingBlasts.push({origin,radius:bomb&&unit.surveillance?5:bomb?13:truck?11:unit.drone?7:9,damage:bomb&&unit.surveillance?85:bomb?210:truck?185:unit.drone?110:165});
  }
  applyBlasts(){
    if(!this.pendingBlasts.length)return;
    this.resolvingBlasts=true;
    while(this.pendingBlasts.length){
      const {origin,radius,damage}=this.pendingBlasts.shift();
      const impactAt=point=>{
        const distance=point.distanceTo(origin);if(distance>=radius)return 0;
        const cover=this.lineBlocked(origin,point)?.24:1;
        return Math.round(damage*Math.pow(1-distance/radius,.85)*cover);
      };
      for(const enemy of [...this.bots,...this.trucks,...this.turrets,...this.attackDrones]){
        if(enemy.health<=0)continue;
        const point=enemy.group.position.clone().add(new THREE.Vector3(0,enemy.dog?.6:enemy.drone?0:1,0)),amount=impactAt(point);
        if(amount>0)this.damageBot(enemy,amount);
      }
      for(const ally of [...this.allies]){
        const amount=impactAt(ally.group.position.clone().add(new THREE.Vector3(0,1,0)));
        if(amount>0)this.damageAlly(ally,amount);
      }
      const playerDamage=impactAt(this.camera.position);
      if(playerDamage>0&&this.localAlive&&this.running)this.callbacks.damage(playerDamage,false);
    }
    this.resolvingBlasts=false;
    if(this.running)this.advanceWave();
  }
  throwGrenade(){
    if(this.networked||!this.running||this.paused||!this.localAlive||this.time<(this.nextGrenade||0))return false;
    this.nextGrenade=this.time+.55;
    const direction=new THREE.Vector3();this.camera.getWorldDirection(direction);
    const object=new THREE.Mesh(this.sphere,this.materials.vehicleGreen);object.scale.set(.14,.18,.14);
    object.position.copy(this.camera.position).addScaledVector(direction,.45);this.scene.add(object);
    const velocity=direction.multiplyScalar(12);velocity.y+=3.4;
    this.grenades.push({object,velocity,expires:this.time+2.2});return true;
  }
  updateGrenades(dt){
    for(const grenade of [...this.grenades]){
      const pos=grenade.object.position;grenade.velocity.y-=12*dt;
      const next=pos.clone().addScaledVector(grenade.velocity,dt);
      if(this.lineBlocked(pos,next)){grenade.velocity.multiplyScalar(-.35);grenade.velocity.y=Math.abs(grenade.velocity.y)*.45}
      else{
        const floor=this.surfaceAt(next.x,next.z,pos.y+.15,.12)+.13;
        if(next.y<=floor){next.y=floor;grenade.velocity.y=Math.abs(grenade.velocity.y)*.3;grenade.velocity.x*=.6;grenade.velocity.z*=.6}
        pos.copy(next);
      }
      grenade.object.rotation.x+=dt*6;
      if(this.time<grenade.expires)continue;
      this.grenades.splice(this.grenades.indexOf(grenade),1);
      this.explodeUnit({group:grenade.object});
    }
  }
  updateExplosions(dt){
    this.explosions=this.explosions.filter(effect=>{
      effect.age+=dt;const progress=effect.age/effect.duration;
      for(const item of effect.objects){
        if(item.kind==='light'){item.object.intensity*=Math.exp(-dt*8);continue}
        if(item.kind==='gas'){
          const puff=item.object;
          puff.position.addScaledVector(item.velocity,dt);
          item.velocity.multiplyScalar(Math.exp(-dt*.65));
          puff.scale.multiplyScalar(1+dt*1.8*Math.exp(-effect.age*1.3));
          puff.material.rotation+=item.spin.z*dt*.065;
          puff.material.opacity=item.material.opacity*(1-progress)**1.4;
          continue;
        }
        if(item.kind==='guts'||item.kind==='bile'||item.kind==='spray'){
          const mesh=item.object;
          mesh.material.opacity=clamp((1-progress)*4,0,1);
          if(item.landed)continue;
          item.velocity.y-=13*dt;
          mesh.position.addScaledVector(item.velocity,dt);
          if(item.kind==='guts'){
            mesh.rotation.x+=item.spin.x*dt;mesh.rotation.z+=item.spin.z*dt;
          }
          if(mesh.position.y<=item.floor+.05){
            const floor=this.visibleFloorAt(mesh.position.x,mesh.position.z,item.floor+.25);
            item.floor=floor;
            if(mesh.position.y<=floor+.05){
              item.landed=true;
              const guts=item.kind==='guts';
              mesh.position.y=floor+(guts?.052:random(.014,.023));
              mesh.rotation.set(guts?Math.PI/2:0,random(0,6.28),0);
              if(!guts)mesh.scale.set(mesh.scale.x*3,.012,mesh.scale.z*1.8);
            }
          }
          continue;
        }
        item.velocity.y-=(item.kind==='smoke'?.35:7.5)*dt;
        item.object.position.addScaledVector(item.velocity,dt);
        item.object.rotation.x+=item.spin.x*dt;item.object.rotation.y+=item.spin.y*dt;item.object.rotation.z+=item.spin.z*dt;
        if(item.kind==='fire')item.object.scale.multiplyScalar(Math.exp(-dt*1.8));
        if(item.kind==='smoke'){item.object.scale.multiplyScalar(1+dt*.75);item.object.material.opacity=.4*(1-progress)}
      }
      if(progress<1)return true;
      for(const item of effect.objects){
        this.scene.remove(item.object);
        if(item.material){
          this.activeParticles--;
          if((this.freeParticles.get(item.material)?.length||0)<graphics.limit){
            if(!this.freeParticles.has(item.material))this.freeParticles.set(item.material,[]);
            this.freeParticles.get(item.material).push(item);
            continue;
          }
        }
        item.object.material?.dispose?.();
      }
      return false;
    });
  }
  rayHit(x,y,hitboxes,wallMeshes,maxDistance=170){
    this.ray.setFromCamera(new THREE.Vector2(x,y),this.camera);this.ray.far=maxDistance;
    const hit=this.ray.intersectObjects(hitboxes,false)[0];
    if(!hit)return null;
    this.ray.far=hit.distance;
    return this.ray.intersectObjects(wallMeshes,false).length?null:hit;
  }
  projectedBounds(object,rx,ry){
    const box=new THREE.Box3().setFromObject(object),point=new THREE.Vector3();
    if(box.isEmpty())return null;
    const center=box.getCenter(new THREE.Vector3()).applyMatrix4(this.camera.matrixWorldInverse);
    if(center.z>=-.08)return null;
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
      point.set(x,y,z).project(this.camera);
      l=Math.min(l,point.x/rx);r=Math.max(r,point.x/rx);
      b=Math.min(b,point.y/ry);t=Math.max(t,point.y/ry);
    }
    if(Math.hypot(clamp(0,l,r),clamp(0,b,t))>1)return null;
    return {l:Math.max(-1,l),r:Math.min(1,r),b:Math.max(-1,b),t:Math.min(1,t)};
  }
  shotgunHits(radius,hitboxes,wallMeshes,targets=this.bots){
    const rx=radius*2/Math.max(1,this.canvas.clientWidth),ry=radius*2/Math.max(1,this.canvas.clientHeight);
    const result=new Map();
    for(const bot of targets){
      if(bot.group.position.distanceTo(this.camera.position)>SHOTGUN_RANGE+2.5)continue;
      if(!this.projectedBounds(bot.group,rx,ry))continue;
      let closest=Infinity,distance=Infinity;
      // Cada pieza del soldado aporta puntos de impacto dentro del círculo.
      // Las pruebas de rayos conservan la oclusión de muros y otros soldados.
      for(const part of bot.hitboxes){
        const bounds=this.projectedBounds(part,rx,ry);
        if(!bounds)continue;
        const {l,r,b,t}=bounds,candidates=[[clamp(0,l,r),clamp(0,b,t)]];
        for(let i=0;i<=4;i++)for(let j=0;j<=4;j++)candidates.push([l+(r-l)*i/4,b+(t-b)*j/4]);
        candidates.sort((a,c)=>Math.hypot(...a)-Math.hypot(...c));
        for(const [x,y] of candidates){
          const offset=Math.hypot(x,y);
          if(offset>1||offset>=closest)continue;
          const hit=this.rayHit(x*rx,y*ry,hitboxes,wallMeshes);
          if(hit&&hit.distance<SHOTGUN_RANGE&&bot.hitboxes.includes(hit.object)){closest=offset;distance=hit.distance;break}
        }
        if(closest===0)break;
      }
      if(Number.isFinite(closest))result.set(bot,{offset:closest,distance});
    }
    return result;
  }
  playerMuzzle(end){
    const tip=this.callbacks?.muzzleNDC?.();
    const depth=Math.min(.55,this.camera.position.distanceTo(end)*.5);
    const vertical=depth*Math.tan(this.camera.fov*Math.PI/360);
    const x=tip?.x??0,y=tip?.y??-.32;
    return this.camera.localToWorld(new THREE.Vector3(x*vertical*this.camera.aspect,y*vertical,-depth));
  }
  playerShot(hitboxes,walls,range){
    this.ray.setFromCamera(new THREE.Vector2(0,0),this.camera);
    this.ray.far=range;
    const hit=this.ray.intersectObjects(hitboxes,false)[0];
    if(hit)this.ray.far=hit.distance;
    const wall=this.ray.intersectObjects(walls,false)[0];
    const end=wall?.point||hit?.point||this.ray.ray.at(range,new THREE.Vector3());
    this.trace(this.playerMuzzle(end),end,true);
    return wall?null:hit;
  }
  shoot(weapon,radius=0,lethal=false){
    if(!this.running||this.paused||!this.localAlive)return false;
    this.scene.updateMatrixWorld(true);
    this.lastHeadshot=false;
    const targets=this.duel?(this.peerAvatar?[this.peerAvatar]:[]):[...this.bots,...this.trucks,...this.turrets,...this.attackDrones];
    const hitboxes=targets.flatMap(b=>b.hitboxes),walls=this.shotWalls();
    if(radius>0){
      const hits=this.shotgunHits(radius,hitboxes,walls,targets);
      let damaged=false;
      const center=this.playerShot(hitboxes,walls,SHOTGUN_RANGE);
      for(const [bot,{offset,distance}] of hits){
        const falloff=clamp((SHOTGUN_RANGE-distance)/(SHOTGUN_RANGE-5),0,1);
        const headshot=!!center?.object.userData.head&&bot.hitboxes.includes(center.object);
        const damage=lethal&&!this.networked?bot.health:Math.round(weapon.damage*falloff*falloff*(headshot?HEADSHOT:1-.3*offset));
        if(damage>0){this.damageBot(bot,damage,center&&bot.hitboxes.includes(center.object)?center:null);damaged=true;if(headshot)this.lastHeadshot=true}
      }
      return damaged;
    }
    const hit=this.playerShot(hitboxes,walls,170);
    if(!hit)return false;
    const bot=targets.find(b=>b.hitboxes.includes(hit.object));
    this.lastHeadshot=!!hit.object.userData.head;
    this.damageBot(bot,lethal&&!this.networked?bot.health:weapon.damage*(this.lastHeadshot?HEADSHOT:1),hit);
    return true;
  }
  meleeTarget(){
    if(this.networked||!this.running||this.paused||!this.localAlive)return null;
    const p=this.camera.position;
    // The broad phase includes the size of the rig. The actual ray cannot
    // extend beyond 2.5 metres, and walls and allies still block the strike.
    const nearby=this.bots.filter(bot=>bot.health>0&&Math.hypot(bot.group.position.x-p.x,bot.group.position.z-p.z)<=MELEE_RANGE+1.3);
    if(!nearby.length)return null;
    this.scene.updateMatrixWorld(true);
    const hitboxes=nearby.flatMap(bot=>bot.hitboxes);
    const walls=this.nearbyWalls(p.x-MELEE_RANGE,p.z-MELEE_RANGE,p.x+MELEE_RANGE,p.z+MELEE_RANGE).map(w=>w.mesh);
    const blockers=[...walls,...this.allies.flatMap(ally=>ally.hitboxes)];
    for(const [x,y] of meleeRaySamples(this.camera.fov,this.camera.aspect)){
      const hit=this.rayHit(x,y,hitboxes,blockers,MELEE_RANGE);
      if(hit&&hit.distance<=MELEE_RANGE){
        const bot=nearby.find(candidate=>candidate.hitboxes.includes(hit.object));
        if(bot)return bot;
      }
    }
    return null;
  }
  melee(){
    if(this.networked||!this.running||this.paused||!this.localAlive||this.time<(this.nextMelee||0))return null;
    this.pendingMeleeAt=this.time+MELEE_IMPACT_MS/1000;
    this.nextMelee=this.time+MELEE_COOLDOWN_MS/1000;
    return true;
  }
  isMeleeActive(){return this.time<(this.nextMelee||0)}
  cancelMelee(){this.pendingMeleeAt=null;this.nextMelee=this.time}
  resolveMelee(){
    if(this.pendingMeleeAt==null||this.time<this.pendingMeleeAt)return;
    this.pendingMeleeAt=null;
    if(!this.running||this.paused||!this.localAlive)return;
    const bot=this.meleeTarget();
    if(bot){
      const away=bot.group.position.clone().sub(this.camera.position);away.y=0;away.normalize();
      bot.knockback=away.multiplyScalar(17);bot.verticalSpeed=6.5;bot.grounded=false;bot.knockedAt=this.time;bot.knockedUntil=this.time+2.1;
      bot.goal=null;bot.path=[];bot.cover=null;bot.roofGoal=null;bot.recoveryUntil=0;
      bot.decisionAt=bot.knockedUntil;bot.nextShot=Math.max(bot.nextShot,bot.knockedUntil);
      this.damageBot(bot,110);
      this.cameraShake=Math.max(this.cameraShake,.045);
    }
    this.callbacks.meleeImpact?.(!!bot);
  }
  damageBot(bot,damage,impact=null){
    if(bot.drone){
      if(!this.attackDrones.includes(bot))return;
      bot.health-=damage;
      if(bot.health<=0){this.attackDrones.splice(this.attackDrones.indexOf(bot),1);disposeRigidBatches(bot.group);this.explodeUnit(bot);this.callbacks.droneAlert?.('DRON DERRIBADO')}
      return;
    }
    if(bot.truck){
      if(!this.trucks.includes(bot))return;
      bot.health-=damage;
      if(bot.health<=0){
        const casualties=Math.min(bot.passengers,this.waveSize-this.waveSpawned);
        for(const turret of this.turrets.filter(t=>t.truck===bot)){this.scene.remove(turret.group);this.turrets.splice(this.turrets.indexOf(turret),1)}
        this.trucks.splice(this.trucks.indexOf(bot),1);
        this.explodeUnit(bot,true);this.recycleTruck(bot);
        this.waveSpawned+=casualties;
        this.waveKills+=casualties;
        this.kills+=casualties;
        this.reportProgress();
        this.callbacks.truckDestroyed?.(casualties);
        this.advanceWave();
      }
      return;
    }
    if(bot.turret){
      if(!this.turrets.includes(bot))return;
      bot.health-=damage;
      if(bot.health<=0){this.turrets.splice(this.turrets.indexOf(bot),1);this.explodeUnit(bot,false)}
      return;
    }
    if(this.duel){this.revealUntil=this.time+3;this.callbacks.hitPeer?.(damage);return}
    if(!this.bots.includes(bot)||bot.health<=0)return;
    if(this.coop&&!this.authority){this.callbacks.hitBot?.(bot.id,damage);return}
    bot.health-=damage;
    if(!this.networked&&impact){
      this.bloodImpact(impact.point,damage);
      if(!bot.dog&&bot.legs.some(leg=>{let part=impact.object;while(part){if(part===leg.hip)return true;part=part.parent}return false}))bot.injuredLeg=true;
    }
    bot.coverUntil=this.time+random(.8,1.7);
    bot.abandonedCover=(bot.cover?.point||bot.group.position).clone();
    bot.changeCoverUntil=this.time+4;
    bot.cover=null;bot.goal=null;bot.path=[];bot.roofGoal=null;bot.recoveryUntil=0;
    bot.decisionAt=0;
    bot.hideUntil=this.time+random(.5,1.1);
    if(bot.guard)bot.contactAt=this.time;
    this.squadContact={position:this.camera.position.clone(),time:this.time};
    if(bot.health<=0){
      if(!this.networked&&!bot.burst){
        if(!bot.knockback){
          const away=bot.group.position.clone().sub(this.camera.position);away.y=0;away.normalize();
          bot.knockback=away.multiplyScalar(2.4);bot.knockedAt=this.time;bot.knockedUntil=this.time+1.8;
        }
        bot.deathPose={at:this.time,rotation:bot.rig.rotation.clone(),settled:false};
        if(!bot.dog){
          bot.deathPose.gunRotation=bot.gun.rotation.clone();bot.deathPose.gunPosition=bot.gun.position.clone();
          bot.deathPose.gunAngle=random(.4,2.7);
          const pose=bot.deathPose;
          pose.fallAngle=bot.rig.rotation.x;pose.fallVelocity=random(-1.8,-.8);
          pose.roll=random(-.20,.20);
          pose.joints=[];
          const limb=(joint,x,z)=>pose.joints.push({joint,restX:x,restZ:z,vx:random(-1,1),vz:random(-1,1)});
          for(const [i,arm] of bot.arms.entries()){
            const side=i===0?1:-1;
            limb(arm.shoulder,random(-.15,.35),side*random(.16,.85));
            limb(arm.elbow,random(-.15,.4),side*random(.04,.35));
          }
          for(const [i,leg] of bot.legs.entries()){
            limb(leg.hip,random(-.18,.21),(i===0?1:-1)*random(.03,.18));
            limb(leg.knee,random(.03,.40),0);
            limb(leg.ankle,random(-.15,.12),0);
          }
          limb(bot.spine,0,0);
          limb(bot.neck,random(-.12,.12),random(-.10,.10));
        }
        this.fallenBots??=[];this.fallenBots.push({bot,expires:this.time+(bot.zombie?8:60),fadeMaterials:null});
      }else{this.scene.remove(bot.group);disposeRigidBatches(bot.group)}
      bot.group.visible=true;
      this.bots.splice(this.bots.indexOf(bot),1);
      this.kills++;
      this.waveKills++;
      this.reportProgress();
      this.advanceWave();
    }
    this.publishBots(true,bot.burst?bot.id:undefined);
  }
  bloodImpact(point,damage){
    const particles=[];
    for(let i=0;i<Math.min(this.renderScale.underLoad?2:Math.round(14*graphics.particles),5+Math.floor(damage/15));i++){
      const object=new THREE.Mesh(this.sphere,new THREE.MeshBasicMaterial({color:0x8e1821,transparent:true,opacity:.85}));
      object.position.copy(point);object.scale.setScalar(random(.025,.075));this.scene.add(object);
      particles.push({object,kind:'blood',velocity:new THREE.Vector3(random(-2,2),random(.6,2.7),random(-2,2)),spin:new THREE.Vector3()});
    }
    this.explosions.push({age:0,duration:.55,objects:particles});
  }
  advanceWave(){
    if(this.resolvingBlasts||this.pendingBlasts.length)return;
    if(this.wave===1&&this.initialMission==='rescue'&&!this.mission)return;
    if(!this.networked&&!this.zombies&&this.wave%5===0&&this.missionWave!==this.wave)return;
    if(this.waveKills<this.waveSize||(this.mission&&!this.mission.done))return;
    // El objetivo inicial solo afecta a la primera ronda. La campaña continúa.
    this.initialMission=null;
    this.waveSize-=this.mission?.extraGuards||0;
    if(this.mission){this.scene.remove(this.mission.group);this.mission=null}
    this.setMissionInteraction(false);this.callbacks.missionInteraction?.(false);
    this.clearReinforcements();
    if(!this.networked&&!this.zombies&&dogWave(this.wave))this.waveSize-=5;
    this.wave++;this.waveKills=0;this.waveSpawned=0;this.dogsSpawned=0;this.waveSize+=this.zombies?3:Math.random()<.5?1:2;
    if(!this.networked&&!this.zombies&&dogWave(this.wave))this.waveSize+=5;
    this.nextSpawn=this.time+6;this.squadContact=null;
    this.reportProgress();this.callbacks.wave?.(this.wave);
  }
  reserveFortSite(p){
    const cx=Math.round(p.x/SECTOR),cz=Math.round(p.z/SECTOR);
    let best=null,score=Infinity;
    for(let x=cx-4;x<=cx+4;x++)for(let z=cz-4;z<=cz+4;z++){
      if(this.mapLimits&&(Math.abs(x)>this.mapLimits.x||Math.abs(z)>this.mapLimits.z))continue;
      // Keep the shopping centre intact and align the fort with an exterior exit.
      if(this.map==='ipiales'&&(Math.abs(z)!==2||Math.abs(x)!==1))continue;
      if(this.map==='peaje'&&x===0)continue;
      if(district(this,x,z)||destinationSector(this.map,x,z))continue;
      if(this.map==='cocha'&&(z<0||x===0))continue;
      if(this.map==='mocoa'&&z===-1)continue;
      if(x===0&&(z===0||z===-1))continue;
      const key=x+','+z;
      const distance=Math.hypot(x*SECTOR-p.x,z*SECTOR-p.z);
      if(distance<45)continue;
      const cost=distance+(this.chunks.has(key)?200:0)+(z>cz?5:0);
      if(cost<score){score=cost;best={key,x,z}}
    }
    return best;
  }
  prepareMission(){
    this.setMissionInteraction(false);
    this.callbacks.missionInteraction?.(false);
    this.missionWave=this.wave;
    if(this.mission)this.scene.remove(this.mission.group);
    this.mission=null;
    this.callbacks.mission?.('');
    const selected=this.wave%5===0?'ally':this.wave===1?this.initialMission:null;
    if(!selected&&(this.wave===1||Math.random()>.45))return;
    const p=this.camera.position;
    const missionType=['rescue','recover','disable'][Math.floor(Math.random()*3)];
    const kind=selected||(missionType==='disable'?(Math.random()<.5?'cylinder':'vehicle'):missionType);
    const radius=kind==='rescue'?14.8:kind==='vehicle'?3:1.8;
    const fort=kind==='rescue'?this.reserveFortSite(p):null;
    let site=null;
    if(fort){
      site=new THREE.Vector3(fort.x*SECTOR,0,fort.z*SECTOR);
    }else if(kind!=='rescue'){
      for(let i=0;i<100;i++){
        const angle=random(0,Math.PI*2),distance=random(14,29);
        const x=p.x+Math.sin(angle)*distance,z=p.z+Math.cos(angle)*distance;
        if(this.chunks.has(Math.round(x/SECTOR)+','+Math.round(z/SECTOR))&&!this.blocked(x,z,radius,0,2.2)){site=new THREE.Vector3(x,0,z);break}
      }
    }
    if(!site&&selected&&kind!=='rescue'){
      for(let i=0;i<160&&!site;i++){
        const angle=random(0,Math.PI*2),distance=random(5,38),x=p.x+Math.sin(angle)*distance,z=p.z+Math.cos(angle)*distance;
        if(this.chunks.has(Math.round(x/SECTOR)+','+Math.round(z/SECTOR))&&!this.blocked(x,z,radius,0,2.2))site=new THREE.Vector3(x,0,z);
      }
    }
    if(!site){
      if(selected==='ally'||kind==='rescue'){this.missionWave=0;this.nextMissionSearch=this.time+2}
      return;
    }
    const group=new THREE.Group(),m=this.materials;
    group.position.copy(site);
    if(kind==='rescue'){
      addCaptives(this,group);
    }else if(kind==='ally'){
      this.mesh(group,m.skin,0,1.55,0,.3,.35,.3);
      this.mesh(group,m.vehicleBrown,0,1.05,0,.48,.65,.28);
      this.mesh(group,m.dark,0,.42,0,.35,.75,.26);
    }else if(kind==='recover'){
      this.mesh(group,m.crate,0,.35,0,.95,.7,.7);
      this.mesh(group,m.steel,0,.72,0,.3,.08,.18);
    }else if(kind==='cylinder'){
      this.buildMissionCylinder(group);
    }else{
      this.mesh(group,m.vehicleGreen,0,.65,0,1.9,.85,3.8);
      this.mesh(group,m.vehicleGlass,0,1.3,.15,1.6,.55,1.9);
      for(const side of [-1,1]){
        const badge=this.mesh(group,m.enemyInsignia,side*.99,.8,0,2.1,.7,.035);
        badge.rotation.y=side*Math.PI/2;
        for(const z of [-1.2,1.2]){
          const wheel=new THREE.Mesh(this.cylinder,m.dark);wheel.position.set(side*.94,.4,z);wheel.rotation.z=Math.PI/2;wheel.scale.set(.7,.3,.7);group.add(wheel);
        }
      }
      this.mesh(group,m.enemyInsignia,0,.8,1.94,1.5,.65,.035);
    }
    group.updateMatrixWorld(true);
    const target=new THREE.Box3().setFromObject(group).expandByScalar(.15);
    const glow=kind==='rescue'?[]:this.addDangerGlow(group);
    const bomb=kind==='cylinder'||kind==='vehicle';
    let beacon;
    if(bomb){
      if(!this.materials.bombLabel){
        const canvas=document.createElement('canvas');canvas.width=512;canvas.height=160;
        const ctx=canvas.getContext('2d');
        ctx.fillStyle='rgba(20,5,8,.88)';ctx.fillRect(8,8,496,130);
        ctx.strokeStyle='#ff496a';ctx.lineWidth=6;ctx.strokeRect(8,8,496,130);
        ctx.fillStyle='#ffffff';ctx.font='900 86px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('BOMBA',256,73);
        ctx.fillStyle='#ff496a';ctx.beginPath();ctx.moveTo(236,138);ctx.lineTo(276,138);ctx.lineTo(256,160);ctx.fill();
        const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.textures.push(texture);
        this.materials.bombLabel=new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false,fog:false});
      }
      beacon=new THREE.Sprite(this.materials.bombLabel);
      beacon.position.set(0,2.5,0);beacon.scale.set(1.9,.59,1);group.add(beacon);
    }else beacon=this.mesh(group,m.ammo,0,2.4,0,.42,.65,.42);
    const compoundSize=radius-.8;
    const perimeter=kind==='rescue'?this.buildHostagePerimeter(group,compoundSize):[];
    this.scene.add(group);this.mission={kind,group,beacon,target,glow,perimeter,compoundSize,done:false,hold:0};
    if(kind==='rescue'){
      this.mission.searchlights=mountSearchlights(this,group,compoundSize);
      this.mission.fortKey=fort.key;
      this.unloadChunk(fort.key);
      this.chunkSignature=null;
      this.nextStreamCheck=0;
      this.streamChunks(Math.round(p.x/SECTOR),Math.round(p.z/SECTOR));
      this.mission.guardsSpawned=0;
      this.mission.extraGuards=Math.max(0,RESCUE_GUARDS-this.waveSize);
      this.waveSize+=this.mission.extraGuards;
      for(let slot=0;slot<RESCUE_DRONES;slot++)this.launchAttackDrone(this.mission,true,slot);
      this.mission.strikeSlot=0;
      this.mission.nextStrike=this.time;
      this.reportProgress();
    }
  }
  buildHostagePerimeter(group,half=5){
    const walls=[],m=this.materials,site=group.position;
    const solid=(mat,x,y,z,w,h,d)=>{
      const mesh=this.mesh(group,mat,x,y,z,w,h,d);
      walls.push({mesh,x:site.x+x,z:site.z+z,w,d,bottom:y-h/2,top:y+h/2});
      return mesh;
    };
    const wallHeight=3.4,tipHeight=4.45;
    const segment=(x,z,w,d,clearance=0)=>{
      const height=wallHeight-clearance;
      solid(m.wall,x,clearance+height/2,z,w,height,d);
      const horizontal=w>d,length=horizontal?w:d;
      solid(m.trim,x,wallHeight+.06,z,w+.06,.12,d+.06);
      for(let offset=-length/2+.35;offset<length/2;offset+=1.6){
        const px=x+(horizontal?offset:0),pz=z+(horizontal?0:offset);
        this.mesh(group,m.dark,px,clearance+height/2,pz,.22,height,.22);
        if(!clearance)this.mesh(group,m.streetLamp,px,wallHeight-.25,pz,.13,.09,.13);
      }
      // A continuous collision strip keeps players from landing between spikes.
      solid(m.steel,x,3.96,z,horizontal?w:.42,.07,horizontal ? .42 : d);
      walls[walls.length-1].bottom=wallHeight;
      walls[walls.length-1].top=tipHeight;
      for(let offset=-length/2+.2;offset<length/2-.1;offset+=.4){
        const px=x+(horizontal?offset:0),pz=z+(horizontal?0:offset);
        for(const side of [-1,1]){
          const spike=this.mesh(group,m.steel,px,3.97,pz,.065,1.04,.065);
          if(horizontal)spike.rotation.x=side*.38;else spike.rotation.z=side*.38;
        }
      }
    };
    segment(0,-half,half*2+.3,.3);
    segment(-half,0,.3,half*2);
    segment(half,0,.3,half*2);
    addCheckpoint(this,group,solid,half);
    const entrance=1.05;
    segment(-(half+entrance)/2,half,half-entrance,.3);
    segment((half+entrance)/2,half,half-entrance,.3);
    segment(0,half,entrance*2,.3,2.56);
    // Galería cubierta, con paso libre hacia el centro del recinto.
    const depth=half>=4?2.1:1.25,center=half-depth/2;
    for(const side of [-1,1]){
      solid(m.trim,side*entrance,1.13,center,.22,2.26,depth);
      this.mesh(group,m.steel,side*entrance,1.2,half+.05,.32,2.4,.34);
    }
    solid(m.wall,0,2.43,center,entrance*2+.3,.25,depth+.2);
    this.mesh(group,m.streetLamp,0,2.28,center,1.25,.06,.16);
    this.mesh(group,m.marking,0,.125,half-.15,2.3,.025,.18);
    // Dos galerías elevadas con escaleras y barandillas, más un acceso en zigzag.
    for(const side of [-1,1]){
      const x=side*(half-1.5),z=-half+2.3;
      solid(m.wall,x,2.95,z,2.6,.3,4.2);
      solid(m.trim,x,5.75,z,2.9,.22,4.5);
      for(const sx of [-1,1])for(const sz of [-1,1])
        this.mesh(group,m.steel,x+sx*1.17,4.36,z+sz*1.96,.13,2.6,.13);
      this.mesh(group,m.streetLamp,x,5.53,z+1.94,.85,.15,.16);
      solid(m.trim,x-side*1.22,3.46,z,.14,.72,3.9);
      solid(m.trim,x,3.48,z-2.03,2.6,.75,.14);
      solid(m.trim,x+side*1.23,3.48,z,.14,.75,4.2);
      for(let i=0;i<10;i++){
        const height=(i+1)*.31;
        solid(m.wall,x,height/2,z+5.7-i*.4,1.35,height,.42);
      }
      for(const offset of [-1,1])this.mesh(group,m.dark,x+offset,1.45,z,.23,2.9,.23);
    }
    solid(m.trim,-half*.25,1.15,half-3.4,half*.95,2.3,.35);
    solid(m.trim,half*.32,1.15,half-5.0,half*.85,2.3,.35);
    batchStaticBoxes(group,this.box,new Set());
    group.updateMatrixWorld(true);
    return walls;
  }
  buildMissionCylinder(group){
    const m=this.materials;
    if(!this.missionCylinderParts){
      // Perfil centrado para que el halo conserve el contorno del cuerpo.
      const profile=[
        [0,-.62],[.188,-.62],[.231,-.61],[.269,-.59],[.297,-.555],
        [.312,-.507],[.315,-.46],[.315,.328],[.321,.335],[.321,.345],
        [.315,.352],[.315,.45],[.311,.485],[.297,.521],[.273,.553],
        [.242,.579],[.201,.6],[.144,.614],[.084,.62],[0,.62]
      ].map(([radius,y])=>new THREE.Vector2(radius,y));
      const body=new THREE.LatheGeometry(profile,48,Math.PI);
      // Distribuir la insignia por altura, sin estirarla en los extremos.
      const {position,uv}=body.attributes;
      for(let i=0;i<uv.count;i++)uv.setY(i,(position.getY(i)+.62)/1.24);
      this.missionCylinderParts={body,round:new THREE.CylinderGeometry(1,1,1,32)};
    }
    const {body,round}=this.missionCylinderParts;
    const shell=new THREE.Mesh(body,m.enemyInsignia);
    shell.position.y=.73;
    group.add(shell);
    const details=new THREE.Group();
    group.add(details);
    const piece=(mat,x,y,z,r,h)=>{
      const part=new THREE.Mesh(round,mat);
      part.position.set(x,y,z);part.scale.set(r,h,r);
      details.add(part);
      return part;
    };
    piece(m.enemyInsignia,0,.064,0,.246,.128);
    piece(m.enemyInsignia,0,1.359,0,.083,.044);
    for(const side of [-1,1])piece(m.enemyInsignia,side*.145,1.46,0,.023,.29);
    piece(m.enemyInsignia,0,1.59,0,.024,.334).rotation.z=Math.PI/2;
    piece(m.ammo,0,1.431,0,.028,.108);
    piece(m.ammo,0,1.493,0,.052,.022);
    piece(m.ammo,0,1.431,.027,.036,.077).rotation.x=Math.PI/2;
    piece(m.dark,0,1.431,.067,.021,.006).rotation.x=Math.PI/2;
  }
  addDangerGlow(group){
    const edge=new THREE.LineBasicMaterial({color:0xff2020,fog:false});
    const halo=[[.07,.55],[.18,.25]].map(([pad,opacity])=>({pad,opacity,material:new THREE.MeshBasicMaterial({color:0xff0000,transparent:true,opacity,side:THREE.BackSide,blending:THREE.AdditiveBlending,depthWrite:false,fog:false})}));
    for(const mesh of group.children.filter(child=>child.isMesh)){
      mesh.geometry.computeBoundingBox();
      const size=mesh.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(mesh.scale);
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry,30),edge));
      for(const {pad,material} of halo){
        const shell=new THREE.Mesh(mesh.geometry,material);
        shell.scale.set(1+2*pad/Math.max(.05,size.x),1+2*pad/Math.max(.05,size.y),1+2*pad/Math.max(.05,size.z));
        mesh.add(shell);
      }
    }
    return halo;
  }
  updateMission(dt){
    if(this.missionWave!==this.wave&&this.time>=(this.nextMissionSearch||0))this.prepareMission();
    const mission=this.mission;
    if(!mission||mission.done)return;
    const pos=mission.group.position,p=this.camera.position;
    const rescue=mission.kind==='rescue';
    // Measure from the nearer hostage, including when approaching from the side.
    const targetX=rescue?pos.x+captiveSeats.reduce((a,b)=>Math.abs(p.x-pos.x-a)<Math.abs(p.x-pos.x-b)?a:b):pos.x;
    const distance=Math.hypot(p.x-targetX,p.z-pos.z,p.y-this.eyeHeight-pos.y);
    const drones=rescue?this.attackDrones.filter(d=>d.operator===mission).length:0;
    const guardsDeployed=rescue?mission.guardsSpawned>=RESCUE_GUARDS:this.waveSpawned>=2;
    const guarded=this.bots.some(b=>b.guard&&b.health>0)&&this.waveSpawned>=2;
    this.camera.updateMatrixWorld(true);
    const marker=pos.clone().add(new THREE.Vector3(0,2.8,0)).project(this.camera);
    const range=rescue||mission.kind==='ally'?3:mission.kind==='vehicle'?3.2:2.3;
    let ready=this.localAlive&&guardsDeployed&&!guarded&&!drones&&distance<=range;
    if(ready)ready=!this.lineBlocked(p,new THREE.Vector3(targetX,1,pos.z));
    const pulse=.65+.35*Math.sin(this.time*6);
    for(const layer of mission.glow)layer.material.opacity=layer.opacity*pulse;
    if(!ready)this.setMissionInteraction(false);
    mission.ready=ready;
    mission.hold=ready&&this.missionPressed?mission.hold+dt:0;
    const action={ally:'Rescata a tu compañero',rescue:'Rescata a los rehenes',recover:'Recupera el maletín',cylinder:'Desactiva el cilindro',vehicle:'Desactiva el vehículo'}[mission.kind];
    if(mission.beacon.isSprite){
      mission.beacon.position.y=2.5+Math.sin(this.time*3)*.10;
    }else{
      mission.beacon.rotation.y+=dt*2;
      mission.beacon.position.y=2.5+Math.sin(this.time*4)*.22;
      mission.beacon.scale.setScalar(.8+Math.sin(this.time*5)*.19);
    }
    const progress=Math.min(100,mission.hold/5*100);
    const ally=mission.kind==='ally';
    const collect=mission.kind==='recover';
    const verb=ally?'RESCATAR COMPAÑERO':rescue?'RESCATAR REHENES':collect?'RECOGER MALETÍN':mission.kind==='vehicle'?'DESACTIVAR VEHÍCULO':'DESACTIVAR BOMBA';
    const ongoing=rescue||ally?'RESCATANDO':collect?'RECOGIENDO':'DESACTIVANDO';
    const label=this.missionPressed?ongoing+'… '+Math.max(0,Math.ceil(5-mission.hold))+' s':verb;
    this.callbacks.missionInteraction?.(ready,label,progress,(marker.x+1)*innerWidth/2,(1-marker.y)*innerHeight/2);
    let hint;
    if(!guardsDeployed||guarded)hint='Elimina a los guardias';
    else if(drones)hint='Derriba los drones restantes: '+drones;
    else if(!ready)hint=rescue?'Entra y acércate a los rehenes':ally?'Acércate al compañero':'Acércate al objetivo';
    else hint=this.missionPressed?'Permanece cerca':'Pulsa el botón de misión';
    this.callbacks.mission?.(action+' · '+Math.round(distance)+' m · '+hint);
    if(mission.hold<5)return;
    mission.done=true;this.scene.remove(mission.group);
    if(rescue)mission.group.traverse(o=>{if(o.isInstancedMesh)o.dispose()});
    if(mission.kind==='ally')this.rescueAlly(pos);
    this.setMissionInteraction(false);this.callbacks.missionInteraction?.(false);
    this.callbacks.mission?.(this.waveKills>=this.waveSize?'MISIÓN COMPLETADA · PREPARANDO SIGUIENTE RONDA':'MISIÓN COMPLETADA · ELIMINA LOS ENEMIGOS RESTANTES');
    this.advanceWave();
  }
  setMissionInteraction(active){
    if(active&&(!this.mission?.ready||this.mission.done||this.paused))return;
    this.missionPressed=!!active;
    if(!active&&this.mission)this.mission.hold=0;
  }
  rescueAlly(pos){
    const ally=this.createSoldier(pos.x,pos.y,pos.z,true);
    this.equipSoldier(ally,this.weapon);
    Object.assign(ally,{health:this.allyHealth,infiniteHealth:this.infiniteHealth,speed:5.8,goal:null,path:[],decisionAt:0,nextShot:this.time+1,coverUntil:0,reloadUntil:0,crouch:0,grounded:true,verticalSpeed:0,jumpAt:0,walkBlend:0,strafe:1,stuckTime:0,role:this.allies.length%3===0?'marksman':'flanker',friendly:true,peekUntil:0,hideUntil:0});
    this.allies.push(ally);
    this.callbacks.allyStatus?.(this.allies,'COMPAÑERO RESCATADO');
  }
  damageAlly(ally,damage){
    if(ally.infiniteHealth||ally.health<=0)return;
    ally.health=Math.max(0,ally.health-damage);
    if(!ally.health){
      this.scene.remove(ally.group);
      disposeRigidBatches(ally.group);
      this.allies.splice(this.allies.indexOf(ally),1);
    }
    this.callbacks.allyStatus?.(this.allies,ally.health?'':'COMPAÑERO CAÍDO');
  }
  updateAllies(dt){
    const p=this.camera.position;
    for(const [index,ally] of [...this.allies].entries()){
      const pos=ally.group.position,eye=pos.clone().add(new THREE.Vector3(0,1.4,0));
      const range=botRange(ally);
      let target=null,nearest=range,threat=null,threatDistance=range;
      for(const bot of this.bots){
        const point=bot.group.position.clone().add(new THREE.Vector3(0,1.2,0));
        const distance=eye.distanceTo(point);
        if(distance<threatDistance){threatDistance=distance;threat=bot}
        if(distance<nearest&&!this.cachedLineBlocked(ally,bot,eye,point)){nearest=distance;target=bot}
      }
      for(const drone of this.attackDrones){
        const point=drone.group.position,distance=eye.distanceTo(point);
        if(distance<nearest&&!this.cachedLineBlocked(ally,drone,eye,point)){nearest=distance;target=drone}
      }
      if(this.time>=ally.decisionAt&&this.takeDecisionSlot()){
        ally.decisionAt=this.time+1.2;
        const supportDistance=Math.hypot(p.x-pos.x,p.z-pos.z);
        if(threat&&supportDistance<16){
          const enemy=threat.group.position.clone().add(new THREE.Vector3(0,1.4,0));
          this.decideBot(ally,enemy,!!target&&target===threat,threatDistance);
          if(ally.goal&&Math.hypot(ally.goal.x-p.x,ally.goal.z-p.z)>17){ally.goal=null;ally.path=[];ally.cover=null;ally.roofGoal=null}
        }else{
          ally.cover=null;ally.roofGoal=null;
          const angle=this.yaw+index*2.4;
          const goal=new THREE.Vector3(p.x+Math.sin(angle)*3,p.y-this.eyeHeight,p.z+Math.cos(angle)*3);
          ally.goal=pos.distanceTo(goal)>2?goal:null;
          ally.path=ally.goal?this.pathTo(pos,goal):[];
        }
      }
      const aim=target?target.group.position.clone().add(new THREE.Vector3(0,target.drone?0:1.2,0)):p;
      this.animateBot(ally,dt,aim,!!target);
      if(ally.health<=0)continue;
      if(target&&ally.aimAligned&&this.time>=ally.nextShot&&(!ally.cover||this.time<ally.peekUntil)&&!this.lineBlocked(eye,aim)){
        ally.nextShot=this.time+random(.65,1.1);
        this.trace(eye,aim);this.botGunSound(ally.weapon,eye);ally.recoil=1;
        if(Math.random()<clamp(.72-nearest/range*.45,.25,.72))this.damageBot(target,12);
      }
    }
  }
  coverPoint(bot,player){
    const pos=bot.group.position;
    let best=null,bestScore=Infinity;
    for(const w of this.nearbyWalls(pos.x-16,pos.z-16,pos.x+16,pos.z+16)){
      if(w.bottom>.4||w.top<.8||Math.hypot(w.x-pos.x,w.z-pos.z)>16)continue;
      for(const [sx,sz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const x=w.x+sx*(w.w/2+.7),z=w.z+sz*(w.d/2+.7);
        if(this.blocked(x,z,.4))continue;
        const point=new THREE.Vector3(x,.85,z);
        if(bot.changeCoverUntil>this.time&&bot.abandonedCover&&Math.hypot(x-bot.abandonedCover.x,z-bot.abandonedCover.z)<3)continue;
        if(!this.lineBlocked(point,player))continue;
        const occupied=[...this.bots,...this.allies].some(other=>other!==bot&&other.cover&&other.cover.point.distanceToSquared(point)<4);
        if(occupied)continue;
        const low=w.top>=.8&&w.top<=1.55;
        // En una cobertura baja, el soldado puede levantarse y disparar desde el mismo sitio.
        const standing=new THREE.Vector3(x,1.7,z);
        if(low&&!this.lineBlocked(standing,player)){
          const score=Math.hypot(x-pos.x,z-pos.z)+Math.abs(Math.hypot(x-player.x,z-player.z)-9)*.45;
          if(score<bestScore){bestScore=score;best={point,peek:standing,low:true}}
        }
        // Busca un extremo desde el que pueda asomarse y regresar a cubierto.
        for(const side of [-1,1]){
          const px=x+(sz?side*(w.w/2+1.1):0),pz=z+(sx?side*(w.d/2+1.1):0);
          if(this.blocked(px,pz,.4))continue;
          const peek=new THREE.Vector3(px,1.4,pz);
          if(this.lineBlocked(peek,player))continue;
          const score=Math.hypot(x-pos.x,z-pos.z)+Math.abs(Math.hypot(x-player.x,z-player.z)-9)*.45+Math.hypot(px-x,pz-z)*.35;
          if(score<bestScore){bestScore=score;best={point,peek,low}}
        }
      }
    }
    return best;
  }
  rooftopPosition(from,target,bot=null){
    let best=null,bestScore=Infinity;
    for(const chunk of this.chunks.values())for(const roof of chunk.roofs||[]){
      if(roof.y<2||Math.hypot(roof.x-from.x,roof.z-from.z)>32)continue;
      for(const [sx,sz] of [[-1,0],[1,0],[0,-1],[0,1],[0,0]]){
        const x=roof.x+sx*Math.max(0,roof.w/2-.9),z=roof.z+sz*Math.max(0,roof.d/2-.9);
        const distance=Math.hypot(x-target.x,z-target.z);
        if(distance<8||distance>48||this.blocked(x,z,.4,roof.y))continue;
        if(this.surfaceAt(x,z,roof.y+.1,.25)<roof.y-.12)continue;
        if([...this.bots,...this.allies].some(other=>other!==bot&&Math.hypot(other.group.position.x-x,other.group.position.z-z)<2.5))continue;
        if(this.lineBlocked(new THREE.Vector3(x,roof.y+1.4,z),target))continue;
        const score=Math.hypot(x-from.x,z-from.z)+Math.abs(distance-17)*.4;
        if(score<bestScore){bestScore=score;best=new THREE.Vector3(x,roof.y,z)}
      }
    }
    return best;
  }
  onRooftop(pos,moderate=false){
    return [...this.chunks.values()].some(chunk=>chunk.roofs.some(roof=>(!moderate||(roof.y>=2.5&&roof.y<=12))&&Math.abs(pos.y-roof.y)<.5&&Math.abs(pos.x-roof.x)<roof.w/2&&Math.abs(pos.z-roof.z)<roof.d/2));
  }
  operatorRoofRoute(bot,target){
    const pos=bot.group.position;
    const roofs=[...this.chunks.values()].flatMap(chunk=>chunk.roofs).filter(roof=>roof.y>=2.5&&roof.y<=12&&Math.hypot(roof.x-pos.x,roof.z-pos.z)<26&&Math.hypot(roof.x-target.x,roof.z-target.z)<DRONE_OPERATOR_RANGE);
    roofs.sort((a,b)=>Math.hypot(a.x-pos.x,a.z-pos.z)+a.y*.5-Math.hypot(b.x-pos.x,b.z-pos.z)-b.y*.5);
    for(const roof of roofs.slice(0,5)){
      const goal=new THREE.Vector3(roof.x,roof.y,roof.z);
      if(this.blocked(goal.x,goal.z,.4,goal.y))continue;
      const path=this.pathTo(pos,goal),end=path.at(-1);
      if(end&&Math.abs(end.y-goal.y)<.5&&Math.hypot(end.x-goal.x,end.z-goal.z)<2){bot.roofGoal=goal;bot.goal=goal;bot.path=path;bot.cover=null;return true}
    }
    return false;
  }
  decideBot(bot,player,clear,dist){
    const skill=bot.friendly?0:combatSkill(this.wave);
    if(clear){
      bot.lastSeen=player.clone();bot.contactAt=this.time;
      if(!bot.friendly)this.squadContact={position:player.clone(),time:this.time};
    }
    const pos=bot.group.position;
    const shared=!bot.friendly&&this.squadContact&&this.time-this.squadContact.time<9+skill*9?this.squadContact.position:null;
    const target=clear||bot.friendly?player:shared||bot.lastSeen;
    if(!target){
      if(!bot.goal||Math.hypot(pos.x-bot.goal.x,pos.z-bot.goal.z)<2){
        const angle=random(0,Math.PI*2);
        bot.goal=new THREE.Vector3(pos.x+Math.cos(angle)*9,0,pos.z+Math.sin(angle)*9);
        bot.path=this.pathTo(pos,bot.goal);
      }
      return;
    }
    if(bot.post&&this.mission?.kind==='rescue'&&!this.mission.done){
      bot.cover=null;
      const destination=bot.post.clone();
      bot.patrolWalk=false;
      if(bot.guardIndex>=6){
        bot.routeIndex??=bot.guardIndex-6;
        const route=perimeterRoute;
        const waypoint=()=>{
          const [dx,dz]=route[bot.routeIndex];
          destination.set(bot.guard.x+dx,0,bot.guard.z+dz);
        };
        waypoint();
        if(pos.distanceToSquared(destination)<.8){
          bot.routeIndex=(bot.routeIndex+1)%route.length;
          waypoint();
        }
        bot.patrolWalk=!clear;
        if(clear){bot.goal=null;bot.path=[];return}
      }else if(bot.guardIndex>=4){
        if(!clear&&pos.distanceToSquared(bot.patrolPoint||bot.post)<.5)bot.outbound=!bot.outbound;
        if(bot.outbound)destination.z-=5;
        bot.patrolPoint=destination;
        bot.patrolWalk=!clear;
      }
      bot.goal=pos.distanceToSquared(destination)>.36?destination:null;
      bot.path=bot.goal?[bot.goal.clone()]:[];
      return;
    }
    const urgent=bot.coverUntil>this.time||bot.reloadUntil>this.time;
    if(bot.changeCoverUntil>this.time&&!bot.cover&&!bot.droneOperator){
      const cover=this.coverPoint(bot,player);
      if(cover){bot.cover=cover;bot.peekUntil=0;bot.hideUntil=this.time+1;bot.goal=cover.point.clone();bot.goal.y=0;bot.path=this.pathTo(pos,bot.goal);return}
      // Si no hay cobertura nueva, se aparta hacia un lugar seguro.
      const angle=Math.atan2(pos.x-player.x,pos.z-player.z);
      for(const offset of [0,Math.PI/2,-Math.PI/2]){
        const x=pos.x+Math.sin(angle+offset)*5,z=pos.z+Math.cos(angle+offset)*5;
        if(this.blocked(x,z,.45,pos.y)||!this.safeLanding(x,z,pos.y))continue;
        const goal=new THREE.Vector3(x,pos.y,z),path=this.pathTo(pos,goal);
        if(path.length){bot.goal=goal;bot.path=path;return}
      }
    }
    if(bot.droneOperator){
      if(this.onRooftop(pos,true)){bot.goal=null;bot.path=[];bot.cover=null;return}
      if(bot.path?.length&&bot.roofGoal)return;
      if(this.time>=(bot.nextRoofSearch||0)){
        bot.nextRoofSearch=this.time+5;
        if(this.operatorRoofRoute(bot,target))return;
      }
    }
    if(bot.guard&&!this.mission?.done&&!urgent&&!clear){
      bot.goal=bot.guard.clone();
      bot.path=this.pathTo(pos,bot.goal);return;
    }
    // Los tiradores elevados mantienen su posición mientras tengan línea de tiro.
    if(pos.y>2&&bot.role==='marksman'&&clear&&dist<botRange(bot,skill)&&!urgent){
      bot.cover=null;
      bot.goal=null;bot.path=[];return;
    }
    if(bot.role==='marksman'&&!bot.droneOperator&&!urgent&&dist<65&&this.time>=(bot.nextRoofSearch||0)){
      bot.nextRoofSearch=this.time+5;
      const roof=this.rooftopPosition(pos,target,bot);
      if(roof){
        const path=this.pathTo(pos,roof),end=path[path.length-1];
        if(end&&Math.abs(end.y-roof.y)<.5&&Math.hypot(end.x-roof.x,end.z-roof.z)<2){
          bot.roofGoal=roof;bot.cover=null;bot.goal=roof;bot.path=path;return;
        }
      }
      bot.roofGoal=null;
    }
    if(bot.roofGoal&&!urgent&&bot.path?.length)return;
    if(urgent||(bot.role!=='assault'&&dist<Math.min(45,botRange(bot,skill)))||bot.cover){
      const previous=bot.cover;
      const cover=previous&&previous.point.distanceToSquared(pos)<225&&this.lineBlocked(previous.point,player)&&!this.lineBlocked(previous.peek,player)
        ?previous:this.coverPoint(bot,player);
      if(cover){
        if(!bot.cover||bot.cover.point.distanceToSquared(cover.point)>2){
          bot.cover=cover;bot.hideUntil=0;bot.peekUntil=0;
        }
        if(urgent){bot.peekUntil=0;bot.hideUntil=Math.max(bot.hideUntil,bot.coverUntil,bot.reloadUntil)}
        const atCover=Math.hypot(pos.x-cover.point.x,pos.z-cover.point.z)<.9;
        const atPeek=Math.hypot(pos.x-cover.peek.x,pos.z-cover.peek.z)<.9;
        if(!urgent&&bot.peekUntil===0&&atCover){
          bot.hideUntil ||= this.time+random(.8,1.6)*(1-skill*.45);
          if(this.time>=bot.hideUntil){bot.peekUntil=Infinity;bot.hideUntil=0}
        }
        if(bot.peekUntil===Infinity&&atPeek)bot.peekUntil=this.time+random(1.8,3);
        if(bot.peekUntil>0&&this.time>=bot.peekUntil){bot.peekUntil=0;bot.hideUntil=0}
        const peeking=!urgent&&bot.peekUntil>0;
        const goal=(peeking?cover.peek:cover.point).clone();goal.y=0;
        if(!bot.goal||bot.goal.distanceToSquared(goal)>.1){bot.goal=goal;bot.path=this.pathTo(pos,goal)}
        return;
      }
    }
    bot.cover=null;
    const angle=Math.atan2(target.x-pos.x,target.z-pos.z);
    const preferred=bot.role==='marksman'?botRange(bot,skill)*.65:bot.role==='flanker'?botRange(bot,skill)*.48:3.5;
    if(clear&&dist<=preferred+2){bot.goal=null;bot.path=[];return}
    const vertical=Math.max(this.groundAt(target.x,target.z),target.y-EYE_HEIGHT);
    if(vertical>1.5&&(bot.friendly||bot.droneOperator)){
      bot.goal=new THREE.Vector3(target.x,vertical,target.z);
    }else if(clear||shared){
      // Los flanqueadores avanzados buscan otro ángulo mientras se acercan.
      const flank=bot.role==='flanker'&&dist>preferred+5?bot.strafe*skill*.55:0;
      bot.goal=new THREE.Vector3(target.x-Math.sin(angle+flank)*preferred,0,target.z-Math.cos(angle+flank)*preferred);
    }else{
      bot.goal=new THREE.Vector3(target.x,0,target.z);
    }
    bot.path=this.pathTo(pos,bot.goal);
  }
  patrolSees(bot,target){
    const pos=bot.group.position,dx=target.x-pos.x,dz=target.z-pos.z;
    const distance=Math.hypot(dx,dz);
    if(distance>32)return false;
    if(distance<.01)return true;
    const yaw=bot.group.rotation.y;
    return (Math.sin(yaw)*dx+Math.cos(yaw)*dz)/distance>=.5;
  }
  pathTo(start,goal,zombie=false){
    const jumpHeight=1.04+combatSkill(this.wave)*1.35;
    const cells=new Map(),wallCells=new Map();
    const wallsAt=(x,z)=>{
      const key=x+','+z;
      if(!wallCells.has(key))wallCells.set(key,this.nearbyWalls(x-.32,z-.32,x+.32,z+.32).filter(w=>Math.abs(w.x-start.x)<36&&Math.abs(w.z-start.z)<36&&Math.abs(x-w.x)<w.w/2+.32&&Math.abs(z-w.z)<w.d/2+.32));
      return wallCells.get(key);
    };
    const surfaces=(x,z)=>{
      const key=x+','+z;
      if(cells.has(key))return cells.get(key);
      const nearby=wallsAt(x,z);
      const heights=[this.groundAt(x,z),...nearby.map(w=>wallTop(w,x,z))];
      const valid=heights.filter(y=>!nearby.some(w=>y<wallTop(w,x,z)-.04&&y+1.65>wallBottom(w,x,z)+.04));
      cells.set(key,valid);return valid;
    };
    const reachable=(x,z,y)=>surfaces(x,z).filter(top=>top-y<=jumpHeight&&y-top<=1.8);
    const sx=Math.round(start.x),sz=Math.round(start.z);
    const goalY=goal.y||0;
    let gx=Math.round(goal.x),gz=Math.round(goal.z),gy=goalY,bestGoal=Infinity;
    const originalX=gx,originalZ=gz;
    for(let x=originalX-3;x<=originalX+3;x++)for(let z=originalZ-3;z<=originalZ+3;z++){
      for(const y of surfaces(x,z)){
        const cost=Math.hypot(x-goal.x,z-goal.z)+Math.abs(y-goalY)*2;
        if(cost<bestGoal){bestGoal=cost;gx=x;gz=z;gy=y}
      }
    }
    if(bestGoal===Infinity)return [];
    const key=(x,z,y)=>x+','+z+','+Math.round(y*20);
    const heuristic=n=>Math.hypot(n.x-gx,n.z-gz)+Math.abs(n.y-gy)*1.7;
    const first={x:sx,z:sz,y:start.y||0,g:0,prev:null};first.f=heuristic(first);
    const open=new PathQueue(),known=new Map([[key(sx,sz,first.y),first]]);open.push(first);
    let best=first;
    for(let iteration=0;open.length&&iteration<700;iteration++){
      const current=open.pop();
      if(current.closed)continue;
      current.closed=true;
      if(heuristic(current)<heuristic(best))best=current;
      if(current.x===gx&&current.z===gz&&Math.abs(current.y-gy)<.1){best=current;break}
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
        const x=current.x+dx,z=current.z+dz;
        if(Math.abs(z-sz)>32||Math.abs(x-sx)>32)continue;
        if(dx&&dz&&(!reachable(current.x+dx,current.z,current.y).length||!reachable(current.x,current.z+dz,current.y).length))continue;
        for(const y of reachable(x,z,current.y)){
          const climb=Math.abs(y-current.y);
          const sloped=wallsAt(x,z).some(w=>w.ramp&&Math.abs(wallTop(w,x,z)-y)<.05);
          const stair=zombie&&sloped&&wallsAt(x,z).find(w=>w.ramp&&!w.ramp.slide&&Math.abs(wallTop(w,x,z)-y)<.05);
          if(stair&&y-current.y>.4&&current.stair!==stair){
            const {axis}=stair.ramp,cross=axis==="x"?"z":"x";
            const width=axis==="x"?stair.d:stair.w;
            if(Math.abs(current[cross]-stair[cross])>width/2+.32||Math.abs(wallTop(stair,current.x,current.z)-current.y)>.4)continue;
          }
          // Una rampa continua es preferible a saltar desde su borde a un muro.
          const slide=wallsAt(x,z).some(w=>w.ramp?.slide&&Math.abs(x-w.x)<w.w/2&&Math.abs(z-w.z)<w.d/2&&Math.abs(wallTop(w,x,z)-y)<.08);
          if(slide&&y>current.y+.1)continue;
          const g=current.g+Math.hypot(dx,dz)*(slide?.55:1)+climb*.8+(!sloped&&climb>.4?4:0),k=key(x,z,y),old=known.get(k);
          if(old&&old.g<=g)continue;
          const node={x,z,y,g,prev:current,stair};node.f=g+heuristic(node);known.set(k,node);open.push(node);
        }
      }
    }
    const path=[];
    while(best.prev){path.push(best);best=best.prev}
    if(zombie)for(const point of path){
      if(!point.stair)continue;
      const cross=point.stair.ramp.axis==='x'?'z':'x';
      point[cross]=point.stair[cross];
    }
    return path.reverse();
  }
  moveBot(bot,dt){
    if(!bot.goal)return;
    const pos=bot.group.position;
    if(bot.recoveryUntil>this.time&&bot.recoveryGoal){
      bot.goal=bot.recoveryGoal;
    }
    while(bot.path?.length&&Math.hypot(bot.path[0].x-pos.x,bot.path[0].z-pos.z)<.55&&Math.abs(bot.path[0].y-pos.y)<.45)bot.path.shift();
    const waypoint=bot.path?.[0]||bot.goal;
    const dx=waypoint.x-pos.x,dz=waypoint.z-pos.z;
    const distance=Math.hypot(dx,dz);
    if(distance<.35&&Math.abs(waypoint.y-pos.y)<.45)return;
    const skill=combatSkill(this.wave),angle=Math.atan2(dx,dz),slide=this.slideAt(pos.x,pos.z,pos.y),step=Math.min(distance,(slide?9:(bot.patrolWalk&&!(bot.evadeUntil>this.time)?1.85:bot.speed)*(bot.pursuing?1+skill*.32:1))*(bot.coverUntil>this.time?1.2:1)*(bot.injuredLeg?.62:1)*dt);
    // El apoyo y la colisión deben alcanzar el descansillo en el mismo paso.
    const footAt=(x,z)=>bot.grounded?this.walkingHeight(x,z,pos.y,bot.zombie ? .4 : .35,.4):pos.y;
    const others=this.allies.length?this.bots.concat(this.allies):this.bots;
    const free=(x,z)=>(!bot.grounded||this.safeLanding(x,z,pos.y))&&!this.blocked(x,z,.4,footAt(x,z),1.7-bot.crouch*.6)&&others.every(other=>{
      if(other===bot||Math.abs(other.group.position.y-pos.y)>1.5)return true;
      const p=other.group.position;
      const spacing=bot.zombie&&other.zombie&&waypoint.stair ? .54 : .85;
      const dx=p.x-x,dz=p.z-z;
      if(Math.abs(dx)>spacing||Math.abs(dz)>spacing)return true;
      const squared=dx*dx+dz*dz;
      return squared>spacing*spacing||Math.sqrt(squared)>Math.hypot(p.x-pos.x,p.z-pos.z)+.001;
    });
    const aheadX=pos.x+Math.sin(angle)*.8,aheadZ=pos.z+Math.cos(angle)*.8;
    const rampAhead=this.nearbyWalls(waypoint.x-.32,waypoint.z-.32,waypoint.x+.32,waypoint.z+.32).some(w=>w.ramp&&Math.abs(waypoint.x-w.x)<w.w/2+.32&&Math.abs(waypoint.z-w.z)<w.d/2+.32&&Math.abs(wallTop(w,waypoint.x,waypoint.z)-waypoint.y)<.08);
    if(!rampAhead&&bot.grounded&&this.time>=bot.jumpAt&&waypoint.y>pos.y+.4&&distance<1.8){
      bot.verticalSpeed=6.5;bot.grounded=false;bot.jumpAt=this.time+1.1;bot.jumpsUsed=1;
    }
    if(!rampAhead&&bot.grounded&&this.time>=bot.jumpAt&&this.blocked(aheadX,aheadZ,.4,bot.zombie ? footAt(aheadX,aheadZ) : pos.y)){
      const top=this.surfaceAt(aheadX,aheadZ,pos.y+1.15+skill*1.2,.4);
      if(top>pos.y+.08&&!this.blocked(aheadX,aheadZ,.4,top)){
        bot.verticalSpeed=6.3;bot.grounded=false;bot.jumpAt=this.time+3;bot.jumpsUsed=1;
      }
    }
    if(!bot.grounded&&bot.jumpsUsed===1&&skill>.18&&bot.verticalSpeed<2&&waypoint.y>pos.y+.15&&distance<2.5){bot.verticalSpeed=6.3;bot.jumpsUsed=2}
    if(!rampAhead&&waypoint.y>pos.y+.15&&distance<1.8&&!bot.grounded)return;
    let best=null,bestScore=Infinity;
    // Prueba desvíos alrededor de la cobertura antes de mover al bot.
    for(const offset of [0,.45,-.45,.9,-.9,1.5,-1.5,2.3,-2.3]){
      // Offsets are ordered by absolute angle. Further candidates cannot improve this score.
      if(Math.abs(offset)>=bestScore)break;
      const a=angle+offset,ux=Math.sin(a),uz=Math.cos(a);
      if(!free(pos.x+ux*step,pos.z+uz*step))continue;
      const lookX=pos.x+ux*1.25,lookZ=pos.z+uz*1.25;
      const ahead=(!rampAhead&&this.blocked(lookX,lookZ,.4,bot.zombie ? footAt(lookX,lookZ) : pos.y))?2:0;
      const score=Math.abs(offset)+ahead+(offset*bot.strafe<0?.12:0);
      if(score<bestScore){bestScore=score;best={x:ux*step,z:uz*step}}
    }
    if(best){pos.y=footAt(pos.x+best.x,pos.z+best.z);pos.x+=best.x;pos.z+=best.z}
    const remaining=Math.hypot(waypoint.x-pos.x,waypoint.z-pos.z);
    bot.stuckTime=remaining<distance-step*.2?Math.max(0,bot.stuckTime-dt*2):bot.stuckTime+dt;
    // Detecta también las oscilaciones: correr de lado sin avanzar no cuenta como progreso.
    if(!bot.progressOrigin){bot.progressOrigin=pos.clone();bot.progressCheck=this.time+1.4}
    if(this.time>=bot.progressCheck){
      if(pos.distanceTo(bot.progressOrigin)<.65)bot.stuckTime=1.2;
      bot.progressOrigin.copy(pos);bot.progressCheck=this.time+1.4;
    }
    if(bot.stuckTime>1.1&&this.takeDecisionSlot()){
      bot.strafe*=-1;bot.stuckTime=0;bot.cover=null;bot.roofGoal=null;
      let escape=null,score=-Infinity;
      for(let i=0;i<16;i++){
        const a=angle+i*Math.PI/8;
        for(const radius of [2.5,1.5]){
          const x=pos.x+Math.sin(a)*radius,z=pos.z+Math.cos(a)*radius;
          const y=this.walkingHeight(x,z,pos.y,.35,.4);
          if(!free(x,z)||this.lineBlocked(pos.clone().add(new THREE.Vector3(0,.8,0)),new THREE.Vector3(x,y+.8,z)))continue;
          const separation=others.reduce((min,other)=>other===bot?min:Math.min(min,Math.hypot(other.group.position.x-x,other.group.position.z-z)),5);
          const detour=bot.zombie ? Math.hypot(x-bot.goal.x,z-bot.goal.z)+2*Math.abs(y-bot.goal.y) : 0;
          const value=separation+radius*.5-detour;
          if(value>score){score=value;escape=new THREE.Vector3(x,y,z)}
        }
      }
      if(escape){bot.goal=escape;bot.path=[];bot.recoveryGoal=escape;bot.recoveryUntil=this.time+2;bot.decisionAt=bot.recoveryUntil}
      else{bot.path=this.pathTo(pos,bot.goal);bot.decisionAt=this.time+.4}
    }
  }
  tryWeaponBash(bot,dt,target,peer,clear,distance){
    const pos=bot.group.position;
    const engaged=clear&&distance<=5&&Math.abs(target.y-pos.y-1.4)<.95&&
      bot.grounded&&!bot.knockback&&this.time>=bot.reloadUntil;
    if(!engaged||bot.bash?.peer!==peer||this.time-bot.bash.start>=.62){
      bot.bash=null;
      bot.bashBlend=0;
    }
    if(!engaged)return false;
    if(!bot.bash&&distance>1.35){
      // Approach using normal collision and steering, stopping short of the player.
      if(bot.recoveryUntil>this.time)return false;
      const goal=bot.bashGoal??=new THREE.Vector3();
      bot.goal=goal.set(target.x+(pos.x-target.x)*.85/distance,pos.y,
                        target.z+(pos.z-target.z)*.85/distance);
      if(bot.path)bot.path.length=0;
      bot.cover=null;bot.decisionAt=0;
      this.animateBot(bot,dt,target,true);
      return true;
    }
    bot.goal=null;if(bot.path)bot.path.length=0;bot.cover=null;bot.decisionAt=0;
    if(!bot.bash&&this.time>=(bot.nextBash||0)){
      bot.bash={start:this.time,peer,spent:false};
      bot.nextBash=this.time+1.5;
      bot.nextShot=Math.max(bot.nextShot,this.time+.65);
    }
    const swing=bot.bash;
    if(swing){
      const age=this.time-swing.start;
      // Pull back, swing across the body, then ease back into the firing pose.
      const t=clamp((age-.18)/.15,0,1);
      bot.bashBlend=age<.18?-.42*Math.sin(age/.18*Math.PI/2):
        age<.33?-.42+1.42*t*t*(3-2*t):.5+.5*Math.cos((age-.33)/.29*Math.PI);
    }
    this.animateBot(bot,dt,target,true);
    if(swing&&!swing.spent&&this.time>=swing.start+.33){
      swing.spent=true;
      const origin=new THREE.Vector3(pos.x,pos.y+1.4-bot.crouch*.35,pos.z);
      if(bot.health>0&&bot.grounded&&bot.aimAligned&&origin.distanceTo(target)<=1.65&&!this.lineBlocked(origin,target)){
        this.callbacks.damage(6,peer);
      }
    }
    return true;
  }
  animateBot(bot,dt,player,clear){
    if(bot.knockback&&this.time<bot.knockedUntil){this.updateKnockback(bot,dt);return}
    if(bot.knockback){bot.knockback=null;bot.rig.rotation.x=0;bot.rig.rotation.z=0;bot.rig.position.y=0;bot.decisionAt=0}
    const pos=bot.group.position;
    const oldX=pos.x,oldZ=pos.z;
    const atCover=bot.cover&&Math.hypot(pos.x-bot.cover.point.x,pos.z-bot.cover.point.z)<1.1;
    const hiding=atCover&&bot.cover.low&&(this.time>=bot.peekUntil||bot.coverUntil>this.time||bot.reloadUntil>this.time);
    const crouchTarget=hiding?1:0;
    bot.crouch+=(crouchTarget-bot.crouch)*(1-Math.exp(-dt*9));
    bot.verticalSpeed-=16*dt;
    let next=pos.y+bot.verticalSpeed*dt;
    if(bot.verticalSpeed>0){
      for(const wall of this.nearbyWalls(pos.x-.35,pos.z-.35,pos.x+.35,pos.z+.35)){
        if(Math.abs(pos.x-wall.x)<wall.w/2+.35&&Math.abs(pos.z-wall.z)<wall.d/2+.35){
          const bottom=wallBottom(wall,pos.x,pos.z);
          if(pos.y+1.7<=bottom&&next+1.7>=bottom){next=bottom-1.72;bot.verticalSpeed=0}
        }
      }
    }
    const floor=this.surfaceAt(pos.x,pos.z,pos.y+.04,.35);
    if(bot.verticalSpeed<=0&&next<=floor){
      const impact=-bot.verticalSpeed;next=floor;bot.verticalSpeed=0;bot.grounded=true;
      if(impact>13){const damage=impact>=21?1000:Math.round((impact-12)*5);if(bot.friendly)this.damageAlly(bot,damage);else this.damageBot(bot,damage);if(bot.health<=0)return}
    }
    else bot.grounded=false;
    pos.y=next;
    this.moveBot(bot,dt);
    const traveled=Math.hypot(pos.x-oldX,pos.z-oldZ);
    bot.walkPhase+=traveled*4.8;
    bot.walkBlend+=(Math.min(1,traveled/Math.max(dt*3.8,.001))-bot.walkBlend)*(1-Math.exp(-dt*8));
    const gait=bot.walkBlend;
    const targetYaw=Math.atan2(player.x-pos.x,player.z-pos.z);
    const moving=traveled>dt*.25;
    const direction=moving?Math.atan2(pos.x-oldX,pos.z-oldZ):targetYaw;
    const turn=Math.atan2(Math.sin(direction-bot.group.rotation.y),Math.cos(direction-bot.group.rotation.y));
    bot.group.rotation.y+=turn*(1-Math.exp(-dt*12));
    this.updateGaitDirection(bot,pos.x-oldX,pos.z-oldZ,dt);
    bot.recoil*=Math.exp(-dt*15);
    this.poseLegs(bot,dt,gait,bot.grounded,bot.verticalSpeed,bot.crouch);
    // La cadera y las piernas siguen la trayectoria; el torso puede apuntar de lado.
    const relativeAim=Math.atan2(Math.sin(targetYaw-bot.group.rotation.y),Math.cos(targetYaw-bot.group.rotation.y));
    const desiredAim=clear?clamp(relativeAim,-1.1,1.1):0;
    bot.aimYaw=(bot.aimYaw||0)+(desiredAim-(bot.aimYaw||0))*(1-Math.exp(-dt*12));
    bot.spine.rotation.y+=bot.aimYaw;
    bot.aimAligned=Math.abs(relativeAim-bot.aimYaw)<.35;
    bot.rig.rotation.z=Math.sin(bot.walkPhase)*gait*(bot.injuredLeg?.10:.025)-(bot.gaitSide||0)*gait*.065;
    const pitch=Math.atan2(player.y-(pos.y+1.3),Math.max(.1,Math.hypot(player.x-pos.x,player.z-pos.z)));
    bot.aimPitch=pitch;
    bot.head.rotation.x=-pitch*.35;
    bot.reloadBlend=(bot.reloadBlend||0)+((bot.reloadUntil>this.time?1:0)-(bot.reloadBlend||0))*(1-Math.exp(-dt*9));
    this.poseArms(bot,pitch,bot.reloadBlend);
  }
  updateKnockback(bot,dt){
    const pos=bot.group.position,elapsed=this.time-bot.knockedAt;
    const displacement=bot.knockback.clone().multiplyScalar(dt);
    const x=pos.x+displacement.x,z=pos.z+displacement.z;
    if(!this.blocked(x,z,.4,pos.y,.8)){pos.x=x;pos.z=z}
    else bot.knockback.set(0,0,0);
    bot.knockback.multiplyScalar(Math.exp(-dt*2.7));
    bot.verticalSpeed-=16*dt;
    const next=pos.y+bot.verticalSpeed*dt,floor=this.surfaceAt(pos.x,pos.z,pos.y+.05,.3);
    if(next<=floor){pos.y=floor;bot.verticalSpeed=0;bot.grounded=true}else{pos.y=next;bot.grounded=false}
    const fall=clamp(elapsed/.40,0,1),rise=bot.health>0?clamp((elapsed-1.4)/.7,0,1):0;
    if(bot.deathPose){
      const pose=bot.deathPose,t=clamp((this.time-pose.at)/.55,0,1),blend=t*t*(3-2*t);
      const target=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2);
      if(bot.dog)bot.rig.quaternion.slerpQuaternions(new THREE.Quaternion().setFromEuler(pose.rotation),target,blend);
      else{
        // Integración amortiguada de la caída y de cada articulación independiente.
        const step=Math.min(dt,.05);
        pose.fallVelocity-=Math.max(.4,Math.cos(pose.fallAngle))*12*step;
        pose.fallAngle=Math.max(-Math.PI/2,pose.fallAngle+pose.fallVelocity*step);
        bot.rig.rotation.set(pose.fallAngle,0,pose.roll*blend);
        for(const limb of pose.joints){
          const rotation=limb.joint.rotation;
          limb.vx+=(26*(limb.restX-rotation.x)-8*limb.vx)*step;
          limb.vz+=(26*(limb.restZ-rotation.z)-8*limb.vz)*step;
          rotation.x+=limb.vx*step;rotation.z+=limb.vz*step;
          rotation.y*=Math.exp(-8*step);
        }
        bot.gun.position.copy(pose.gunPosition).lerp(new THREE.Vector3(.46,1.0,0),blend);
        const gunTarget=new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI/2,0,pose.gunAngle,'ZXY'));
        bot.gun.quaternion.slerpQuaternions(new THREE.Quaternion().setFromEuler(pose.gunRotation),gunTarget,blend);
      }
      if(t===1&&bot.grounded&&!pose.settled&&(bot.dog||this.time-pose.at>1.05))this.settleFallenBot(bot);
    }else{
      bot.rig.rotation.x=-Math.PI*.47*fall*(1-rise);
      bot.rig.position.y=.1*fall*(1-rise);
    }
    bot.walkBlend=0;
  }
  settleFallenBot(bot){
    const {group,rig}=bot,origin=group.position.clone(),yaw=group.rotation.y;
    const walls=this.collisionWalls.filter(w=>Math.abs(w.x-origin.x)<w.w/2+5&&Math.abs(w.z-origin.z)<w.d/2+5);
    const meshes=[];rig.traverse(object=>{
      if(!object.isMesh||object.userData.rigidBatch||(!object.visible&&!object.userData.batchedHitbox))return;
      let parent=object.parent;
      while(parent&&parent!==rig){if(!parent.visible)return;parent=parent.parent}
      meshes.push(object);
    });
    const bounds=new THREE.Box3(),box=new THREE.Box3(),length=bot.dog?1.05:1.8;
    // El cuerpo descansa sobre lo que tiene debajo (suelo, rampa o azotea), nunca en el aire.
    const floor=this.surfaceAt(origin.x,origin.z,origin.y+.1,.25);
    const tryPose=(x,z,angle,force=false)=>{
      const at=(part)=>this.surfaceAt(x-Math.sin(angle)*length*part,z-Math.cos(angle)*length*part,floor+.6,.12);
      const foot=at(0),mid=at(.5),head=at(1);
      if(!force&&[foot,mid,head].some(height=>Math.abs(height-floor)>.6))return false;
      const tilt=force?0:clamp(Math.atan2(head-foot,length),-.60,.60);
      const rest=force?floor:Math.max(Math.min(foot,head),mid-.05);
      group.position.set(x,rest,z);group.rotation.y=angle;
      rig.rotation.set(-Math.PI/2+tilt,0,bot.deathPose.roll||0);rig.position.y=0;group.updateMatrixWorld(true);
      bounds.makeEmpty();for(const mesh of meshes)bounds.expandByObject(mesh);
      // Si atraviesa un muro u obstáculo se prueba otra orientación; no se sube encima.
      if(!force)for(const mesh of meshes){
        box.setFromObject(mesh);
        for(const wall of walls){
          if(wall.ramp)continue;
          const left=Math.max(box.min.x,wall.x-wall.w/2),right=Math.min(box.max.x,wall.x+wall.w/2),near=Math.max(box.min.z,wall.z-wall.d/2),far=Math.min(box.max.z,wall.z+wall.d/2);
          if(left<right&&near<far&&wallTop(wall,left,near)>rest+.35&&wallBottom(wall,left,near)<rest+.5)return false;
        }
      }
      const bottoms=meshes.filter(mesh=>mesh.material.visible!==false&&mesh.material.opacity!==0).map(mesh=>box.setFromObject(mesh).min.y).sort((a,b)=>a-b);
      const support=bottoms[Math.floor(bottoms.length*.2)]??bounds.min.y;
      rig.position.y=rest-support+.02;return true;
    };
    let placed=false;
    for(const distance of [0,.6,1.2,1.8]){
      for(let side=0;side<(distance?8:1)&&!placed;side++){
        const x=origin.x+Math.sin(side*Math.PI/4)*distance,z=origin.z+Math.cos(side*Math.PI/4)*distance;
        for(const offset of [0,Math.PI/4,-Math.PI/4,Math.PI/2,-Math.PI/2,Math.PI,3*Math.PI/4,-3*Math.PI/4]){
          if(tryPose(x,z,yaw+offset)){placed=true;break}
        }
      }
      if(placed)break;
    }
    if(!placed)tryPose(origin.x,origin.z,yaw,true);
    bot.knockback.set(0,0,0);bot.deathPose.settled=true;
  }
  reportProgress(){
    this.callbacks.progress(this.kills,this.visited.size,this.wave,this.waveKills,this.waveSize,this.waveSpawned);
  }
  reportNearest(){
    let nearest=null,distance=Infinity;
    const p=this.camera.position;
    for(const bot of this.bots){
      const pos=bot.group.position,d=Math.hypot(pos.x-p.x,pos.z-p.z);
      if(d<distance){nearest=pos;distance=d}
    }
    if(!nearest){this.callbacks.distance?.(null,'');return}
    const relative=Math.atan2(Math.sin(Math.atan2(p.x-nearest.x,p.z-nearest.z)-this.yaw),Math.cos(Math.atan2(p.x-nearest.x,p.z-nearest.z)-this.yaw));
    const direction=Math.abs(relative)<.45?'↑':Math.abs(relative)>2.7?'↓':relative>0?'←':'→';
    this.callbacks.distance?.(Math.round(distance),direction);
  }
  // Radar: arriba es hacia donde miras. Rojo: enemigos; azul: compañero.
  drawRadar(){
    const canvas=document.getElementById('radar'),ctx=canvas?.getContext('2d');
    if(!ctx)return;
    const size=canvas.width,c=size/2,radius=c-4,range=40,p=this.camera.position;
    ctx.clearRect(0,0,size,size);
    ctx.lineWidth=2;ctx.fillStyle='rgba(7,16,26,.75)';ctx.strokeStyle='rgba(97,245,210,.45)';
    ctx.beginPath();ctx.arc(c,c,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.beginPath();ctx.arc(c,c,radius/2,0,Math.PI*2);ctx.moveTo(c,4);ctx.lineTo(c,size-4);ctx.moveTo(4,c);ctx.lineTo(size-4,c);ctx.stroke();
    const cos=Math.cos(this.yaw),sin=Math.sin(this.yaw);
    const dot=(pos,color,{outline=false,objective=false,directional=false,cross=false,diamond=false}={})=>{
      const dx=pos.x-p.x,dz=pos.z-p.z;
      const x=dx*cos-dz*sin,y=dx*sin+dz*cos,distance=Math.hypot(x,y);
      if(distance>range&&(objective||directional)){
        const ux=x/distance,uy=y/distance;
        const length=objective?26:16,half=objective?14:9;
        const tx=c+ux*(radius-3),ty=c+uy*(radius-3);
        const bx=tx-length*ux,by=ty-length*uy;
        ctx.beginPath();ctx.moveTo(tx,ty);
        ctx.lineTo(bx-uy*half,by+ux*half);
        ctx.lineTo(bx+ux*length*.25,by+uy*length*.25);
        ctx.lineTo(bx+uy*half,by-ux*half);ctx.closePath();
        ctx.lineWidth=outline?5:3;ctx.strokeStyle=outline?'#fff':'#07101a';ctx.stroke();
        ctx.fillStyle=color;ctx.fill();
        if(objective){
          const text=Math.round(distance)+' m',lx=c+ux*54,ly=c+uy*54;
          ctx.save();ctx.font='bold 20px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.lineWidth=6;ctx.strokeStyle='#07101a';ctx.strokeText(text,lx,ly);ctx.fillText(text,lx,ly);ctx.restore();
        }
        return;
      }
      const scale=Math.min(radius/range,(radius-(objective?15:9))/(distance||1));
      const px=c+x*scale,py=c+y*scale;
      if(objective){
        ctx.strokeStyle='#ffda65';ctx.lineWidth=3;ctx.beginPath();
        ctx.arc(px,py,12+2*Math.sin(this.time*5),0,Math.PI*2);ctx.stroke();
      }
      ctx.fillStyle=color;ctx.beginPath();
      if(cross){ctx.moveTo(px-3,py-8);ctx.lineTo(px+3,py-8);ctx.lineTo(px+3,py-3);ctx.lineTo(px+8,py-3);ctx.lineTo(px+8,py+3);ctx.lineTo(px+3,py+3);ctx.lineTo(px+3,py+8);ctx.lineTo(px-3,py+8);ctx.lineTo(px-3,py+3);ctx.lineTo(px-8,py+3);ctx.lineTo(px-8,py-3);ctx.lineTo(px-3,py-3);ctx.closePath()}
      else if(diamond){ctx.moveTo(px,py-9);ctx.lineTo(px+8,py);ctx.lineTo(px,py+9);ctx.lineTo(px-8,py);ctx.closePath()}
      else ctx.arc(px,py,7,0,Math.PI*2);
      ctx.fill();
      if(outline){ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke()}
    };
    if(!this.duel)for(const bot of this.bots)dot(bot.group.position,bot.droneOperator?'#42ed70':'#ff496a',{directional:true});
    for(const ally of this.allies)dot(ally.group.position,'#4ca8ff',{outline:true});
    for(const truck of this.trucks)dot(truck.group.position,'#ffbd67',{directional:true});
    for(const turret of this.turrets)dot(turret.group.position,'#ff7849',{directional:true});
    for(const drone of this.attackDrones)dot(drone.group.position,'#b566ff',{outline:true,directional:true});
    for(const chunk of this.chunks.values())for(const supply of chunk.supplies){
      if(supply.kind==='health'||supply.kind==='ammo')continue;
      const pos=supply.object.position;
      if(Math.hypot(pos.x-p.x,pos.z-p.z)<(supply.kind==='power'||supply.kind==='shield'?65:40))dot(pos,supply.kind==='power'?'#ff8122':supply.kind==='shield'?'#418dff':supply.kind==='health'?'#61f5b0':'#ffdc55',{outline:true,cross:supply.kind==='health',diamond:supply.kind==='power'});
    }
    if(this.peerPose&&this.peerAlive){
      if(this.coop)dot(this.peerPose,'#4ca8ff');
      else if(this.duel&&this.time<(this.revealUntil||0))dot(this.peerPose,'#ff496a');
    }
    // Draw the objective above overlapping patrols and pickups.
    if(this.mission&&!this.mission.done)dot(this.mission.group.position,'#ffda65',{objective:true,diamond:true});
    ctx.fillStyle='#61f5d2';ctx.beginPath();ctx.moveTo(c,c-11);ctx.lineTo(c+8,c+8);ctx.lineTo(c-8,c+8);ctx.fill();
  }
  updateLighting(){
    const cycle=this.blackout?'blackout':this.duel?'sunset':['sunset','night','sandstorm','stormnight','moonfog'][(this.weatherOffset+this.wave-1)%5];
    if(cycle!==this.lightCycle){
      if(this.lightCycle==='stormnight')stopThunder();
      this.lightCycle=cycle;
      const storm=cycle==='stormnight',sand=cycle==='sandstorm',moon=cycle==='moonfog',night=this.blackout||cycle==='night'||storm||moon,day=cycle==='day';
      this.scene.background=cycle==='sunset'?this.sunset:new THREE.Color(sand?0xc19a68:storm?0x121825:day?0x9dc9e5:0x17243b);
      this.scene.fog.color.set(this.blackout?0x0c1421:sand?0xb99465:moon?0x536170:storm?0x394759:night?0x25334c:day?0x9db5c2:0xb28b77);
      this.ambientLight.color.set(sand?0xe0b77b:moon?0x9daebe:night?0x718abd:day?0xe2f1ff:0xc9c9e0);
      this.ambientLight.intensity=this.blackout ? .42 : storm?.72:moon?.85:sand?1.35:night?1.1:day?2.1:1.8;
      this.sun.color.set(night?0x9ebaff:day?0xfff2d5:0xffba83);
      this.sun.intensity=this.blackout ? .25 : storm ? .15 : moon ? .18 : sand ? .85 : night ? .65 : 2.5;
      this.scene.environmentIntensity=this.blackout ? .095 : night?.28:day?1:.85;
      this.sun.position.set(-25,day?45:12,8);
      const powered=night&&!this.blackout;
      if(this.blackout)this.materials.streetLamp.color.set(0x464e58);
      this.materials.glass.emissive.set(powered?0xffbd72:0x000000);
      this.materials.glass.emissiveIntensity=powered?.55:0;
      this.materials.streetLamp.emissiveIntensity=powered?2:0;
      for(const light of this.streetLights)light.intensity=0;
      this.lightning.intensity=0;this.weatherDust?.visible&&(this.weatherDust.visible=false);if(this.lightningBolt)this.lightningBolt.visible=false;
      if(sand){
        if(!this.weatherDust){
          const points=new Float32Array(420*3);
          for(let i=0;i<points.length;i+=3){points[i]=random(-35,35);points[i+1]=random(-4,14);points[i+2]=random(-35,35)}
          const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(points,3));
          this.weatherDust=new THREE.Points(geometry,new THREE.PointsMaterial({color:0xe9bd80,size:.12,transparent:true,opacity:.58,depthWrite:false}));this.weatherDust.frustumCulled=false;this.scene.add(this.weatherDust);
        }
        this.weatherDust.visible=true;
      }
      if(storm||this.blackout){this.nextLightning=this.time+random(4,9);this.lightningUntil=0;this.thunderAt=0}
      if(storm){
        if(!this.stormSky){
          const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;
          const ctx=canvas.getContext('2d');ctx.fillStyle='#101522';ctx.fillRect(0,0,1024,512);
          for(let i=0;i<85;i++){
            const x=random(0,1024),y=random(40,350),w=random(65,210),h=random(18,70);
            const cloud=ctx.createRadialGradient(0,0,0,0,0,1);cloud.addColorStop(0,'rgba(73,83,104,.8)');cloud.addColorStop(1,'rgba(31,39,56,0)');
            for(const offset of [-1024,0,1024]){ctx.save();ctx.translate(x+offset,y);ctx.scale(w,h);ctx.fillStyle=cloud;ctx.fillRect(-1,-1,2,2);ctx.restore()}
          }
          this.stormSky=new THREE.CanvasTexture(canvas);this.stormSky.colorSpace=THREE.SRGBColorSpace;this.stormSky.mapping=THREE.EquirectangularReflectionMapping;this.textures.push(this.stormSky);
        }
        this.scene.background=this.stormSky;
      }
      if(this.blackout||moon||cycle==='night'){
        const key=moon?'moonSky':'starSky';
        if(!this[key]){
          const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
          const ctx=canvas.getContext('2d'),sky=ctx.createLinearGradient(0,0,0,1024);
          sky.addColorStop(0,moon?'#101a29':'#030814');sky.addColorStop(.5,moon?'#536170':this.blackout?'#101d30':'#172942');sky.addColorStop(1,'#101722');ctx.fillStyle=sky;ctx.fillRect(0,0,2048,1024);
          if(!moon)for(let i=0;i<1200;i++){
            const x=random(0,2048),y=random(0,495),radius=random(.4,1.8);
            ctx.fillStyle=`rgba(220,232,255,${random(.4,1)})`;ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();
          }
          if(!this.blackout){
            const mx=1536,my=350,r=moon?41:76;
            const glow=ctx.createRadialGradient(mx,my,r*.3,mx,my,r*3);glow.addColorStop(0,'rgba(228,239,248,.65)');glow.addColorStop(.35,'rgba(172,195,217,.26)');glow.addColorStop(1,'rgba(155,178,201,0)');ctx.fillStyle=glow;ctx.fillRect(mx-r*3,my-r*3,r*6,r*6);
            ctx.fillStyle=moon?'#c3cdd5':'#f2f3e5';ctx.beginPath();ctx.arc(mx,my,r,0,Math.PI*2);ctx.fill();
            ctx.save();ctx.beginPath();ctx.arc(mx,my,r,0,Math.PI*2);ctx.clip();
            for(let i=0;i<22;i++){
              ctx.fillStyle='rgba(89,108,129,.14)';ctx.beginPath();ctx.arc(mx+random(-r,r),my+random(-r,r),random(r*.07,r*.25),0,Math.PI*2);ctx.fill();
            }
            ctx.restore();
          }
          if(moon)paintOvercast(ctx);
          this[key]=new THREE.CanvasTexture(canvas);this[key].colorSpace=THREE.SRGBColorSpace;this[key].mapping=THREE.EquirectangularReflectionMapping;this.textures.push(this[key]);
        }
        this.scene.background=this[key];
      }
    }
    if(this.lightCycle==='sandstorm'&&this.weatherDust){
      const data=this.weatherDust.geometry.attributes.position;
      for(let i=0;i<data.count;i++){let x=data.getX(i)+.22;if(x>35)x=-35;data.setX(i,x)}
      data.needsUpdate=true;this.weatherDust.position.copy(this.camera.position);
    }
    if(this.lightCycle==='stormnight'||this.blackout){
      if(this.time>=this.nextLightning){
        this.lightningUntil=this.time+.85;
        this.nextLightning=this.time+random(8,18);
        this.thunderAt=this.time+random(.8,2.6);
        this.createLightningBolt();
      }
      const age=this.time-(this.lightningUntil-.85);
      const glow=age<.85?Math.exp(-age*5)*(1-age/.85):0;
      this.lightning.intensity=(this.reducedMotion ? .35 : 4.2)*glow;
      if(this.lightningBolt)this.lightningBolt.visible=age<.22;
      if(this.thunderAt&&this.time>=this.thunderAt){this.thunderAt=0;try{thunderFeedback()}catch{}}
    }
    const nightLights=['night','stormnight','moonfog','blackout'].includes(this.lightCycle);
    updateSearchlights(this,nightLights);
    if(this.blackout)updateBlackout(this);
    if(!nightLights||graphics.lights===0)return;
    const brightness=lamp=>this.blackout?38*(lamp.sparkLevel||0):30*(lamp.faultLevel??1);
    for(const light of this.streetLights){
      if(light.sourceLamp)light.intensity=brightness(light.sourceLamp);
    }
    if(this.time<(this.nextLightUpdate||0))return;
    this.nextLightUpdate=this.time+.25;
    const p=this.camera.position;
    // Solo se necesitan las farolas más cercanas para las luces activas.
    const lamps=[],distances=[];
    for(const chunk of this.chunks.values())for(const lamp of chunk.lamps){
      if(this.blackout&&lamp.faultLevel===undefined)continue;
      const distance=lamp.distanceToSquared(p);
      let i=lamps.length;
      while(i>0&&distance<distances[i-1])i--;
      if(i>=graphics.lights)continue;
      lamps.splice(i,0,lamp);distances.splice(i,0,distance);
      if(lamps.length>graphics.lights){lamps.pop();distances.pop()}
    }
    this.streetLights.forEach((light,i)=>{
      const lamp=lamps[i];
      light.sourceLamp=lamp;
      if(this.blackout)light.color.set(0xa7dfff);
      light.intensity=lamp?brightness(lamp):0;
      if(lamp)light.position.copy(lamp);
    });
  }
  createLightningBolt(){
    // Up to two bolts: 12 core segments, 12 halos and 36 branches each.
    if(!this.lightningBolt){
      this.lightningBolt=new THREE.Group();
      this.lightningGeometry=new THREE.CylinderGeometry(1,1,1,5);
      this.materials.boltCore=new THREE.MeshBasicMaterial({color:0xffffff,fog:false});
      this.materials.boltGlow=new THREE.MeshBasicMaterial({color:0x748eff,transparent:true,opacity:.35,fog:false,depthWrite:false,blending:THREE.AdditiveBlending});
      this.materials.boltBranch=new THREE.MeshBasicMaterial({color:0xdce8ff,fog:false});
      this.lightningBolt.add(
        new THREE.InstancedMesh(this.lightningGeometry,this.materials.boltCore,24),
        new THREE.InstancedMesh(this.lightningGeometry,this.materials.boltGlow,24),
        new THREE.InstancedMesh(this.lightningGeometry,this.materials.boltBranch,72)
      );
      this.scene.add(this.lightningBolt);
    }
    const p=this.camera.position,group=this.lightningBolt;
    const [core,glow,branches]=group.children;
    for(const batch of group.children)batch.count=0;
    const piece=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),delta=new THREE.Vector3();
    const segment=(a,b,radius,batch)=>{
      delta.subVectors(b,a);
      piece.position.copy(a).lerp(b,.5);
      piece.scale.set(radius,delta.length(),radius);
      piece.quaternion.setFromUnitVectors(up,delta.normalize());
      piece.updateMatrix();
      batch.setMatrixAt(batch.count++,piece.matrix);
    };
    const count=Math.random()<.15?2:1;
    for(let bolt=0;bolt<count;bolt++){
      const angle=this.yaw+Math.PI+(bolt-(count-1)/2)*.24+random(-.12,.12),distance=random(85,120);
      const x=p.x+Math.sin(angle)*distance,z=p.z+Math.cos(angle)*distance;
      const points=[new THREE.Vector3(x,random(47,67),z)];
      for(let i=1;i<=12;i++){const previous=points[i-1];points.push(new THREE.Vector3(previous.x+random(-4,4),previous.y-random(3,5),previous.z+random(-2.5,2.5)))}
      for(let i=1;i<points.length;i++){
        segment(points[i-1],points[i],.13,core);segment(points[i-1],points[i],.44,glow);
        if(i%2===0){
          for(const side of [-1,1]){
            let branch=points[i];
            for(let j=0;j<3;j++){
              const end=branch.clone().add(new THREE.Vector3(side*random(2,5),-random(2,5),random(-2,2)));
              segment(branch,end,.08-j*.019,branches);branch=end;
            }
          }
        }
      }
    }
    for(const batch of group.children){
      batch.instanceMatrix.needsUpdate=true;
      batch.computeBoundingSphere();
    }
  }
  update(dt){
    if(this.paused)return;
    if(this.respawnPending)this.respawn();
    this.time+=dt;
    moveTransit(this);
    this.horizon.position.x=this.camera.position.x;
    this.horizon.position.z=this.camera.position.z;
    if(this.fallTime)this.fallTime.value=this.time;
    if(this.lagoonTime)this.lagoonTime.value=this.time;
    if(this.tide)this.tide.value=this.time;
    if(this.poolClock)this.poolClock.value=this.time;
    if(this.map==='mocoa')animateRiver(this.materials,this.time);
    if(this.forest)this.forest.position.set(this.camera.position.x,0,this.camera.position.z);
    if(this.fireClock)this.fireClock.value=this.time;
    // Expensive route/cover choices are spread over frames on phones. All
    // soldiers still move, aim and check individual shots every frame.
    this.decisionSlots=mobileRuntime?(this.renderScale.underLoad?1:2):Infinity;
    this.updateLighting();
    const p=this.camera.position;
    const pad=this.gamepadInput;
    const forward=this.localAlive?clamp((this.keys.has('KeyW')?1:0)-(this.keys.has('KeyS')?1:0)-this.joy.y-pad.y,-1,1):0;
    const side=this.localAlive?clamp((this.keys.has('KeyD')?1:0)-(this.keys.has('KeyA')?1:0)+this.joy.x+pad.x,-1,1):0;
    this.zoom+=(this.zoomTarget-this.zoom)*(1-Math.exp(-dt*11));
    if(Math.abs(this.zoom-this.zoomTarget)<.002)this.zoom=this.zoomTarget;
    const fov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(34))/this.zoom));
    if(Math.abs(this.camera.fov-fov)>.001){this.camera.fov=fov;this.camera.updateProjectionMatrix()}
    const scopeBlend=clamp(this.zoom-1,0,1);
    this.scene.fog.near=this.lightCycle==='sandstorm'?7+scopeBlend*5:this.lightCycle==='moonfog'?5+scopeBlend*6:this.lightCycle==='stormnight'?18+scopeBlend*14:35+40*scopeBlend;
    this.scene.fog.far=this.lightCycle==='sandstorm'?34+scopeBlend*20:this.lightCycle==='moonfog'?37+scopeBlend*27:this.lightCycle==='stormnight'?58+scopeBlend*48:85+90*scopeBlend;
    const looking=1/Math.max(1,this.zoom);
    const lookSensitivity=this.lookSensitivity();
    this.yaw+=((this.keys.has('ArrowLeft')?1:0)-(this.keys.has('ArrowRight')?1:0))*dt*1.5*lookSensitivity;
    this.pitch=clamp(this.pitch+((this.keys.has('ArrowUp')?1:0)-(this.keys.has('ArrowDown')?1:0))*dt*lookSensitivity,-1.15,1.15);
    const lookX=clamp(pad.lookX+this.fireLook.x*this.fireSensitivity,-2,2),lookY=clamp(pad.lookY+this.fireLook.y*this.fireSensitivity,-2,2);
    this.yaw-=lookX*dt*2.5*lookSensitivity;this.pitch=clamp(this.pitch-lookY*dt*1.8*lookSensitivity,-1.15,1.15);
    const sprint=this.localAlive&&!this.crouching&&(this.runningFast||pad.sprint||this.keys.has('ShiftLeft')||this.keys.has('ShiftRight'));
    const length=Math.max(1,Math.hypot(forward,side));
    if(sprint&&pad.sprint)this.sprintBlend=1;
    else this.sprintBlend+=((sprint?1:0)-this.sprintBlend)*(1-Math.exp(-dt*4.5));
    const speed=(this.crouching?2.3:4.5+3.5*this.sprintBlend)/length;
    const targetX=(-Math.sin(this.yaw)*forward+Math.cos(this.yaw)*side)*speed;
    const targetZ=(-Math.cos(this.yaw)*forward-Math.sin(this.yaw)*side)*speed;
    const acceleration=sprint&&pad.sprint?1:1-Math.exp(-dt*(Math.hypot(forward,side)>.02?8:13));
    this.moveVelocity.x+=(targetX-this.moveVelocity.x)*acceleration;
    this.moveVelocity.y+=(targetZ-this.moveVelocity.y)*acceleration;
    const dx=this.moveVelocity.x*dt,dz=this.moveVelocity.y*dt;
    const oldX=p.x,oldZ=p.z;
    let riding=null;
    for(const lift of this.lifts)if(advanceLift(lift,this,dt))riding=lift;
    if(riding&&!this.jumpQueued){
      // Keep the boarding stride from carrying the player off a moving lift.
      const {x,z}=riding.wall,limit=.88;
      this.movePlayer(clamp(p.x+dx,x-limit,x+limit)-p.x,clamp(p.z+dz,z-limit,z+limit)-p.z,dt);
    }else this.movePlayer(dx,dz,dt);
    const traveled=Math.hypot(p.x-oldX,p.z-oldZ);
    const velocityBlend=1-Math.exp(-dt*5);
    this.playerVelocity.x+=((p.x-oldX)/Math.max(dt,.001)-this.playerVelocity.x)*velocityBlend;
    this.playerVelocity.z+=((p.z-oldZ)/Math.max(dt,.001)-this.playerVelocity.z)*velocityBlend;
    const moving=this.grounded?Math.min(1,traveled/Math.max(dt*3,.001)):0;
    this.walkBlend+=(moving-this.walkBlend)*(1-Math.exp(-dt*7));
    this.walkPhase+=traveled*(2.3-this.sprintBlend*.65);
    const strength=this.reducedMotion?0:this.walkBlend;
    const swing=Math.sin(this.walkPhase),bounce=Math.cos(this.walkPhase*2);
    const pitchBob=bounce*strength*(.003+.0035*this.sprintBlend)*looking;
    const roll=swing*strength*(.0035+.004*this.sprintBlend)*looking;
    this.cameraShake=Math.max(0,this.cameraShake-dt*.42);
    const shake=this.reducedMotion?0:this.cameraShake;
    this.camera.rotation.set(clamp(this.pitch+pitchBob+random(-shake,shake),-1.15,1.15),this.yaw+random(-shake,shake),roll+random(-shake,shake)*.55);
    this.callbacks.movement?.(swing*strength*.65,bounce*strength*.65,this.sprintBlend*strength*.65);
    const cx=Math.round(p.x/SECTOR),cz=Math.round(p.z/SECTOR);
    this.streamChunks(cx,cz);
    this.resolveMelee();
    if(!this.running)return;
    if(!this.networked&&!this.zombies)this.updateMission(dt);
    const cell=cx+','+cz;
    if(!this.visited.has(cell)){this.visited.add(cell);if(!this.duel)this.reportProgress()}
    for(const chunk of this.chunks.values()){
      if(!chunk.supplies.length)continue;
      chunk.supplies=chunk.supplies.filter(s=>{
        s.object.rotation.y+=dt;
        s.object.position.y=s.y+Math.sin(this.time*2)*.08;
        s.halo.scale.setScalar(1.15+Math.sin(this.time*3)*.055);
        if(!this.localAlive||Math.hypot(p.x-s.object.position.x,p.y-this.eyeHeight-s.y,p.z-s.object.position.z)>1.1)return true;
        if(!this.callbacks.pickup?.(s.kind,s.id))return true;
        this.collected.add(s.id);chunk.group.remove(s.object);return false;
      });
    }
    if(this.networked){
      this.updatePeer(dt);
      if(this.time>=(this.nextPose||0)){
        this.nextPose=this.time+.055;
        this.callbacks.pose?.({x:p.x,y:p.y-this.eyeHeight,z:p.z,yaw:this.yaw,pitch:this.pitch,moving:this.walkBlend,grounded:this.grounded,verticalSpeed:this.verticalSpeed,weapon:this.weapon,weaponRevision:this.weaponRevision,reloading:this.reloading,crouch:this.crouchBlend});
      }
    }
    if(this.coop&&!this.authority)this.updateReplicas(dt);
    const waitingForFort=this.wave===1&&this.initialMission==='rescue'&&!this.mission;
    if(!this.networked&&!this.zombies&&!waitingForFort&&this.reinforcementWave!==this.wave&&this.time>=this.nextSpawn-1)this.prepareReinforcements();
    if(!this.networked&&!this.zombies){this.updateTrucks(dt);this.updateTurrets()}
    if(!this.zombies)this.updateAttackDrones(dt);
    this.updateGrenades(dt);
    this.applyBlasts();
    if(!this.running)return;
    this.updateExplosions(dt);
    if(!this.duel&&this.authority&&this.waveSpawned<this.waveSize&&this.bots.length<Math.min(this.zombies?8:MAX_BOTS,this.waveSize)&&this.time>=this.nextSpawn){
      if(this.spawn()){this.waveSpawned++;this.reportProgress();this.publishBots(true)}
      const deploying=this.mission?.kind==='rescue'&&this.mission.guardsSpawned<RESCUE_GUARDS;
      this.nextSpawn=this.time+(deploying ? .18 : Math.max(.85,2-this.wave*.18));
    }
    this.updateAllies(dt);
    if(this.fallenBots)this.fallenBots=this.fallenBots.filter(entry=>{
      if(this.time>=entry.expires){this.scene.remove(entry.bot.group);disposeRigidBatches(entry.bot.group);for(const material of entry.fadeMaterials||[])material.dispose();return false}
      if(!entry.bot.grounded||!entry.bot.deathPose?.settled)this.updateKnockback(entry.bot,dt);
      if(entry.bot.deathPose?.settled&&!entry.bloodPool){
        if(!this.materials.bloodPool){
          // Mancha irregular con bordes suaves y salpicaduras, que se funde con el suelo.
          const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
          const ctx=canvas.getContext('2d');
          const drop=(x,y,r,alpha)=>{const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(92,4,10,${alpha})`);g.addColorStop(.7,`rgba(112,8,16,${alpha*.9})`);g.addColorStop(1,'rgba(112,8,16,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()};
          drop(128,128,62,.95);
          for(let i=0;i<34;i++){const angle=random(0,Math.PI*2),far=random(20,60);drop(128+Math.cos(angle)*far,128+Math.sin(angle)*far,random(14,34),.75)}
          for(let i=0;i<45;i++){const angle=random(0,Math.PI*2),far=random(70,118);drop(128+Math.cos(angle)*far,128+Math.sin(angle)*far,random(2,7),.85)}
          const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.textures.push(texture);
          this.materials.bloodPool=new THREE.MeshStandardMaterial({map:texture,transparent:true,opacity:.92,depthWrite:false,roughness:.22,metalness:.1,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
          this.bloodGeometry=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
          // Tres chorros distintos: serpentean, se adelgazan y terminan en gota.
          this.streamGeometry=new THREE.PlaneGeometry(1,1).translate(.5,0,0).rotateX(-Math.PI/2);
          this.materials.bloodStreams=[0,1,2].map(()=>{
            const sheet=document.createElement('canvas');sheet.width=256;sheet.height=64;
            const pen=sheet.getContext('2d');pen.fillStyle='rgb(100,6,12)';
            const dot=(x,y,r)=>{pen.beginPath();pen.arc(x,y,r,0,Math.PI*2);pen.fill()};
            let y=32;
            for(let x=4;x<232;x+=3){y=clamp(y+random(-3,3),14,50);dot(x,y,13*(1-x/300)+random(-1.5,2.5))}
            dot(238,y,11);
            for(let i=0;i<7;i++)dot(random(60,250),y+random(-18,18),random(1.5,3.5));
            const map=new THREE.CanvasTexture(sheet);map.colorSpace=THREE.SRGBColorSpace;this.textures.push(map);
            const material=this.materials.bloodPool.clone();material.map=map;return material;
          });
        }
        const {group}=entry.bot,back=entry.bot.dog?.35:1.25,sin=Math.sin(group.rotation.y),cos=Math.cos(group.rotation.y);
        const at=distance=>this.visibleFloorAt(group.position.x-sin*distance,group.position.z-cos*distance,group.position.y+.25);
        const near=at(back-.4),far=at(back+.4),here=at(back);
        let bloodFloor=Math.max(here,near,far);
        for(let i=0;i<8;i++){
          const angle=i*Math.PI/4;
          bloodFloor=Math.max(bloodFloor,this.visibleFloorAt(group.position.x-sin*back+Math.cos(angle)*1.6,group.position.z-cos*back+Math.sin(angle)*1.6,group.position.y+.25));
        }
        const pool=new THREE.Group(),puddle=new THREE.Mesh(this.bloodGeometry,this.materials.bloodPool);
        pool.add(puddle);
        const streams=[],count=5+Math.floor(random(0,3));
        for(let i=0;i<count;i++){
          const stream=new THREE.Mesh(this.streamGeometry,this.materials.bloodStreams[i%3]);
          stream.rotation.y=i*Math.PI*2/count+random(-.4,.4);stream.position.y=.002*(i+1);stream.visible=false;
          streams.push({stream,length:random(.8,2.1),width:random(.22,.5),delay:random(.3,3),time:random(3,7)});
          pool.add(stream);
        }
        pool.userData={puddle,streams};
        pool.position.set(0,bloodFloor-group.position.y+.035,-back);
        // Sigue la inclinación de la rampa si la hay.
        pool.rotation.set(clamp(Math.atan2(far-near,.8),-.6,.6),random(-.6,.6),0,'XYZ');
        puddle.scale.setScalar(.15);group.add(pool);entry.bloodPool=pool;entry.bloodAt=this.time;
      }
      if(entry.bloodPool){
        const age=this.time-entry.bloodAt,{puddle,streams}=entry.bloodPool.userData;
        const size=.15+1.6*(1-Math.pow(1-clamp(age/7,0,1),3));puddle.scale.set(size,1,size*.85);
        for(const {stream,length,width,delay,time} of streams){
          const flow=1-Math.pow(1-clamp((age-delay)/time,0,1),2);
          stream.visible=flow>0;stream.scale.set(Math.max(.01,length*flow),1,width);
        }
      }
      if(this.time>entry.expires-3){
        if(!entry.fadeMaterials){entry.fadeMaterials=[];entry.bot.group.traverse(object=>{if(object.isMesh&&!object.userData.batchedHitbox){object.material=object.material.clone();object.material.transparent=true;object.material.depthWrite=false;entry.fadeMaterials.push(object.material)}})}
        for(const material of entry.fadeMaterials)material.opacity=clamp((entry.expires-this.time)/3,0,1);
      }
      return true;
    });
    const skill=combatSkill(this.wave);
    if(this.authority)for(const b of [...this.bots]){
      if(!this.bots.includes(b)||b.health<=0)continue;
      const pos=b.group.position,peer=this.coop&&this.peerAlive?this.peerEye():null;
      const localDistance=this.localAlive?Math.hypot(p.x-pos.x,p.z-pos.z):Infinity;
      const peerDistance=peer?Math.hypot(peer.x-pos.x,peer.z-pos.z):Infinity;
      const targetPeer=peerDistance<localDistance;
      let targetPlayer=targetPeer?peer:p,dist=Math.min(localDistance,peerDistance),targetAlly=null;
      for(const ally of this.allies){
        const eye=ally.group.position.clone().add(new THREE.Vector3(0,1.4,0));
        const distance=Math.hypot(eye.x-pos.x,eye.z-pos.z);
        if(distance<dist&&!this.cachedLineBlocked(b,ally,new THREE.Vector3(pos.x,pos.y+1.4,pos.z),eye)){targetAlly=ally;targetPlayer=eye;dist=distance}
      }
      // El soldado permanece en la misma posición, incluso si su sector
      // queda fuera de la simulación. Regresa al combate al volver a cargarlo.
      const loaded=this.chunks.has(Math.round(pos.x/SECTOR)+','+Math.round(pos.z/SECTOR));
      if(!loaded||dist>Math.max(b.droneOperator?DRONE_OPERATOR_RANGE+20:0,85+skill*100))continue;
      if(b.zombie){this.updateZombie(b,dt,targetPeer?peer:p,targetPeer);if(!this.running)return;continue}
      if(b.dog){
        if(b.knockback&&this.time<b.knockedUntil)this.updateKnockback(b,dt);
        else{if(b.knockback){b.knockback=null;b.rig.rotation.x=0;b.decisionAt=0}this.updateDog(b,dt,p)}
        if(!this.running)return;continue;
      }
      const from=new THREE.Vector3(pos.x,pos.y+1.4-b.crouch*.35,pos.z);
      const range=botRange(b,skill);
      const patrolling=!!b.guard&&this.mission?.kind==='rescue'&&!this.mission.done;
      const alerted=patrolling&&(this.mission.alert||this.time-b.contactAt<6);
      const targetKey=targetAlly||(targetPeer?this.peerAvatar||this.camera:this.camera);
      const clear=(!patrolling||alerted||this.patrolSees(b,targetPlayer))&&dist<Math.max(65,range+5)&&!this.cachedLineBlocked(b,targetKey,from,targetPlayer);
      if(clear){b.lastSeen=targetPlayer.clone();b.contactAt=this.time;this.squadContact={position:targetPlayer.clone(),time:this.time}}
      if(b.evadeUntil>this.time){
        b.goal=b.escapeBomb;b.path=[];b.coverUntil=b.evadeUntil;
        this.animateBot(b,dt,b.goal,false);
        continue;
      }
      if(this.tryWeaponBash(b,dt,targetPlayer,targetPeer,clear&&!targetAlly,dist)){
        if(!this.running)return;
        continue;
      }
      if(this.time>=b.decisionAt&&this.takeDecisionSlot()){
        b.pursuing=(!b.guard||this.mission?.done)&&dist>(b.droneOperator?DRONE_OPERATOR_RANGE:range+5);
        if(b.pursuing){
          const delta=targetPlayer.clone().sub(pos);delta.y=0;
          const goal=pos.clone().addScaledVector(delta.normalize(),Math.min(27,dist-5));goal.y=0;
          b.cover=null;b.roofGoal=null;b.goal=goal;b.path=this.pathTo(pos,goal);
        }else this.decideBot(b,targetPlayer,clear,dist);
        b.decisionAt=this.time+random(.55,.95)*(1-skill*.45);
      }
      const patrolLook=patrolling&&!clear&&!alerted?(b.goal||pos.clone().add(new THREE.Vector3(Math.sin(b.group.rotation.y),0,Math.cos(b.group.rotation.y)))):targetPlayer;
      this.animateBot(b,dt,patrolLook,clear);
      if(b.health<=0||this.time<(b.knockedUntil||0))continue;
      const shotOrigin=new THREE.Vector3(pos.x,pos.y+1.4-b.crouch*.35,pos.z);
      if(clear&&b.aimAligned&&dist<range&&this.time>=b.nextShot&&this.time>=b.reloadUntil&&b.coverUntil<=this.time&&(!b.cover||this.time<b.peekUntil)&&!this.lineBlocked(shotOrigin,targetPlayer)){
        b.nextShot=this.time+random(.95,1.8)*(1-skill*.48);
        b.shots++;
        if(b.shots>=4+Math.floor(skill*3)){b.shots=0;b.reloadUntil=this.time+1.4*(1-skill*.30);b.decisionAt=0}
        if(b.cover&&Math.random()<.35){b.peekUntil=0;b.hideUntil=this.time+random(.7,1.4);b.decisionAt=0}
        const target=targetPlayer.clone(),hit=Math.random()<clamp(.79+skill*.13-dist/range*(.55-skill*.12)-(sprint&&!targetPeer?.13:0),.15,.90);
        if(!hit)target.x+=random(.65,2)*(Math.random()<.5?-1:1);
        this.trace(shotOrigin,target);this.botGunSound(b.weapon,shotOrigin);
        if(!hit||targetPeer||targetAlly)this.bulletFlyby(shotOrigin,target);
        if(this.coop)this.callbacks.botShot?.(shotOrigin.toArray(),target.toArray(),b.weapon,hit);
        b.recoil=1;
        if(hit){const damage=4+Math.min(4,this.wave)+Math.round(skill*4);if(targetAlly)this.damageAlly(targetAlly,damage);else this.callbacks.damage(damage,targetPeer)}
        if(!this.running)return;
      }
    }
    if(this.coop&&this.authority&&this.time>=(this.nextBotSnapshot||0)){
      this.nextBotSnapshot=this.time+.09;this.publishBots();
    }
    if(!this.duel&&this.time>=(this.nextDistanceReport||0)){this.nextDistanceReport=this.time+.6;this.reportNearest()}
    this.tracers=this.tracers.filter(t=>{
      if(t.expires>this.time){
        // Keep the tail at the moving muzzle only during the initial flash.
        if(t.local&&this.time-t.start<.048){
          t.from.copy(this.playerMuzzle(t.end));
          t.direction.subVectors(t.end,t.from);
          t.length=t.direction.length();
          t.direction.normalize();
          t.line.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),t.direction);
        }
        const progress=clamp((this.time-t.start)/t.duration,0,1),head=Math.min(t.length,(t.local?progress*progress:progress)*t.length+1),tail=t.local?Math.max(0,head-4)*clamp((this.time-t.start-.048)/.04,0,1):Math.max(0,head-Math.min(4,t.length));
        t.line.position.copy(t.from).addScaledVector(t.direction,(head+tail)/2);
        t.line.scale.y=Math.max(.05,head-tail);t.core.material.opacity=1-progress*.45;t.glow.material.opacity=.48*(1-progress);return true;
      }
      this.scene.remove(t.line);
      this.freeTracers.push({line:t.line,core:t.core,glow:t.glow});
      return false;
    });
  }
  start(){
    this.running=true;if(!this.duel)this.reportProgress();this.updateLighting();this.updateChunkVisibility();this.renderer.render(this.scene,this.camera);this.drawRadar();let last=performance.now(),nextRadar=last+100;
    this.nextEffectsAt=0;
    this.renderScale.reset();
    this.pacer.next=0;
    if(!this.networked&&!this.zombies&&!this.reinforcementWave&&!this.spareTrucks.length)
      this.spareTrucks.push(this.createTruck());
    const frame=now=>{
      if(!this.running)return;
      if(!this.pacer.due(now)){this.frame=requestAnimationFrame(frame);return}
      const elapsed=now-last;
      last=now;
      if(this.paused){this.frame=requestAnimationFrame(frame);return}
      // Preserve real time down to 10 FPS without taking large collision steps
      // or replaying a long pause when the app returns from the background.
      const seconds=Math.max(0,Math.min(.1,elapsed/1000));
      const steps=seconds>.05?2:1;
      for(let i=0;i<steps&&this.running&&!this.paused;i++)this.update(seconds/steps);
      if(!this.running)return;
      if(this.renderScale.observe(elapsed))this.renderer.setPixelRatio(this.renderScale.scale);
      this.updateChunkVisibility();
      this.renderer.render(this.scene,this.camera);
      // Prepare at most one vehicle per rendered frame between waves.
      if(!this.networked&&!this.zombies&&this.reinforcementWave!==this.wave&&
         this.nextSpawn-this.time>1&&this.spareTrucks.length<Math.min(8,Math.ceil(this.waveSize/TRUCK_CAPACITY)))
        this.spareTrucks.push(this.createTruck());
      if(now>=nextRadar){this.drawRadar();nextRadar=now+(graphics.fps===30?160:100)}
      this.frame=requestAnimationFrame(frame);
    };
    this.frame=requestAnimationFrame(frame);
  }
  pause(){
    this.running=false;cancelAnimationFrame(this.frame);
    this.cancelMelee();
    this.clearInput();
  }
  stop(){
    stopThunder();
    stopDogSounds();
    for(const entry of this.fallenBots||[])for(const material of entry.fadeMaterials||[])material.dispose();
    for(const bomb of this.droneBombs)bomb.sound?.stop();
    this.pause();this.abort.abort();
    for(const truck of this.spareTrucks)disposeRigidBatches(truck.group);
    this.spareTrucks.length=0;
    for(const pool of this.freeParticles.values())for(const item of pool)item.object.material.dispose();
    this.freeParticles.clear();
    for(const effect of this.explosions)for(const item of effect.objects)item.object.material?.dispose?.();
    for(const t of [...this.tracers,...this.freeTracers])t.line.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
    this.scene.traverse(object=>{if(object.isInstancedMesh)object.dispose();if(object.userData.rampGeometry)object.geometry.dispose()});
    for(const texture of this.textures)texture.dispose();
    this.lensGeometry?.dispose();
    this.beamGeometry?.dispose();
    this.lightningGeometry?.dispose();
    this.wallElbow?.dispose();this.wallFlange?.dispose();
    this.pipeCylinder?.dispose();this.sideOutlet?.dispose();this.pipeJet?.dispose();this.hydrantJet?.dispose();
    this.wreckHood?.dispose();this.tireGeometry?.dispose();this.axleGeometry?.dispose();
    for(const model of this.carModels||[]){model.body?.dispose();model.glass?.dispose();model.wreckBody?.dispose();model.wreckWindows?.dispose()}
    for(const geometry of Object.values(this.zombieParts||{}))geometry.dispose();
    this.foliagePlane?.dispose();
    this.valleyGeometry?.dispose();
    this.fallSheet?.dispose();
    this.netPlane?.dispose();
    for(const geo of Object.values(this.missionCylinderParts||{}))geo.dispose();
    this.portableBeam?.dispose();
    this.box.dispose();this.sphere.dispose();this.soldierSphere.dispose();this.soldierBox.dispose();this.scarfGeometry?.dispose();this.cylinder.dispose();for(const material of Object.values(this.materials).flat())material.dispose();
    this.gutGeometry?.dispose();this.bloodGeometry?.dispose();this.streamGeometry?.dispose();
    this.explosionAudio?.close?.();
    // El siguiente renderizador reutiliza el contexto del canvas. Las texturas 3D
    // requieren que ambas conversiones de píxeles estén desactivadas.
    const gl=this.renderer.getContext();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    this.renderer.dispose();this.scene.clear();
    this.weatherDust?.geometry.dispose();this.weatherDust?.material.dispose();
  }
}
