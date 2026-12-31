import * as THREE from '../vendor/three/three.module.min.js';

// The jet and the spray follow the same arc from the outlet to the puddle.
function spray(world,group,effects,decor,x,y,z,nx,nz){
  const length=1.25,rise=-.34;
  if(!world.pipeJet){
    const points=[];
    for(let i=0;i<=12;i++){
      const t=i/12;
      points.push(new THREE.Vector3(length*t,rise*t-(rise+y-.055)*t*t,0));
    }
    world.pipeJet=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),18,.03,6,false);
  }
  const stream=new THREE.Mesh(world.pipeJet,world.materials.waterSpray);
  stream.position.set(x,y,z);stream.rotation.y=Math.atan2(-nz,nx);group.add(stream);
  const drops=new THREE.InstancedMesh(world.sphere,world.materials.waterSpray,12);
  drops.position.set(x,y,z);
  drops.boundingSphere=new THREE.Sphere(new THREE.Vector3(),4);
  group.add(drops);
  effects.push({kind:'water',object:drops,length,rise,y,nx,nz,matrix:new THREE.Matrix4()});
  decor(world.sphere,world.materials.vehicleGlass,x+nx*length,.045,z+nz*length,.91,.023,.68);
}

function animateFountain({object,jet,matrix},time){
  const height=3.65+.19*Math.sin(time*9)+.08*Math.sin(time*17);
  jet.scale.y=height;
  jet.position.y=object.position.y+height/2;
  for(let i=0;i<object.count;i++){
    // Ballistic flight from the outlet to ground level, in metres.
    const speed=8.6+1.9*(i%7)/6;
    const duration=(speed+Math.sqrt(speed*speed+19.62*(object.position.y-.06)))/9.81;
    const t=(time+i*.618)%duration;
    const angle=i*2.4,spread=(.18+.52*(i%9)/8)*t;
    const radius=.026+.019*(i%4);
    matrix.makeScale(radius,radius*(1+.36*Math.abs(speed-9.81*t)),radius);
    matrix.setPosition(Math.cos(angle)*spread,t*(speed-4.905*t),Math.sin(angle)*spread);
    object.setMatrixAt(i,matrix);
  }
  object.instanceMatrix.needsUpdate=true;
}

export function animateSpray(effect,time){
  if(effect.jet)return animateFountain(effect,time);
  const {object,length,rise,y,nx,nz,matrix}=effect;
  for(let i=0;i<object.count;i++){
    const t=(time*(1.2+.09*(i%4))+i*.618)%1;
    const spread=t*t*.22,side=Math.sin(i*14+time*3)*spread;
    const distance=length*t+Math.cos(i*7)*spread;
    const height=rise*t-(rise+y-.055)*t*t+.42*t*(1-t)*Math.sin(i*13);
    const r=.018+.021*t;
    matrix.makeScale(r,r*(1+2*t),r);
    matrix.setPosition(nx*distance+nz*side,height,nz*distance-nx*side);
    object.setMatrixAt(i,matrix);
  }
  object.instanceMatrix.needsUpdate=true;
}

export function addHydrant(world,group,effects,decor,x,z){
  const m=world.materials;
  m.hydrant??=new THREE.MeshStandardMaterial({color:0xbc261a,metalness:.38,roughness:.54});
  world.pipeCylinder??=new THREE.CylinderGeometry(1,1,1,16);
  world.sideOutlet??=new THREE.CylinderGeometry(1,1,1,16).rotateZ(Math.PI/2);
  const ring=(y,r,h,mat)=>decor(world.pipeCylinder,mat,x,y,z,r,h,r);
  ring(.09,.31,.16,m.dark);
  ring(.19,.27,.08,m.hydrant);
  ring(.66,.19,.89,m.hydrant);
  ring(.33,.22,.06,m.steel);
  ring(1.04,.25,.075,m.hydrant);
  decor(world.sphere,m.hydrant,x,1.08,z,.235,.175,.235);
  ring(1.25,.145,.1,m.steel);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    decor(world.pipeCylinder,m.steel,x+.23*Math.cos(a),.245,z+.23*Math.sin(a),.025,.04,.025);
  }
  for(const s of [-1,1]){
    decor(world.sideOutlet,m.hydrant,x+s*.25,.79,z,.26,.115,.115);
    decor(world.sideOutlet,m.steel,x+s*.38,.79,z,.07,.14,.14);
    decor(world.sideOutlet,m.dark,x+s*.42,.79,z,.025,.099,.099);
    decor(world.box,m.steel,x+s*.46,.79,z,.09,.09,.09);
  }
  world.hydrantJet??=new THREE.CylinderGeometry(.18,.095,1,10,1,true);
  const jet=new THREE.Mesh(world.hydrantJet,m.waterSpray);
  const object=new THREE.InstancedMesh(world.sphere,m.waterSpray,64);
  object.position.set(x,1.29,z);
  object.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,2,0),4.2);
  jet.position.copy(object.position);
  group.add(jet,object);
  const fountain={kind:'water',object,jet,matrix:new THREE.Matrix4()};
  effects.push(fountain);
  animateFountain(fountain,world.time||0);
  decor(world.sphere,m.vehicleGlass,x,.045,z,1.64,.023,1.48);
}

export function addWallLeak(world,group,effects,decor,walls,decoration){
  const m=world.materials;
  for(const b of walls){
    if(b.ramp||b.bottom>.1||b.top<3||b.w<3||b.d<2)continue;
    for(const s of [-1,1]){
      const z=b.z+s*b.d/2,x=b.x+b.w/2-.32;
      if(!decoration.some(p=>p.mat===m.glass&&p.geometry===world.box&&Math.abs(p.z-z)<.09&&Math.abs(p.x-b.x)<b.w/2&&p.y<b.top))continue;
      if(decoration.some(p=>p.mat===m.glass&&Math.abs(p.z-z)<.1&&Math.abs(p.x-x)<p.w/2+.13&&p.y<3))continue;
      if(walls.some(w=>w!==b&&w.bottom<3&&Math.abs(x-w.x)<w.w/2+.4&&Math.abs(z+s*1.1-w.z)<w.d/2+1.1))continue;
      // A continuous pipe emerges from the masonry and bends into a torn outlet.
      const V=THREE.Vector3;
      if(!world.wallElbow){
        const curve=new THREE.CatmullRomCurve3([
          new V(0,2.74,-.08),new V(0,2.74,.18),new V(0,2.69,.31),
          new V(0,2.55,.36),new V(0,1.82,.36),new V(0,1.64,.41),
          new V(0,1.54,.55),new V(0,1.5,.70)
        ]);
        world.wallElbow=new THREE.TubeGeometry(curve,32,.095,16,false);
        const p=world.wallElbow.attributes.position;
        for(let j=0;j<=16;j++){
          const k=p.count-17+j;
          p.setZ(k,p.getZ(k)+.026*Math.sin(j*Math.PI*5/8));
        }
        world.wallElbow.computeVertexNormals();
        world.wallFlange=new THREE.CylinderGeometry(1,1,1,16).rotateX(Math.PI/2);
      }
      m.weatheredPipe??=new THREE.MeshStandardMaterial({color:0x70817e,metalness:.56,roughness:.58,side:THREE.DoubleSide});
      const elbow=new THREE.Mesh(world.wallElbow,m.weatheredPipe);
      elbow.position.set(x,0,z);elbow.rotation.y=s<0?Math.PI:0;group.add(elbow);
      decor(world.wallFlange,m.scorch,x,2.74,z+s*.015,.275,.275,.055);
      decor(world.wallFlange,m.dark,x,2.74,z+s*.06,.21,.21,.08);
      for(let j=0;j<6;j++){
        const a=j*Math.PI/3;
        decor(world.wallFlange,m.steel,x+.163*Math.cos(a),2.74+.163*Math.sin(a),z+s*.111,.025,.025,.033);
      }
      world.pipeCylinder??=new THREE.CylinderGeometry(1,1,1,16);
      for(const y of [1.89,2.43]){
        decor(world.pipeCylinder,m.dark,x,y,z+s*.36,.116,.085,.116);
        decor(world.box,m.trim,x,y,z+s*.16,.11,.065,.32);
        decor(world.box,m.dark,x,y,z+s*.035,.28,.15,.075);
      }
      decor(world.wallFlange,m.dark,x,1.515,z+s*.64,.087,.087,.016);
      spray(world,group,effects,decor,x,1.5,z+s*.68,0,s);
      return true;
    }
  }
  return false;
}
