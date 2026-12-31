import * as THREE from '../vendor/three/three.module.min.js';

// A separate seed keeps texture generation independent of the shared map.
const unit=n=>Math.max(0,Math.min(1,n));
function fireMap(smoke){
  let seed=1831;
  const grid=Float32Array.from({length:4096},()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296));
  const sample=(x,y)=>grid[(x&63)+64*(y&63)];
  const noise=(x,y)=>{
    const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b;
    return (sample(a,b)*(1-u)+sample(a+1,b)*u)*(1-v)+(sample(a,b+1)*(1-u)+sample(a+1,b+1)*u)*v;
  };
  const size=128,data=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=i/size,y=j/size,k=(j*size+i)*4;
    const n=noise(x*5,y*4)*.52+noise(x*12,y*9)*.28+noise(x*27,y*23)*.15+noise(x*60,y*47)*.05;
    if(smoke){
      const density=unit(1-Math.hypot(x-.5,y-.5)*2.65+(n-.5)*1.45);
      const shade=26+65*n+18*y;
      data.set([shade+4,shade,shade-2,235*unit(density*1.7)*unit((n-.14)*2)],k);
    }else{
      const bend=(noise(y*5,8)-.5)*y*.42;
      const edge=Math.abs(x-.5+bend+(n-.5)*.22);
      const heat=unit(1-edge*2.6-y*.93+(n-.48)*1.25);
      const fade=unit(y*18)*unit((1-y)*6)*unit(Math.min(x,1-x)*10);
      data.set([Math.round(255*Math.sqrt(n)),48+207*unit(heat*1.34),8+171*heat**3,255*fade*unit(heat*3.4)],k);
    }
  }
  const map=new THREE.DataTexture(data,size,size);
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Distort the flame from the base up. The red channel carries a repeating
// noise field alongside the flame mask, so all fires use the same sampler.
function animateSheet(material,clock){
  material.onBeforeCompile=shader=>{
    shader.uniforms.fireTime=clock;
    shader.vertexShader='varying float fireSeed;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      fireSeed = dot(modelMatrix[3].xz, vec2(0.73, 1.19));
    `);
    shader.fragmentShader='uniform float fireTime; varying float fireSeed;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 uvFire = vMapUv;
      float t = fireTime + fireSeed;
      float swirl = texture2D(map, abs(2.0*fract(uvFire * vec2(0.31,0.38) + vec2(fireSeed, -t*0.36))-1.0)).r;
      float gust = sin(t*2.1 - uvFire.y*4.0) + 0.45*sin(t*4.7 - uvFire.y*8.0);
      uvFire.x += uvFire.y * (0.11*gust + 0.32*(swirl-0.5));
      uvFire.y *= 1.0 + 0.32*(swirl-0.5);
      vec4 fire = texture2D(map, uvFire);
      fire.r = 1.0;
      fire.a *= smoothstep(0.0,0.09,min(vMapUv.x,1.0-vMapUv.x)) * (1.0-smoothstep(0.83,1.0,vMapUv.y));
      diffuseColor *= fire;
    `);
  };
}

function prepareSheets(world){
  const m=world.materials;
  if(!m.flameSheet){
    const flame=fireMap(false),soot=fireMap(true);
    world.textures.push(flame,soot);
    m.flameSheet=new THREE.SpriteMaterial({map:flame,depthWrite:false});
    world.fireClock={value:0};
    animateSheet(m.flameSheet,world.fireClock);
    m.sootCloud=new THREE.SpriteMaterial({map:soot,depthWrite:false});
  }
}

export function addFire(world,group,effects,x,y,z,large,face=null){
  prepareSheets(world);
  const m=world.materials;
  const count=large?6:3;
  for(let i=0;i<count;i++){
    const object=new THREE.Sprite(m.flameSheet);
    object.center.set(.5,0);
    const offset=(i-1)*.29;
    const fx=x+(face?face.nz*offset:Math.sin(i*4)*(large ? .52 : .23));
    const fz=z+(face?face.nx*offset:Math.cos(i*4)*(large ? .43 : .18));
    object.position.set(fx,y,fz);
    group.add(object);
    effects.push({object,x:fx,y,z:fz,phase:i/count+x*.17+z*.31,kind:'flame',size:(face?1.65:large?2.25:.85)*(1-i*.065)});
  }
  if(!large)return;
  for(let i=0;i<8;i++){
    const object=new THREE.Sprite(m.sootCloud);
    object.position.set(x,y+1,z);
    group.add(object);
    effects.push({object,x,y:y+1,z,phase:i/8,kind:'soot'});
  }
}

export function animateFire({object,x,y,z,phase,kind,size},time){
  if(kind==='soot'){
    const age=(time*.17+phase)%1;
    const width=(2.1+age*5.8)*Math.min(1,age*15,(1-age)*5);
    object.position.set(x+age*age*5+Math.sin(phase*31+time)*age,y+age*13,z+age*1.5+Math.sin(phase*42)*age);
    object.scale.set(width,width*1.18,1);
  }else{
    const wave=time*(7.4+Math.sin(phase)*1.2)+phase*29;
    const h=size*(1+.18*Math.sin(wave)+.12*Math.sin(wave*1.73));
    object.position.set(x+size*(.04*Math.sin(wave*.7)+.025*Math.sin(time*2)),y,z);
    object.scale.set(size*(.62+.09*Math.cos(wave)),h,1);
  }
}

// Pick an upper window on a real exterior wall without consuming map RNG.
export function igniteWindow(world,group,effects,decoration,walls,seed,decor){
  const choice=(seed>>>0)%100;
  if(choice>=80)return;
  const m=world.materials;
  const panes=decoration.filter(p=>p.mat===m.glass&&p.geometry===world.box&&p.y>2.8&&p.y<14);
  for(let i=0;i<panes.length;i++){
    const pane=panes[((seed>>>8)+i)%panes.length];
    const {x,y,z,w,h,d}=pane,side=w<d;
    const wall=walls.find(b=>!b.ramp&&b.bottom<y-h/2&&b.top>y+h/2&&
      (side?Math.abs(Math.abs(x-b.x)-b.w/2)<.09&&Math.abs(z-b.z)<b.d/2:
            Math.abs(Math.abs(z-b.z)-b.d/2)<.09&&Math.abs(x-b.x)<b.w/2));
    if(!wall)continue;
    const nx=side?Math.sign(x-wall.x):0,nz=side?0:Math.sign(z-wall.z);
    if(choice>=48){
      pane.mat=m.dark;
      addShort(world,group,effects,x+nx*.17,y+h*.33,z+nz*.17,seed,nz,-nx);
      return true;
    }
    m.emberWindow??=new THREE.MeshBasicMaterial({color:0xc44713});
    pane.mat=m.emberWindow;
    // Charred lintel, broken mullion and streaks of soot above the opening.
    const strip=(a,b,width,height,depth)=>decor(world.box,m.scorch,
      x+nx*depth+nz*a,y+b,z+nz*depth+nx*a,side ? .05 : width,height,side?width:.05);
    strip(0,h*.5,Math.max(w,d)+.15,.12,.065);
    strip(-.16,-.12,.075,h*.74,.065);
    for(let j=-2;j<=2;j++){
      const length=.32+.68*(1-Math.abs(j)/2)+.16*Math.sin(j*4+seed%13);
      strip(j*.19,(h+length)/2,.2,length,.035);
    }
    addFire(world,group,effects,x+nx*.25,y-h*.45,z+nz*.25,false,{nx,nz});
    return true;
  }
  return false;
}

// One instanced mesh per fault for the arc, its branches and falling sparks.
export function addShort(world,group,effects,x,y,z,seed,dx,dz,lamp=null,source=lamp?'lamp':'window'){
  prepareSheets(world);
  const m=world.materials;
  m.arc??=new THREE.MeshBasicMaterial({toneMapped:false});
  if(!m.arcHalo){
    const pixels=new Uint8Array(64*64*4);
    for(let j=0;j<64;j++)for(let i=0;i<64;i++){
      const r=Math.hypot(i-31.5,j-31.5)/32;
      pixels.set([128,187,255,215*Math.max(0,1-r)**2],4*(j*64+i));
    }
    const map=new THREE.DataTexture(pixels,64,64);
    map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
    world.textures.push(map);
    m.arcHalo=new THREE.SpriteMaterial({map,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true});
  }
  const object=new THREE.Group();
  object.position.set(x,y,z);
  object.rotation.y=Math.atan2(-dz,dx);
  const size=source==='car' ? .76 : lamp ? .86 : 1;
  object.scale.setScalar(size);
  const halo=new THREE.Sprite(m.arcHalo);
  halo.position.set(0,-.21,.08);object.add(halo);
  // Both exposed wire ends stay attached even between discharges.
  const leads=new THREE.InstancedMesh(world.box,m.dark,4);
  leads.position.copy(object.position);leads.rotation.copy(object.rotation);leads.scale.copy(object.scale);
  const points=lamp?[[0,0,0],[-.24,0,.055],[.24,-.47,.055],[.16,-.17,0],[0,0,0]]:
    [[-.24,0,-.22],[-.24,0,.055],[.24,-.47,.055],[.31,-.33,.04],[.31,-.33,-.22]];
  const wire=new THREE.Object3D();
  let index=0;
  for(const [start,end] of [[0,1],[2,3],[3,4]]){
    const a=new THREE.Vector3(...points[start]),b=new THREE.Vector3(...points[end]);
    wire.position.lerpVectors(a,b,.5);wire.scale.set(.032,a.distanceTo(b),.032);
    wire.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),b.sub(a).normalize());
    wire.updateMatrix();leads.setMatrixAt(index++,wire.matrix);
  }
  wire.position.set(.24,-.47,.055);wire.scale.setScalar(.056);wire.updateMatrix();leads.setMatrixAt(index,wire.matrix);
  group.add(leads);
  const bolts=new THREE.InstancedMesh(world.box,m.arc,25);
  bolts.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,-1,0),3);
  for(let i=0;i<25;i++)bolts.setColorAt(i,new THREE.Color(i<9?0xe3fbff:i<14?0x639aff:i%2?0xffb453:0xffebac));
  object.add(bolts);
  const smoke=new THREE.Sprite(m.sootCloud);
  object.add(smoke);
  group.add(object);
  const effect={kind:'short',object,bolts,smoke,lamp,halo,phase:(seed>>>0)%997/137,period:4+(seed>>>9)%35/10,matrix:new THREE.Matrix4()};
  effects.push(effect);
  animateShort(effect,world.time||0,world.reducedMotion);
}

export function animateShort(effect,time,reduced){
  const {object,bolts,smoke,lamp,halo,phase,period,matrix}=effect;
  const age=(time+phase)%period;
  const live=age<(reduced ? .18 : .38);
  const energy=reduced ? .4 : .7+.3*Math.sin(age*19+phase);
  halo.visible=live;
  halo.scale.setScalar(1.35*energy);
  if(lamp){
    lamp.faultLevel=live?(reduced ? .7 : .08+.28*(1-energy)):1;
    lamp.sparkLevel=live?energy:0;
  }
  object.visible=age<2.9;
  if(!object.visible)return;
  const t=age/2.9;
  smoke.position.set(.42*t+.08*Math.sin(time*4),1.6*t,.16+t*.3);
  smoke.scale.setScalar((.38+t*.95)*Math.min(1,t*12,(1-t)*4));
  bolts.visible=age<.94;
  if(!bolts.visible)return;
  let count=0;
  const segment=(x,y,z,a,b,c,width)=>{
    const length=Math.hypot(a,b,c);
    matrix.makeRotationFromEuler(arcRotation.set(Math.atan2(c,Math.hypot(a,b)),0,Math.atan2(-a,b),'ZXY'));
    matrix.scale(arcScale.set(width,length,width));
    matrix.setPosition(x+a/2,y+b/2,z+c/2);
    bolts.setMatrixAt(count++,matrix);
  };
  const frame=reduced?phase:Math.floor((time+phase)*18);
  for(const steps of [9,5]){
    let x=steps===9?-.24:0,y=steps===9?0:-.21;
    for(let i=1;i<=steps;i++){
      const u=i/steps;
      const endX=(steps===9?-.24+.48*u:-.32*u)+Math.sin(frame*3+i*17)*.105*Math.sin(Math.PI*u);
      const endY=steps===9?-.47*u:-.21-.21*u;
      const depth=.055+.085*Math.sin(Math.PI*(i-1)/steps);
      segment(x,y,depth,endX-x,endY-y,.055+.085*Math.sin(Math.PI*u)-depth,live?energy*(steps===9 ? .036 : .021):0);
      x=endX;y=endY;
    }
  }
  for(let i=0;i<11;i++){
    const dt=age-i*.022,angle=i*2.4+phase,speed=.52+i*.094;
    const vx=Math.cos(angle)*speed,vy=.4+Math.sin(i*13)*1.25,vz=.3+Math.abs(Math.sin(angle))*.85;
    const height=-.21+vy*dt-4.905*dt*dt;
    const aboveGround=object.position.y+object.scale.y*height>.11;
    segment(vx*dt,height,.12+vz*dt,vx*.028,(vy-9.81*dt)*.028,vz*.028,
      dt>0&&dt<.7&&aboveGround ? .022*(1-dt):0);
  }
  bolts.instanceMatrix.needsUpdate=true;
}
const arcRotation=new THREE.Euler(),arcScale=new THREE.Vector3();
