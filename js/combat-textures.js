import * as THREE from '../vendor/three/three.module.min.js';

// Seamless woven cloth. Overlapping clusters of small squares break up the
// silhouette at two distances. The same pattern is used on sleeves and uniforms.
const fabrics=new Map();
export function combatTexture(camo=false){
  if(!fabrics.has(camo))fabrics.set(camo,makeFabric(camo));
  return fabrics.get(camo).clone();
}
function makeFabric(camo){
  const size=256,pixels=new Uint8Array(size*size*4);
  let seed=8129;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const palette=[[80,94,54],[42,59,34],[123,125,74],[60,74,40],[96,72,46],[29,39,24],[168,152,100]];
  const cells=new Uint8Array(64*64);
  if(camo){
    for(const [count,radius] of [[95,6],[210,3],[400,1]]){
      for(let i=0;i<count;i++){
        const x=rand()*64,y=rand()*64,shade=[1,1,2,2,3,3,4,5,6][Math.floor(rand()*9)];
        for(let k=0;k<radius*radius*3;k++){
          const dx=(rand()-rand())*radius*1.7,dy=(rand()-rand())*radius+dx*.34;
          cells[(Math.floor(y+dy)&63)*64+(Math.floor(x+dx)&63)]=shade;
        }
      }
    }
  }
  const noise=Array.from({length:3},(_,i)=>Float32Array.from({length:(8<<i)**2},rand));
  function grain(x,y,i){
    const n=8<<i,u=x*n/size,v=y*n/size,a=u%1,b=v%1;
    const at=(dx,dy)=>noise[i][((Math.floor(v)+dy)%n)*n+(Math.floor(u)+dx)%n];
    return ((1-a)*at(0,0)+a*at(1,0))*(1-b)+((1-a)*at(0,1)+a*at(1,1))*b;
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const k=(y*size+x)*4;
    const weave=((x+y)%2?1:-1)*.055+(rand()-.5)*.15;
    if(camo){
      const color=palette[cells[(y>>2)*64+(x>>2)]];
      for(let c=0;c<3;c++)pixels[k+c]=color[c]*(1+weave);
    }else{
      const value=Math.min(255,199+weave*160+grain(x,y,0)*45+grain(x,y,2)*36);
      const stain=Math.max(0,.48-grain(x,y,1)-.28*grain(x,y,2));
      pixels[k]=value-stain*120;pixels[k+1]=value-stain*290;pixels[k+2]=value-stain*260;
    }
    pixels[k+3]=255;
  }
  const map=new THREE.DataTexture(pixels,size,size);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}
