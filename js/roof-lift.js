import * as THREE from '../vendor/three/three.module.min.js';

const size=2.2,base=.14,thickness=.14;

// Prefer a street-facing entrance. Keep the whole shaft and approach in
// the same streamed sector as the roof, outside the spiral stairways.
function findSite(roof,walls,ox,oz){
  const choices=[];
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const edge=(dx?roof.w:roof.d)/2+.125;
    for(const gap of [.18,2.12,3.15]){
      for(const offset of [0,-1.6,1.6,-3,3]){
        if(Math.abs(offset)+.95>(dx?roof.d:roof.w)/2)continue;
        const distance=edge+gap+size/2;
        const x=roof.x+dx*distance+dz*offset,z=roof.z+dz*distance+dx*offset;
        if(Math.max(Math.abs(x-ox),Math.abs(z-oz))>16.5)continue;
        const bx=x-dx*(size+gap)/2,bz=z-dz*(size+gap)/2;
        const bw=dx?gap:1.9,bd=dx?1.9:gap;
        if(walls.some(w=>w.bottom<roof.y+2&&w.top>.1&&(
          Math.abs(x+dx*.4-w.x)<w.w/2+size/2+.04+Math.abs(dx)*.4&&
          Math.abs(z+dz*.4-w.z)<w.d/2+size/2+.04+Math.abs(dz)*.4||
          w.top>roof.y-2&&Math.abs(bx-w.x)<(bw+w.w)/2-.001&&Math.abs(bz-w.z)<(bd+w.d)/2-.001
        )))continue;
        choices.push({x,z,dx,dz,bx,bz,bw,bd,score:Math.hypot(x-ox,z-oz)+gap+Math.abs(offset)});
      }
    }
  }
  return choices.sort((a,b)=>a.score-b.score)[0];
}

export function buildLift(world,roof,walls,solid,group,ox,oz){
  const site=findSite(roof,walls,ox,oz);
  if(!site)return null;
  const {x,z,dx,dz,bx,bz,bw,bd}=site,m=world.materials;
  m.liftLight??=new THREE.MeshBasicMaterial({color:0x63ff99,toneMapped:false});
  m.liftDeck??=new THREE.MeshStandardMaterial({color:0x244f43,emissive:0x104427,metalness:.45,roughness:.5});
  m.liftGlow??=new THREE.MeshBasicMaterial({color:0x3eff84,transparent:true,opacity:.1,blending:THREE.AdditiveBlending,depthWrite:false});
  const part=(parent,mat,x,y,z,w,h,d)=>world.mesh(parent,mat,x,y,z,w,h,d);
  const bridge=solid(bx,roof.y-.1,bz,bw,.2,bd,m.platform);
  bridge.userData.accessLanding=true;
  const deck=solid(x,base-thickness/2,z,size,thickness,size,m.liftDeck);
  const wall=walls[walls.length-1];
  deck.userData.accessLanding=true;
  const frame=new THREE.Group();
  frame.position.set(x,base,z);
  group.add(frame);
  frame.rotation.y=Math.atan2(dx,dz);
  for(const side of [-1,1]){
    const gx=x-dx*.97+side*dz*1.04,gz=z-dz*.97+side*dx*1.04;
    part(group,m.trim,gx,roof.y/2,gz,.105,roof.y,.105);
    part(group,m.liftLight,gx+dx*.06,roof.y/2,gz+dz*.06,.035,roof.y,.035);
    part(frame,m.liftLight,side*1.04,.015,0,.075,.035,2.14);
    part(frame,m.liftLight,0,.015,side*1.04,2.04,.035,.075);
    for(const row of [-.35,.35]){
      const stripe=part(frame,m.liftLight,side*.28,.015,row,.72,.03,.13);
      stripe.rotation.y=-side*.59;
    }
  }
  part(frame,m.liftGlow,0,.085,0,size,.17,size);
  return {wall,frame,top:roof.y,state:'idle',wait:0};
}

export function advanceLift(lift,player,dt){
  const {wall,frame,top}=lift,p=player.camera.position;
  const distance=Math.max(Math.abs(p.x-wall.x),Math.abs(p.z-wall.z));
  const feet=p.y-player.eyeHeight;
  const aboard=player.grounded&&distance<size/2&&Math.abs(feet-wall.top)<.09;
  if(lift.state==='idle'){
    if(!aboard||distance>.94||!player.localAlive)return;
    lift.state='up';
  }
  if(lift.state==='open'){
    if(distance<size/2+.1&&Math.abs(feet-top)<2){lift.wait=.65;return}
    lift.wait-=dt;
    if(lift.wait>0)return;
    lift.state='down';
  }
  const up=lift.state==='up';
  if(!up&&distance<size/2+.3&&feet<wall.bottom&&wall.bottom-feet<2.25)return;
  const remaining=up?top-wall.top:wall.top-base;
  const step=Math.min(remaining,dt*Math.min(6.5,1.5+remaining*2));
  const y=wall.top+(up?step:-step);
  if(aboard)p.y+=y-wall.top;
  wall.top=y;wall.bottom=y-thickness;
  wall.mesh.position.y=y-thickness/2;
  frame.position.y=y;
  if(step>=remaining){
    lift.state=up?'open':'idle';
    lift.wait=.65;
  }
  return aboard&&up;
}
