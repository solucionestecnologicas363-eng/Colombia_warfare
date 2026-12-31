import * as THREE from '../vendor/three/three.module.min.js';

// Project each face in vehicle space. U runs from the engine to the trunk
// on the doors and roof, independent of the extruded model's original UVs.
export function wreckGeometry(source){
  const geometry=source.clone();
  const {position:p,normal:n,uv}=geometry.attributes;
  for(let i=0;i<p.count;i++){
    const end=Math.abs(n.getZ(i))>.7,roof=Math.abs(n.getY(i))>.7;
    const u=end?(p.getZ(i)<0 ? .08 : .82)+p.getX(i)*.08:(p.getZ(i)+1.95)/3.9;
    const v=roof?(p.getX(i)+.95)/1.9:(p.getY(i)-.2)/1.8;
    uv.setXY(i,u,v);
  }
  return geometry;
}

const clamp=v=>Math.min(1,Math.max(0,v));
function texture(world,data,w,h,color=true){
  const map=new THREE.DataTexture(data,w,h);
  if(color)map.colorSpace=THREE.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  world.textures.push(map);
  return map;
}

export function prepareWrecks(world){
  const m=world.materials;
  if(m.wreckPaint)return;
  const w=256,h=128;
  let seed=97;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const grid=Float32Array.from({length:16384},random);
  const sample=(x,y)=>grid[(x&127)+128*(y&127)];
  const noise=(x,y)=>{
    const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b;
    return (sample(a,b)*(1-u)+sample(a+1,b)*u)*(1-v)+(sample(a,b+1)*(1-u)+sample(a+1,b+1)*u)*v;
  };
  const paints=[[192,39,32],[35,108,173],[216,219,207]];
  const colors=paints.map(()=>new Uint8ClampedArray(w*h*4));
  const surface=new Uint8ClampedArray(w*h*4),glass=new Uint8ClampedArray(w*h*4);
  const cracks=Array.from({length:22},()=>[random(),random()]);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/h,i=(y*w+x)*4;
    const grain=random(),streak=noise(u*83,v*4);
    const field=.46*noise(u*8,v*4)+.27*noise(u*21,v*11)+.17*noise(u*56,v*28)+.1*grain;
    const heat=.94-.77*u+1.6*(field-.5)+.19*(streak-.5);
    const chip=grain>.96||Math.abs(heat-.48)<.045;
    const bare=chip||heat>.48,soot=clamp((heat-.59)*2.8);
    const ash=25+grain*28+streak*14;
    const metal=chip?190:100+field*60;
    for(let j=0;j<colors.length;j++){
      for(let c=0;c<3;c++){
        const base=bare?metal+c*5:paints[j][c]*(.54+field*.54+grain*.18);
        colors[j][i+c]=base*(1-soot)+ash*soot;
      }
      colors[j][i+3]=255;
    }
    surface[i]=chip?90:130+field*60;
    surface[i+1]=soot>.5?244:bare?140:94;
    surface[i+2]=soot>.5?10:bare?218:78;
    surface[i+3]=255;
    let first=Infinity,second=Infinity;
    for(let point=0;point<cracks.length;point++){
      const a=cracks[point][0],b=cracks[point][1];
      const distance=4*(u-a)**2+(v-b)**2;
      if(distance<first){second=first;first=distance}
      else if(distance<second)second=distance;
    }
    const fracture=second-first<.0025&&field>.38;
    const tint=fracture?144:18+34*field+v*28;
    glass[i]=tint+105*soot;glass[i+1]=tint+9+21*soot;glass[i+2]=tint+17;glass[i+3]=255;
  }
  const relief=texture(world,new Uint8Array(surface.buffer),w,h,false);
  m.wreckPaint=colors.map(data=>new THREE.MeshStandardMaterial({
    map:texture(world,new Uint8Array(data.buffer),w,h),roughnessMap:relief,
    metalnessMap:relief,metalness:1,bumpMap:relief,bumpScale:.012
  }));
  m.wreckGlass=new THREE.MeshStandardMaterial({map:texture(world,new Uint8Array(glass.buffer),w,h),roughness:.42,metalness:.32});
}
