import * as THREE from '../vendor/three/three.module.min.js';

const signals={
  elm:[0xff2525,0xff2525,0xfff1dc,0xff2525],
  'far-eg':[0xffce13,0x277aff,0xff3029,0xffce13],
  'n-19':[0x325eff,0xffffff,0xff3029,0xffffff]
};

export function prepareBlackout(world){
  const m=world.materials;
  m.lightLens=new THREE.MeshBasicMaterial({color:0xfff8d2});
  m.tailLens=new THREE.MeshBasicMaterial({color:0xff2316});
  const cone=world.portableBeam=new THREE.CylinderGeometry(1,.015,1,14,1,true);
  cone.translate(0,.5,0);cone.rotateX(Math.PI/2);
  const colors=[];
  for(const v of cone.attributes.position.array.filter((_,i)=>i%3===2))colors.push(1,1,1,.14*(1-v));
  cone.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
  m.lightBeam=new THREE.MeshBasicMaterial({color:0xffefc1,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
  // Compartir focos entre las fuentes cercanas evita añadir una luz por soldado.
  world.mobileLights=Array.from({length:4},()=>{
    const lamp=new THREE.SpotLight(0xffefcf,0,20,.36,.78,1.6);
    world.scene.add(lamp,lamp.target);
    return lamp;
  });
}

function piece(parent,geometry,material,x,y,z,w,h,d){
  const part=new THREE.Mesh(geometry,material);
  part.position.set(x,y,z);part.scale.set(w,h,d);parent.add(part);
  return part;
}

export function attachLamp(world,parent,truck=false){
  const m=world.materials;
  const anchor=new THREE.Group();
  anchor.position.set(truck?0:.18,truck?1.31:1.47,truck?-2.81:.32);
  anchor.rotation.set(.13,truck?Math.PI:0,0,'YXZ');
  parent.add(anchor);
  for(const x of truck?[-.85,.85]:[0]){
    piece(anchor,world.box,m.dark,x,0,-.09,truck?.43:.14,truck?.26:.14,.18);
    piece(anchor,world.sphere,m.lightLens,x,0,.015,truck?.18:.069,truck?.103:.069,.04);
    piece(anchor,world.portableBeam,m.lightBeam,x,0,.04,truck?1.54:.89,truck?1.05:.85,truck?9:6);
    if(truck)piece(parent,world.box,m.tailLens,x,1.04,3.01,.32,.18,.09);
  }
  return anchor;
}

export function droneSignals(world,group){
  const id=world.enemyInsignias.indexOf(world.materials.enemyInsignia.map);
  const palette=signals[world.botGroups[id]]||signals.elm;
  const leds=[];
  for(const x of [-1,1])for(const z of [-1,1]){
    const color=palette[leds.length];
    const mat=world.materials['led'+color]??=new THREE.MeshBasicMaterial({color});
    leds.push(piece(group,world.sphere,mat,x*1.08,-.09,z*.98,.115,.105,.115));
  }
  group.userData.leds=leds;
  group.userData.signal=palette[0];
}

const forward=new THREE.Vector3(0,0,1);
export function updateBlackout(world){
  const sources=[];
  const p=world.camera.position;
  function source(unit,type){
    if(!unit?.group?.visible)return;
    const anchor=unit.group.userData.lamp;
    if(!anchor)return;
    const distance=p.distanceToSquared(unit.group.position);
    if(distance<36*36)sources.push({anchor,type,distance});
  }
  for(const unit of world.bots)source(unit,'soldier');
  for(const unit of world.allies)source(unit,'soldier');
  source(world.peerAvatar,'soldier');
  for(const unit of world.trucks)source(unit,'truck');
  for(const unit of world.attackDrones){
    const {leds,signal}=unit.group.userData;
    if(!leds)continue;
    for(let i=0;i<leds.length;i++)leds[i].scale.setScalar(.125+.047*Math.sin(world.time*9+i*Math.PI));
    sources.push({anchor:unit.group,type:'drone',signal,distance:p.distanceToSquared(unit.group.position)});
  }
  sources.sort((a,b)=>a.distance-b.distance);
  world.mobileLights.forEach((lamp,i)=>{
    const item=sources[i];
    if(!item){lamp.intensity=0;return}
    const {anchor,type,signal}=item;
    const drone=type==='drone',vehicle=type==='truck';
    anchor.getWorldPosition(lamp.position);
    lamp.target.position.copy(lamp.position);
    if(drone)lamp.target.position.y-=12;
    else lamp.target.position.add(forward.set(0,0,1).transformDirection(anchor.matrixWorld));
    lamp.color.setHex(signal||0xffefcf);
    lamp.angle=drone?.53:vehicle?.44:.31;
    lamp.distance=drone?32:vehicle?24:17;
    lamp.intensity=drone?210:vehicle?135:78;
  });
}
