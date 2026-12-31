import * as THREE from '../vendor/three/three.module.min.js';

const gravity=24;
function arcHeight(jump,t){
  return jump.from.y+t*(jump.speed-gravity*t/2);
}

// Start and finish on known surfaces. Reject arcs through walls and ceilings.
export function planLeap(world,from,to){
  const distance=Math.hypot(to.x-from.x,to.z-from.z);
  if(distance<1.6||distance>14||to.y-from.y>9||from.y-to.y>13)return null;
  if(world.blocked(to.x,to.z,.34,to.y,1.8)||Math.abs(world.surfaceAt(to.x,to.z,to.y+.12,.08)-to.y)>.15)return null;
  const crest=Math.max(from.y,to.y)+Math.max(1.55,distance*.23);
  const speed=Math.sqrt(2*gravity*(crest-from.y));
  const duration=speed/gravity+Math.sqrt(2*(crest-to.y)/gravity);
  const jump={from:from.clone(),to:to.clone(),duration,speed,elapsed:0};
  const samples=Math.ceil(Math.max(distance/.32,duration*speed/.55));
  for(let i=1;i<samples;i++){
    const t=i/samples;
    if(world.blocked(from.x+(to.x-from.x)*t,from.z+(to.z-from.z)*t,.31,arcHeight(jump,t*duration),1.8))return null;
  }
  return jump;
}

export function chaseLeap(world,from,target){
  const dx=target.x-from.x,dz=target.z-from.z,d=Math.hypot(dx,dz);
  if(d<2.7&&Math.abs(target.y-from.y)<1)return null;
  const options=[];
  if(d>7||target.y>from.y+2){
    for(const chunk of world.chunks.values())for(const roof of chunk.roofs||[]){
      if(roof.indoor||roof.y<2.5||roof.y>from.y+9||roof.w<2||roof.d<2)continue;
      const w=roof.w/2-.8,h=roof.d/2-.8;
      if(Math.abs(roof.x-from.x)>14+w||Math.abs(roof.z-from.z)>14+h)continue;
      const clamp=THREE.MathUtils.clamp;
      const x=clamp(from.x,roof.x-w,roof.x+w),z=clamp(from.z,roof.z-h,roof.z+h);
      const gap=Math.hypot(x-from.x,z-from.z),remaining=Math.hypot(x-target.x,z-target.z);
      if(gap<2||gap>14||remaining>d+(from.y<2?2:-1))continue;
      options.push({point:new THREE.Vector3(x,roof.y,z),cost:remaining+gap*.18});
    }
  }
  options.sort((a,b)=>a.cost-b.cost);
  for(const option of options.slice(0,3)){
    const jump=planLeap(world,from,option.point);
    if(jump)return jump;
  }
  if(d<1.7)return null;
  for(const stride of [Math.min(10,d-.85),Math.min(6,d-.85)]){
    const x=from.x+dx*stride/d,z=from.z+dz*stride/d;
    const y=world.surfaceAt(x,z,Math.max(from.y,target.y)+.5,.05);
    const jump=planLeap(world,from,new THREE.Vector3(x,y,z));
    if(jump)return jump;
    if(stride<=6)break;
  }
  return null;
}

export function advanceLeap(world,bot,dt){
  const jump=bot.leap,p=bot.group.position;
  jump.elapsed=Math.min(jump.duration,jump.elapsed+dt);
  const t=jump.elapsed/jump.duration;
  const x=jump.from.x+(jump.to.x-jump.from.x)*t,z=jump.from.z+(jump.to.z-jump.from.z)*t;
  const y=arcHeight(jump,jump.elapsed);
  if(world.blocked(x,z,.31,y,1.8)){
    bot.leap=null;bot.verticalSpeed=0;bot.grounded=false;return;
  }
  p.set(x,y,z);
  bot.verticalSpeed=jump.speed-gravity*jump.elapsed;
  bot.grounded=false;
  if(t>=1){
    bot.leap=null;bot.verticalSpeed=0;bot.decisionAt=0;
    const floor=world.surfaceAt(x,z,y+.12,.1);
    bot.grounded=Math.abs(floor-y)<.15;
    if(bot.grounded)p.y=floor;
  }
}

// Cross large roofs on foot before attempting a jump down to street level.
export function roofStride(world,from,target){
  if(from.y<2.5)return null;
  const direction=target.clone().sub(from);direction.y=0;
  const distance=direction.length();
  if(distance<1)return null;
  direction.normalize();
  let last=null;
  const sample=new THREE.Vector3();
  for(let i=.4;i<=Math.min(distance,7);i+=.4){
    sample.copy(from).addScaledVector(direction,i);
    if(world.blocked(sample.x,sample.z,.4,from.y,1.8)||
       Math.abs(world.surfaceAt(sample.x,sample.z,from.y+.15,0)-from.y)>.15)break;
    if(i>=.8)last=sample.clone();
  }
  return last;
}
