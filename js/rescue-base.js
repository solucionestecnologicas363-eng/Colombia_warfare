import * as THREE from '../vendor/three/three.module.min.js';

export const captiveSeats=[-2.5,-1.5,-.5,.5,1.5,2.5];

// Kneeling civilians. Forearms converge behind the back at the wrist restraints.
export function addCaptives(world,group){
  const m=world.materials;
  const shirts=[m.vehicleGreen,m.brick,m.white,m.vehicleBrown,m.blue,m.trim];
  for(const [i,x] of captiveSeats.entries()){
    const shirt=shirts[i],hair=i%2?m.bark:m.dark,h=1+(i%3-1)*.055;
    const part=(mat,dx,y,z,w,height,d)=>world.mesh(group,mat,x+dx,y*h,z,w,height*h,d);
    const limb=(mat,a,b,width)=>{
      const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b);
      const mid=start.clone().lerp(end,.5),axis=end.sub(start);
      axis.y*=h;
      const mesh=part(mat,mid.x,mid.y,mid.z,width,axis.length()/h+.035,width);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
    };
    part(m.dark,0,.4,-.05,.37,.2,.26);
    part(shirt,0,.69,.015,.41,.49,.265).rotation.x=.18;
    part(m.skin,0,.95,.065,.15,.15,.15);
    const head=new THREE.Mesh(world.sphere,m.skin);
    head.position.set(x,1.115*h,.115);head.scale.set(.14,.18*h,.15);group.add(head);
    part(hair,0,1.23,.09,.26,.12,.27).rotation.x=.21;
    part(hair,0,1.13,-.005,.235,i%3===0?.28:.17,.11);
    part(m.skin,0,1.075,.26,.046,.06,.04);
    for(const s of [-1,1]){
      part(m.dark,s*.06,1.12,.25,.038,.014,.018);
      part(m.skin,s*.137,1.09,.09,.035,.07,.05);
      limb(m.dark,[s*.105,.4,-.035],[s*.14,.125,.26],.17);
      part(m.dark,s*.14,.1,-.005,.16,.17,.59);
      part(m.bark,s*.14,.095,-.355,.17,.18,.18);
      limb(shirt,[s*.217,.86,.045],[s*.26,.61,-.14],.135);
      limb(m.skin,[s*.26,.61,-.14],[s*.05,.5,-.255],.093);
      part(m.skin,s*.047,.465,-.265,.086,.12,.09);
    }
    for(const y of [.51,.55])part(m.marking,0,y,-.255,.23,.026,.135);
    part(m.bark,0,.47,-.33,.035,.15,.034).rotation.z=.32;
  }
}

export function addCheckpoint(world,group,solid,half){
  const m=world.materials;
  const part=(...args)=>world.mesh(group,...args);
  for(const side of [-1,1]){
    const x=side*7;
    // Guard booths with armoured lower walls, viewing slots and striped barriers.
    solid(m.vehicleGreen,x,1,half-1.7,3,2,2.6);
    solid(m.trim,x,2.54,half-1.7,3.4,.2,3);
    part(m.vehicleGlass,x,2.21,half-.44,2.78,.42,.07);
    for(const dx of [-1.44,0,1.44])part(m.steel,x+dx,2.2,half-.39,.095,.5,.09);
    solid(m.trim,x,.45,half+1.35,3.6,.9,.64);
    for(let j=-3;j<=3;j++)part(j%2?m.marking:m.dark,x+j*.45,.48,half+1.68,.29,.69,.04).rotation.z=-.35;
    // Logistics area behind the sentries.
    for(const z of [-6,4]){
      solid(m.vehicleGreen,side*10,1.15,z,2.8,2.3,5);
      for(let j=-5;j<=5;j++)part(m.trim,side*8.57,1.15,z+j*.44,.07,2.25,.11);
      part(m.steel,side*10,1.15,z+2.52,.09,2.2,.05);
    }
    for(const dx of [-1,0,1])solid(m.crate,side*5+dx,.48,-9, .95,.96,1);
  }
  part(m.dark,0,2.91,half,3.45,.8,.25);
  for(const s of [-1,1])part(m.marking,s*.82,2.91,half+.14,1.18,.13,.04);
  part(m.hostile,0,2.91,half+.14,.38,.38,.04).rotation.z=Math.PI/4;
  solid(m.vehicleGreen,0,1.25,-3.6,7,2.5,.25);
  for(const x of [-3.35,3.35])solid(m.steel,x,1.43,.96,.16,2.86,.16);
  solid(m.vehicleGreen,0,2.86,-1.25,7.2,.16,5);
}

// One clockwise circuit, with a guard starting at each corner.
export const perimeterRoute=[[-16,16.45],[16,16.45],[16,-16],[-16,-16]];

const searchAngle=.225;
const lensOffset=.62;

export function mountSearchlights(world,base,half){
  const m=world.materials;
  // The radial lens fades into a small halo. Depth testing keeps it behind cover.
  world.lensGeometry??=new THREE.PlaneGeometry(2.1,2.1);
  m.searchLens??=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec2 vUv;
      void main(){
        float r=length(vUv-.5)*2.0;
        float lens=1.0-smoothstep(.405,.435,r);
        float halo=.32*pow(max(1.0-r,0.0),2.0);
        vec3 tint=mix(vec3(1.0,.81,.53),vec3(1.0,.98,.88),1.0-smoothstep(.08,.45,r));
        gl_FragColor=vec4(tint,max(lens,halo));
      }`
  });
  // Fade along the cone and at grazing angles instead of drawing a solid rim.
  m.searchBeam??=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.BackSide,blending:THREE.AdditiveBlending,
    vertexShader:`varying float fade;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.0);
        float facing=abs(dot(normalize(normalMatrix*normal),normalize(view.xyz)));
        fade=uv.y*smoothstep(0.0,.45,facing);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`varying float fade;
      void main(){gl_FragColor=vec4(1.0,.92,.73,.105*fade);}`
  });
  world.beamGeometry??=new THREE.CylinderGeometry(.055,1,1,24,8,true).rotateX(-Math.PI/2).translate(0,0,.5);
  return [-1,1].map((side,index)=>{
    const head=new THREE.Group();
    head.position.set(side*(half-1.5),6.95,-half+3.6);
    base.add(head);
    world.mesh(base,m.steel,head.position.x,6.32,head.position.z,.31,1,.31);
    const barrel=new THREE.Mesh(world.cylinder,m.dark);
    barrel.rotation.x=Math.PI/2;barrel.scale.set(.67,1.1,.67);head.add(barrel);
    const lens=new THREE.Mesh(world.lensGeometry,m.searchLens);
    lens.position.z=lensOffset;head.add(lens);
    const light=new THREE.SpotLight(0xfff0d6,55,75,searchAngle,.96,1.35);
    light.position.z=lensOffset;light.target.position.z=2;
    const beam=new THREE.Mesh(world.beamGeometry,m.searchBeam);
    beam.position.z=lensOffset;head.add(light,light.target,beam);
    light.visible=beam.visible=lens.visible=false;
    return {head,light,beam,lens,index,origin:head.position.clone().add(base.position),aim:new THREE.Vector3(),ray:new THREE.Raycaster()};
  });
}

export function updateSearchlights(world,night){
  const fort=world.mission;
  if(!fort?.searchlights||fort.done)return;
  const p=world.camera.position,center=fort.group.position;
  for(const lamp of fort.searchlights){
    const {head,light,beam,lens,index,origin,aim,ray}=lamp;
    const active=night&&world.bots.some(b=>b.post&&b.guardIndex===index&&b.health>0);
    light.visible=beam.visible=lens.visible=active;
    if(!active)continue;
    const sweep=world.time*.46+index*Math.PI;
    if(world.localAlive&&origin.distanceToSquared(p)<70*70)aim.copy(p).addScaledVector(THREE.Object3D.DEFAULT_UP,-.65);
    else aim.set(center.x+Math.sin(sweep)*22,0,center.z+12+Math.cos(sweep)*9);
    head.lookAt(aim);
    if(world.time<(lamp.nextCheck||0))continue;
    lamp.nextCheck=world.time+.1;
    ray.set(origin,ray.ray.direction.subVectors(aim,origin).normalize());
    ray.far=origin.distanceTo(aim);
    const walls=world.nearbyWalls(Math.min(origin.x,aim.x),Math.min(origin.z,aim.z),Math.max(origin.x,aim.x),Math.max(origin.z,aim.z));
    const hit=ray.intersectObjects(walls.map(w=>w.mesh),false)[0];
    const length=Math.max(.1,(hit?.distance??ray.far)-lensOffset);
    const radius=length*Math.tan(searchAngle);
    beam.scale.set(radius,radius,length);
    // Limit near-field glare while retaining a readable sweep across the yard.
    light.intensity=Math.min(175,1.85*Math.pow(length,light.decay));
    light.distance=hit?length+2:Math.min(75,length+18);
    if(!hit&&world.localAlive&&ray.far<70&&aim.y>0){
      for(const b of world.bots)if(b.post){b.contactAt=world.time;b.lastSeen.copy(p)}
    }
  }
}
