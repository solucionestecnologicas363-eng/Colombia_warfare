import {prepareTambo,tamboSector} from './tambo.js';
import * as THREE from '../vendor/three/three.module.min.js';
import {batchStaticBoxes} from './world-batching.js';

const menus={
  tambo:['EMPANADAS','HELADO DE PAILA','HERVIDOS','AREPAS','PANELA','MERCADO CAMPESINO'],
  bogota:['OBLEAS','CANELAZO','CHOCOLATE','AREPAS','MAZORCAS','PLAZA DE BOLÍVAR'],
  medellin:['AREPA PAISA','BUÑUELOS','MAZAMORRA','CHORIZOS','CAFÉ','FERIA DE LAS FLORES']
};
export const plazaMaps=Object.keys(menus);

function board(world,title,color){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=104;
  const c=canvas.getContext('2d');
  c.fillStyle=color;c.fillRect(0,0,512,104);
  c.strokeStyle='#ffe4a2';c.lineWidth=4;c.strokeRect(6,6,500,92);
  c.fillStyle='#fff9de';c.font='900 57px sans-serif';c.textAlign='center';c.fillText(title,256,73,474);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;world.textures.push(map);
  return new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide});
}

export function preparePlaza(world){
  const {map,materials:m}=world;
  if(!menus[map])return;
  const paisa=map==='medellin';
  menus[map].forEach((title,i)=>m['menu'+i]=board(world,title,['#9c341d','#185349','#284572'][i%3]));
  for(const [key,color] of Object.entries({linen:0xffedc7,coffeeSkin:0x9a5938,caramel:0xd99358,
    jade:0x138059,flame:0xcd3426,orchid:0xb34591,sun:0xffbe2e,slate:0x343d4e,skyGlass:0x21495b}))
    m[key]=new THREE.MeshLambertMaterial({color});
  if(map==='tambo'){
    prepareTambo(world,board);
    m.fibres=board(world,'ARTESANÍAS · FIQUE','#704024');
    return;
  }
  m.station=board(world,paisa?'PARQUE BERRÍO':'METRO · BOGOTÁ',paisa?'#006343':'#922321');
  const accent=paisa?m.jade:m.flame;
  function vehicle(x,cable){
    const group=new THREE.Group();
    const part=(mat,dx,y,z,w,h,d)=>{
      const mesh=new THREE.Mesh(world.box,mat);
      mesh.scale.set(w,h,d);mesh.position.set(dx,y,z);group.add(mesh);
    };
    if(cable){
      part(m.jade,0,0,0,2.4,2.2,2.38);
      part(m.skyGlass,0,.27,0,2.44,1.16,2.42);
      part(m.linen,0,1.16,0,2.63,.21,2.61);
      part(m.steel,0,1.94,0,.11,1.55,.13);
      part(m.dark,0,2.68,0,.26,.19,.84);
      for(const side of [-1,1])part(m.linen,side*1.23,.21,0,.06,1.51,.1);
    }else for(const car of [-1,0,1]){
      const z=car*10.6;
      part(m.linen,0,1.5,z,2.85,2.88,10.35);
      part(accent,0,.56,z,2.92,.75,10.42);
      part(m.slate,0,.06,z,2.58,.36,10);
      part(m.trim,0,3.1,z,1.88,.32,6);
      for(const s of [-1,1]){
        part(m.skyGlass,0,1.98,z+s*5.2,2.67,1.47,.13);
        for(const t of [-1,1])part(m.streetLamp,s*.97,1.01,z+t*5.24,.34,.17,.11);
        for(let k=-3;k<=3;k++){
          const door=Math.abs(k)===2;
          if(door)part(accent,s*1.47,1.61,z+k*1.4,.1,2.47,1.35);
          part(m.skyGlass,s*1.53,1.91,z+k*1.4,.08,1.15,door?.95:1.29);
        }
      }
    }
    group.position.x=x;
    batchStaticBoxes(group,world.box,new Set());
    world.scene.add(group);return group;
  }
  // El viaducto y el cable permanecen visibles al descargar sectores.
  const span=(mat,x,y,w,h,d,pitch=0)=>{
    const mesh=new THREE.Mesh(world.box,mat);
    mesh.position.set(x,y,0);mesh.scale.set(w,h,d);mesh.rotation.x=pitch;
    world.scene.add(mesh);
  };
  span(m.pavement,36,7.9,4.56,.52,612);
  for(const s of [-1,1])span(m.steel,36+s*.86,8.22,.16,.17,612);
  if(paisa)span(m.dark,-36,19.68,.075,.075,614,Math.atan(.065));
  world.metroTrain=vehicle(36,false);
  if(paisa)world.gondolas=Array.from({length:5},()=>vehicle(-36,true));
}

export function moveTransit(world){
  if(!world.metroTrain)return;
  const phase=world.time*.12;
  world.metroTrain.position.set(36,8.38,-36+132*Math.sin(phase));
  for(const [i,car] of (world.gondolas||[]).entries()){
    const z=132*Math.sin(phase*.45+i*Math.PI*.4);
    car.position.set(-36,17-z*.065,z);
  }
}

// Modelo de palomas por instancias. Las alas giran desde el cuerpo al alzar vuelo.
function flock(world,group,random){
  const count=72,parts=6,mesh=new THREE.InstancedMesh(world.sphere,world.materials.pigeons??=new THREE.MeshLambertMaterial(),count*parts);
  const pose=new THREE.Object3D(),color=new THREE.Color();
  const birds=Array.from({length:count},(_,i)=>{
    const a=random(0,Math.PI*2),r=random(2.1,4.55),tone=[0x89949a,0x596774,0xc5c5be,0x626976][i%4];
    [tone,0x335855,0xdb8736,0x434f60,0x434f60,0x353c4a].forEach((v,j)=>mesh.setColorAt(i*parts+j,color.setHex(v)));
    return {x:r*Math.sin(a),z:-36+r*Math.cos(a),a,flight:-10};
  });
  mesh.frustumCulled=false;group.add(mesh);
  let last=-1;
  group.userData.updateBirds=(time,player)=>{
    if(time-last<.04)return;
    last=time;
    for(let i=0;i<count;i++){
      const b=birds[i];
      if(time-b.flight>4.8&&Math.hypot(player.x-b.x,player.z-b.z)<2.75)b.flight=time;
      const t=Math.min(1,(time-b.flight)/4.8),lift=Math.sin(t*Math.PI);
      const a=b.a+.35*Math.sin(time+i),s=Math.sin(a),c=Math.cos(a);
      const x=b.x+lift*Math.sin(a+6*t)*2,z=b.z+lift*Math.cos(a+6*t)*2;
      const y=.22+lift*(2.5+i%4*.43),flap=lift*Math.sin(time*27+i),peck=.05*Math.sin(i+time*4);
      function part(j,side,up,forward,w,h,d,roll=0){
        pose.position.set(x+c*side+s*forward,y+up,z-s*side+c*forward);
        pose.rotation.set(0,a,roll,'YXZ');pose.scale.set(w,h,d);pose.updateMatrix();
        mesh.setMatrixAt(i*parts+j,pose.matrix);
      }
      part(0,0,0,0,.093,.098,.169);
      part(1,0,.1+peck,.125,.064,.083,.064);
      part(2,0,.1+peck,.196,.025,.019,.043);
      for(const side of [-1,1])part(side<0?3:4,side*(.08+.11*lift),.02+.126*flap,-.02,.037+.155*lift,.045,.14,side*flap);
      part(5,0,.014,-.18,.053,.029,.12);
    }
    mesh.instanceMatrix.needsUpdate=true;
  };
  group.userData.updateBirds(0,{x:0,z:0});
}

export function plazaDetails(world,{cx,cz,group,solid,decor,variation:r}){
  const {map,box,sphere,cylinder,materials:m}=world;
  if(!menus[map])return;
  const X=cx*36,Z=cz*36,paisa=map==='medellin',tambo=map==='tambo';
  const block=(mat,...v)=>decor(box,mat,...v);
  const oval=(mat,...v)=>decor(sphere,mat,...v);
  const palette=[m.flame,m.jade,m.sun,m.orchid,m.blue];
  function vendor(x,z,i,flowers=false){
    const shirt=palette[i%5],skin=i%2?m.caramel:m.coffeeSkin;
    for(const s of [-1,1]){
      block(m.slate,x+s*.12,.53,z,.19,.89,.22);
      block(m.dark,x+s*.12,.14,z+.06,.21,.16,.35);
      oval(skin,x+s*.31,1.09,z+.16,.083,.28,.09,0,-.53);
      oval(shirt,x+s*.28,1.34,z,.114,.18,.12);
    }
    decor(cylinder,shirt,x,1.21,z,.305,.65,.3);
    oval(skin,x,1.72,z,.18,.219,.177);
    oval(m.dark,x,1.84,z-.025,.188,.14,.177);
    oval(m.linen,x,1.9,z,.355,.038,.33);
    decor(cylinder,m.linen,x,1.99,z,.187,.17,.187);
    decor(cylinder,m.dark,x,1.94,z,.194,.044,.194);
    if(!flowers){
      block(m.linen,x,1.07,z+.27,.42,.64,.06);
      return;
    }
    oval(m.jade,x,1.65,z-.32,.89,.88,.14);
    for(let j=0;j<54;j++){
      const a=j*2.4,d=.107*Math.sqrt(j);
      oval([m.sun,m.linen,m.orchid,m.flame][Math.floor(d*5)%4],x+d*Math.cos(a),1.65+d*Math.sin(a),z-.45,.124,.124,.09);
    }
  }
  function cart(x,z,i){
    const tint=palette[i%5];
    solid(x,.79,z,2.21,.78,1.04,tint);
    block(m.steel,x,1.21,z,2.39,.11,1.18);
    for(const s of [-1,1]){
      decor(cylinder,m.dark,x+s*.81,.42,z+.54,.38,.15,.38,0,Math.PI/2);
      decor(cylinder,m.steel,x+s*.81,.42,z+.64,.22,.05,.22,0,Math.PI/2);
      block(m.trim,x+s*1.04,1.81,z,.065,1.56,.065);
    }
    for(let k=-4;k<=4;k++)block(k%2?m.linen:tint,x+k*.3,2.58,z,.3,.13,1.68);
    block(m['menu'+i],x,2.28,z+.76,2.6,.51,.08);
    if(i===1||i===2){
      for(const s of [-1,1]){
        decor(cylinder,m.steel,x+s*.49,1.52,z,.36,.5,.36);
        oval(m.trim,x+s*.49,1.8,z,.36,.08,.36);
        oval(m.dark,x+s*.49,1.89,z,.07,.06,.07);
      }
    }else for(let k=-2;k<=2;k++)for(const d of [-1,1])
      oval(i===4?m.sun:m.ochre,x+k*.35,1.34,z+d*.24,.154,i===3?.065:.11,.159);
    vendor(x,z-.89,i);
  }
  if(!cx&&cz===-1){
    const positions=tambo?[[-11,-3],[11,6],[-4,3],[5,5],[-10,6]]:
      paisa?[[-12,1],[12,1],[-5,8],[5,8],[0,-8]]:[[-9,-5],[9,-5],[-8,6],[8,6],[4,-4]];
    positions.forEach(([x,d],i)=>cart(x,Z+d,i));
    for(const side of [-1,1]){
      vendor(side*3.5,Z+10,side+2,paisa);
      if(!paisa)block(m.bark,side*3.5,1.06,Z+10.43,.74,.24,.45);
    }
    if(map==='bogota'){
      flock(world,group,r);
      block(m.menu5,0,6.97,Z-9.32,9.4,1.32,.16);
      for(const x of [-8,8]){
        block(m.dark,x,11.91,Z-9.94,1.58,2.24,.16);
        decor(cylinder,m.ochre,x,11.74,Z-9.75,.62,1.16,.62);
        oval(m.jade,x,14.16,Z-12,1.9,1.6,1.9);
        block(m.ochre,x,16.32,Z-12,.13,1.6,.13);
        block(m.ochre,x,16.48,Z-12,.85,.13,.13);
      }
    }
    if(paisa){
      block(m.menu5,0,4.41,Z-8,9,1.42,.14);
      for(const x of [-4.4,4.4])block(m.jade,x,2.25,Z-8,.16,4.5,.16);
      for(let i=-2;i<=2;i++)vendor(i*2.3,Z-3,2+i,true);
      for(let j=-10;j<=10;j++){
        block(m.dark,j,5+.012*j*j,Z+1,1.04,.034,.034);
        block(palette[(j+10)%5],j,4.79+.012*j*j,Z+1,.63,.4,.04);
      }
    }
  }
  if(tambo&&cx===-1&&cz===-1){
    for(const s of [-1,1]){
      const x=X+s*10;
      solid(x,1.9,Z-9,11,3.8,7,m.ochre);
      for(const t of [-1,1])block(m.tile,x,4.42,Z-9+t*2,12,.22,4.32,0,t*.31);
      block(m.fibres,x,3.16,Z-5.38,8,1.03,.14);
      solid(x,.54,Z-3,9,1.08,1.36,m.crate);
      for(let i=-3;i<=3;i++){
        const px=x+i*1.18;
        decor(cylinder,m.caramel,px,1.39,Z-3,.45,.58,.45,0,Math.PI);
        for(const y of [1.32,1.56])decor(cylinder,palette[(i+3)%5],px,y,Z-3,.46,.09,.46);
        oval(m.dark,px,1.69,Z-3,.36,.034,.36);
      }
      vendor(x,Z-4.37,2);
      for(let i=-2;i<=2;i++)for(let j=0;j<3;j++){
        const px=x+i*2.42,pz=Z+5+j*4;
        for(let k=0;k<8;k++)decor(cylinder,m.leaves,px+.43*Math.sin(k*.785),.75,pz+.43*Math.cos(k*.785),.13,1.68,.08,k*.785,.76);
      }
    }
    return;
  }
  if(tambo&&cx===1&&cz===-1){
    for(const side of [-1,1])for(let i=-1;i<=1;i++){
      const x=X+side*10,z=Z+i*10;
      solid(x,.57,z,6,1.12,2,m.crate);
      for(const s of [-1,1])block(m.bark,x+s*2.89,1.73,z,.13,3.36,.13);
      for(let k=-5;k<=5;k++){
        block(k%2?m.linen:m.jade,x+k*.6,3.42,z,.6,.17,3.48);
        for(let d=-1;d<=1;d++)oval([m.leavesLight,m.cherry,m.sun][i+1],x+k*.48,1.31,z+d*.48,.23,.21,.23);
      }
      vendor(x,z-1.48,i+1);
    }
    block(m.menu5,X,4,Z+15,8,1.48,.15);
    for(const s of [-1,1])solid(X+s*3.86,2,Z+15,.14,4,.14,m.crate);
  }
  if(!tambo&&cx===1){
    for(const s of [-1,1]){
      solid(X,3.86,Z+s*10,.94,7.72,1.44,m.pavement);
      block(m.pavement,X,7.22,Z+s*10,4.1,1,1.52);
      if(cz===-1){
        block(m.pavement,X+s*3.52,8.05,Z,2.72,.36,24);
        block(m.station,X+s*4.91,9.23,Z,.13,1.32,7,0);
        block(m.linen,X+s*3.52,12.16,Z,3.44,.22,25);
        for(let i=-2;i<=2;i++)block(m.steel,X+s*4.61,10.14,Z+i*5,.16,4.1,.16);
      }
    }
  }
  if(paisa&&cx===-1){
    solid(X+2.4,(19.68-Z*.065)/2,Z+8,.63,19.68-Z*.065,.63,m.steel);
    block(m.steel,X+1.2,19.28-Z*.065,Z+8,3.1,.28,.35);
  }
}
// Calles reservadas para el transporte y el mercado, sin torres aleatorias.
export function district(world,cx,cz){
  if(world.map==='tambo')return (Math.abs(cx)===1&&cz===-1)||tamboSector(cx,cz);
  return (world.map==='bogota'||world.map==='medellin')&&Math.abs(cx)===1;
}

export function districtBuildings(world,{cx,cz,solid,decor,tree,variation:r}){
  const {map,materials:m,box,cylinder}=world,X=cx*36,Z=cz*36;
  const block=(mat,...args)=>decor(box,mat,...args);
  if(map==='tambo'){
    block(cx>0?m.pavement:m.grass,X,.029,Z,36,.03,36);
    if(cx<0)block(m.dryEarth,X,.05,Z,5,.025,36);
    return;
  }
  const paisa=map==='medellin';
  for(const side of [-1,1])for(const t of [-1,1]){
    const x=X+side*12.7,z=Z+t*10,f=x-side*4.1;
    const levels=Math.floor(r(1,4)),h=levels*3.25;
    const wall=[m.brick,m.linen,m.ochre,m.jade,m.skyGlass][Math.abs(cz*3+side+2*t)%5];
    solid(x,h/2,z,8,h,11,wall);
    block(m.tile,x,h+.13,z,8.8,.28,11.6);
    block(m.caramel,f,1.25,z,.17,2.5,1.83);
    for(let j=0;j<levels;j++){
      const y=1.68+3.25*j;
      for(const d of [-3.5,3.5]){
        block(m.linen,f,y,z+d,.17,1.84,2.17);
        block(m.skyGlass,f-side*.11,y,z+d,.13,1.61,1.89);
        block(m.linen,f-side*.2,y,z+d,.07,1.61,.08);
      }
      if(j===0)continue;
      block(m.bark,f-side*.68,y-1.45,z,1.54,.17,10.9);
      block(paisa?m.jade:m.flame,f-side*1.39,y-.54,z,.12,.12,10.9);
      for(let i=-6;i<=6;i++)block(m.linen,f-side*1.39,y-.96,z+i*.87,.075,.93,.075);
      if(paisa)for(let i=-4;i<=4;i++)decor(world.sphere,i%2?m.orchid:m.sun,f-side*1.54,y-.55,z+i,.27,.23,.28);
    }
    if(cx===-1&&side===1)tree(X+6.5,z);
  }
  if(!paisa&&cx===-1){
    block(m.jade,X-5.62,.04,Z,2.16,.025,36);
    for(let i=-3;i<=3;i++)block(m.linen,X-5.62,.06,Z+i*5,.11,.013,2);
    if(cz%2===0)return;
    // Bus articulado rojo con fuelle central y carril para bicicletas.
    for(const side of [-1,1]){
      const z=Z+side*4.55;
      solid(X+2,1.67,z,2.56,2.55,8.25,m.flame);
      for(const k of [-1,1]){
        block(m.skyGlass,X+2,2.12,z+k*4.15,2.36,1.13,.1);
        for(let j=-3;j<=3;j++)block(m.skyGlass,X+2+k*1.31,2.22,z+j*1.12,.11,1.06,.99);
      }
      for(const d of [-2.65,2.65])decor(cylinder,m.dark,X+2,.55,z+d,.58,2.84,.58,Math.PI/2,Math.PI/2);
    }
    for(let i=-3;i<=3;i++)block(i%2?m.dark:m.steel,X+2,1.68,Z+i*.12,2.48,2.41,.12);
  }
}
