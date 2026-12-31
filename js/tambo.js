import * as THREE from '../vendor/three/three.module.min.js';

// El parque está en (0,-1). El complejo deportivo ocupa la salida sureste.
export function tamboSector(cx,cz){
  return (cz===0&&cx<=-3)||(cx>=3&&cx<=5&&(cz===2||cz===3))||
    (cx===2&&(cz===2||cz===3))||(cx===1&&cz===2)||(cx===3&&cz===1);
}

export function poolFloor(x,z){
  const main=Math.min(5-Math.abs(x-66),12-Math.abs(z-72));
  const small=Math.min(4-Math.abs(x-79),4-Math.abs(z-79));
  return -Math.max(0,Math.min(.55,main*.27),Math.min(.3,small*.18));
}

export function prepareTambo(world,board){
  const m=world.materials;
  const signs={
    stadium:'ESTADIO MUNICIPAL · EL TAMBO',sports:'POLIDEPORTIVO MUNICIPAL',
    swimming:'PISCINA MUNICIPAL',fields:'CANCHAS SINTÉTICAS',arena:'COLISEO · GIMNASIO',
    livestock:'MERCADO DE GANADO',roadWest:'←  VÍA A TANGUANA',roadEast:'POLIDEPORTIVO  →',
    junction:'ESTADIO Y PISCINAS',grotto:'GRUTA DE LOURDES',loading:'EMBARCADERO',
    boardScore:'LOCAL   0   –   0   VISITA',changing:'VESTUARIOS'
  };
  for(const [key,text] of Object.entries(signs))
    m[key]=board(world,text,['livestock','roadWest','loading'].includes(key)?'#733c22':'#125440');
  for(const [key,color] of Object.entries({turf:0x347f40,stripedTurf:0x428d47,track:0xb46342,
    poolBlue:0x0a94d8,railBlue:0x2356a4,awning:0x315c77,ochreClay:0xaa5c31,
    cowBrown:0x874329,cowTan:0xc5915b,cowNose:0xc78676,hide:0x282424}))
    m[key]=new THREE.MeshLambertMaterial({color});
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#bac6bd';
  for(let i=0;i<256;i+=16){ctx.fillRect(i,0,1.6,256);ctx.fillRect(0,i,256,1.6)}
  const net=new THREE.CanvasTexture(canvas);
  net.colorSpace=THREE.SRGBColorSpace;net.wrapS=net.wrapT=THREE.RepeatWrapping;
  net.repeat.set(2,1);world.textures.push(net);
  m.goalNet=new THREE.MeshBasicMaterial({map:net,side:THREE.DoubleSide,alphaTest:.23});
  m.fenceNet=m.goalNet.clone();m.fenceNet.color.setHex(0x385784);
  m.fenceNet.map=net.clone();m.fenceNet.map.repeat.set(6,2);m.fenceNet.map.needsUpdate=true;
  world.textures.push(m.fenceNet.map);
  world.netPlane=new THREE.PlaneGeometry();
  m.poolWater=new THREE.MeshPhongMaterial({color:0x19b8dd,transparent:true,opacity:.74,shininess:68,depthWrite:false});
  world.poolClock={value:0};
  m.poolWater.onBeforeCompile=shader=>{
    shader.uniforms.poolClock=world.poolClock;
    shader.vertexShader='varying vec2 poolXZ;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      poolXZ=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xz;
      #include <project_vertex>`);
    shader.fragmentShader='varying vec2 poolXZ; uniform float poolClock;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float wave=sin(poolXZ.y*6.+sin(poolXZ.x*4.+poolClock)+poolClock*1.2);
      float line=sin(poolXZ.x*7.-wave+cos(poolXZ.y*5.-poolClock));
      diffuseColor.rgb+=vec3(.32,.53,.6)*smoothstep(1.48,2.,wave+line);
    `);
  };
}

export function tamboLandmarks(world,{cx,cz,decor,solid,tree,ramp,lamps,variation:r}){
  const X=cx*36,Z=cz*36,{materials:m,box,sphere,cylinder,netPlane}=world;
  const block=(mat,...v)=>decor(box,mat,...v);
  const oval=(mat,...v)=>decor(sphere,mat,...v);
  const sides=[-1,1];
  function sign(mat,x,z,width,y=3.3){
    const h=width*.184;
    block(mat,x,y,z,width,h,.14);
    for(const s of sides)solid(x+s*(width*.5-.18),y/2,z,.14,y,.14,m.steel);
  }
  function lamp(x,z,h){
    solid(x,h/2,z,.19,h,.19,m.steel);
    block(m.trim,x,h,z,2.3,1.04,.27);
    for(const j of [-1,0,1])block(m.streetLamp,x+j*.71,h,z,.62,.8,.32);
    lamps.push(new THREE.Vector3(x,h-.6,z));
  }
  function goal(x,z,s,big=false){
    const w=big?7.32:3,h=big?2.44:2,depth=big?1.9:1;
    for(const t of sides){
      solid(x,h/2,z+t*w/2,.13,h,.13,m.white);
      block(m.white,x+s*depth/2,.12,z+t*w/2,depth,.09,.09);
      decor(netPlane,m.goalNet,x+s*depth/2,h/2,z+t*w/2,depth,h,1);
    }
    block(m.white,x,h,z,.13,.13,w+.13);
    decor(netPlane,m.goalNet,x+s*depth,h/2,z,w,h,1,Math.PI/2);
    decor(netPlane,m.goalNet,x+s*depth/2,h,z,depth,w,1,0,-Math.PI/2);
  }
  function mark(x,z,w,d,angle=0){block(m.white,x,.096,z,w,.012,d,angle)}
  function circle(x,z,radius,count){
    for(let i=0;i<count;i++){
      const a=i*2*Math.PI/count;
      mark(x+radius*Math.sin(a),z+radius*Math.cos(a),radius*6.34/count,.135,a);
    }
  }
  function stand(x,z,s,length,rows){
    for(let j=0;j<rows;j++){
      const h=.36*(j+1),pz=z+s*j*.84;
      solid(x,h/2,pz,length,h,.84,m.pavement);
      for(let k=-3;k<=3;k++)block([m.jade,m.linen,m.sun][j%3],x+k*length/7,h+.045,pz,length/7-.12,.09,.55);
    }
  }
  function pitch(x,z,w,d){
    block(m.turf,x,.04,z,w+1.9,.08,d+1.8);
    mark(x,z,.13,d);circle(x,z,2.45,26);
    for(const s of sides){
      mark(x+s*w/2,z,.11,d);mark(x,z+s*d/2,w,.11);
      mark(x+s*(w/2-3.6),z,.11,7);
      for(const t of sides)mark(x+s*(w/2-1.8),z+t*3.5,3.6,.11);
      goal(x+s*w/2,z,s);
    }
  }
  if(cz===0&&cx===0){
    sign(m.roadWest,-6,-4.36,5.8,2.75);sign(m.roadEast,6,-4.36,5.8,2.75);
  }
  if(cx===2&&cz===1)sign(m.junction,X-6,Z+5,6,2.85);
  if(!tamboSector(cx,cz))return;
  if(cx===3&&cz===1){
    for(const s of sides){
      tree(X+s*10,Z+6);tree(X+s*13,Z-10);
      for(let i=0;i<6;i++)oval(m.rock,X+s*(2+i*.5),3-i*.38,Z-4,1.26,1.76,1.5);
      solid(X+s*2.61,1.86,Z-4,2.5,3.72,2.64,m.rock);
      for(let i=0;i<3;i++)solid(X+s*7,.35,Z+i*3,3,.7,.66,m.crate);
    }
    solid(X,2,Z-5,4,4,.42,m.dark);
    oval(m.rock,X,4.45,Z-4,3.44,1.42,1.52);
    decor(cylinder,m.linen,X,1.64,Z-3.68,.64,2.63,.57);
    oval(m.linen,X,3.06,Z-3.68,.27,.36,.27);
    block(m.grotto,X,4.32,Z-2.51,5,.86,.12);
    return;
  }
  if(cx>=3){
    // El campo ocupa seis sectores. Las líneas coinciden en sus bordes.
    const s=cz===2?-1:1;
    block(m.track,X,.011,Z,36,.04,36);
    const start=Math.max(X-18,96),end=Math.min(X+18,192);
    block(m.turf,(start+end)/2,.058,90+s*13.5,end-start,.05,27);
    for(let i=0;i<3;i++){
      const x=X-15+i*12;
      if(x>96&&x<192)block(m.stripedTurf,x,.085,90+s*13.5,6,.004,27);
    }
    const a=Math.max(X-18,99),b=Math.min(X+18,189);
    mark((a+b)/2,90+s*25,b-a,.14);
    if(cx===4){
      mark(144,90+s*12.5,.14,25);
      if(s<0)circle(144,90,8,52);
      for(const side of sides)stand(144+side*9.6,90+s*28.6,s,16.6,7);
      if(s<0){
        for(const i of [-16,-8,0,8,16])solid(144+i,3.35,56.4,.24,6.7,.24,m.steel);
        block(m.awning,144,6.4,58.5,35,.28,8,0,.13);
        block(m.stadium,144,6,62.55,12,1.28,.14);
      }else sign(m.boardScore,144,124.9,10,5);
    }else{
      const side=cx===3?-1:1,x=144+side*45;
      mark(x,90+s*12.5,.14,25);
      for(const [distance,half] of [[13,16],[5,8]]){
        mark(x-side*distance,90+s*half/2,.14,half);
        mark(x-side*distance/2,90+s*half,distance,.14);
      }
      if(s<0){goal(x,90,side,true);mark(x-side*10,90,.34,.34)}
      lamp(x+side*3,90+s*29,13);
      stand(X-side*6,90+s*29,s,17,4);
      block(m.white,x,1.12,90+s*25,.07,2.17,.07);
      block(m.sun,x+.35,1.91,90+s*25,.7,.42,.04);
    }
    return;
  }
  if(cx===2&&cz===2){
    sign(m.sports,X,Z-16.4,9,4);
    sign(m.swimming,66,58,7.6);
    for(const [x,z,w,d] of [[66,72,10,24],[79,79,8,8]]){
      block(m.poolWater,x,-.047,z,w,.022,d);
      for(const s of sides){
        block(m.linen,x+s*(w/2+.17),.025,z,.35,.07,d+.7);
        block(m.linen,x,.025,z+s*(d/2+.17),w,.07,.35);
        for(const offset of [-.36,.36])block(m.steel,x+s*(w/2-.4),.18,z+s*(d/2-2)+offset,.09,1.18,.09);
        block(m.steel,x+s*(w/2-.4),.76,z+s*(d/2-2),.09,.09,.81);
      }
    }
    for(let lane=-2;lane<=2;lane++){
      block(m.railBlue,66+lane*2,-.50,72,.18,.018,21);
      if(lane<2)for(let k=0;k<24;k++)block(k%2?m.poolBlue:m.white,67+lane*2,-.025,60.5+k,.09,.09,1);
    }
    solid(81,1.62,61,12,3.24,6,m.linen);
    block(m.awning,81,3.44,61,13,.24,6.9);
    block(m.changing,81,2.65,64.11,5,.78,.1);
    for(const s of sides){
      block(m.railBlue,81+s*3,1.14,64.08,1.5,2.3,.12);
      for(const x of [77,85]){
        const z=s<0?68:86.6;
        solid(x,1.23,z,.09,2.46,.09,m.steel);
        decor(cylinder,s<0?m.sun:m.railBlue,x,2.55,z,1.72,.48,1.72);
        solid(x+1,.25,z,.86,.5,2.9,m.linen);
      }
    }
    for(const z of [59,69,81,87])tree(56,z);
    return;
  }
  if(cx===2&&cz===3){
    block(m.pavement,X,.01,Z,36,.04,36);
    for(const s of sides){
      const z=Z+s*8.35;
      pitch(X,z,26,12.5);
      for(const side of sides){
        const x=X+side*15;
        lamp(x,z,6);
        decor(netPlane,m.fenceNet,x,2,z,14.6,4,1,Math.PI/2);
        solid(x,.23,z,.18,.46,14.6,m.railBlue);
        for(const t of sides){
          const edge=z+t*7.3;
          decor(netPlane,m.fenceNet,X+side*8.25,2,edge,13.5,4,1);
          solid(X+side*8.25,.22,edge,13.5,.44,.16,m.railBlue);
          for(const offset of [1.5,6,10.5,15])block(m.railBlue,X+side*offset,2,edge,.11,4,.11);
          block(m.railBlue,X+side*8.25,4,edge,13.6,.11,.12);
        }
      }
    }
    block(m.fields,X,3.49,Z-15.7,7,1.02,.15);
    block(m.railBlue,X,4,Z-15.7,4,.11,.11);
    return;
  }
  if(cx===1&&cz===2){
    block(m.pavement,X,.012,Z,36,.04,36);
    pitch(X,Z,25,15);
    for(const s of sides){
      stand(X,Z+s*9,s,22,4);
      for(let i=-2;i<=2;i++){
        solid(X+i*7,4.4,Z+s*13,.32,8.8,.32,m.railBlue);
        block(m.white,X+i*7,9.96,Z+s*6.8,.2,.22,13.95,0,s*.17);
      }
      block(m.awning,X,10.2,Z+s*7.1,34,.23,14.55,0,s*.17);
      for(let i=-2;i<=2;i++){
        const x=X+i*5;
        solid(x,.43,Z+s*15.45,2,.86,.6,m.steel);
        for(const a of sides)decor(cylinder,m.dark,x+a*.79,1.02,Z+s*15.45,.37,.18,.37,Math.PI/2,Math.PI/2);
      }
    }
    block(m.arena,X,6.15,Z-13,12,1.7,.22);
    return;
  }
  // La carretera hacia Tanguana atraviesa los potreros al oeste del centro.
  block(m.road,X,.016,0,36,.038,7);
  for(let i=-3;i<=3;i++)block(m.marking,X+i*5,.044,0,2.6,.012,.11);
  function fence(x,z,length,alongZ=false){
    const rails=alongZ?[.12,length]:[length,.12];
    solid(x,.84,z,rails[0],.16,rails[1],m.bark);
    for(const y of [.42,1.32])block(m.crate,x,y,z,rails[0],.11,rails[1]);
    const n=Math.ceil(length/3);
    for(let i=0;i<=n;i++){
      const d=length*(i/n-.5);
      block(m.bark,x+(alongZ?0:d),.76,z+(alongZ?d:0),.16,1.52,.16);
    }
  }
  function cow(x,z,dir,coat){
    // El volumen interior sirve de obstáculo sin sustituir la silueta del animal.
    solid(x,1.08,z,1.37,.64,.56,coat);
    oval(coat,x,1.12,z,1.03,.53,.44);
    oval(coat,x+dir*.86,1.31,z,.42,.43,.36);
    oval(coat,x+dir*1.24,1.44,z,.36,.38,.29);
    oval(m.cowNose,x+dir*1.49,1.27,z,.22,.18,.25);
    for(const s of sides){
      for(const t of sides){
        const px=x+dir*t*.68,pz=z+s*.255;
        oval(coat,px,.77,pz,.21,.44,.16);
        decor(cylinder,coat,px,.35,pz,.094,.64,.096);
        oval(m.hide,px+dir*.035,.091,pz,.129,.083,.11);
      }
      oval(coat,x+dir*1.11,1.65,z+s*.32,.12,.076,.2);
      oval(m.dark,x+dir*1.36,1.52,z+s*.25,.045,.05,.045);
      oval(m.hide,x+dir*1.68,1.29,z+s*.109,.03,.036,.049);
      if(coat===m.linen){
        oval(m.hide,x-.42,1.19,z+s*.291,.37,.34,.17);
        oval(m.hide,x+.37,1.28,z+s*.286,.22,.23,.15);
      }
    }
    block(coat,x-dir*1.02,.9,z,.061,.82,.058);
    oval(m.hide,x-dir*1.02,.46,z,.075,.16,.075);
  }
  function trader(x,z,hat){
    solid(x,1.16,z,.42,.54,.3,m.slate);
    for(const s of sides){
      block(m.slate,x+s*.13,.52,z,.19,.92,.24);
      block(m.hide,x+s*.13,.12,z+.06,.23,.24,.39);
      oval(m.cowTan,x+s*.31,1.03,z+.1,.093,.25,.09,0,-.32);
    }
    decor(cylinder,hat,x,1.26,z,.46,.66,.37);
    block(m.linen,x,1.32,z+.31,.095,.46,.05);
    oval(m.caramel,x,1.76,z,.17,.23,.17);
    oval(m.linen,x,1.95,z,.36,.045,.34);
    decor(cylinder,m.linen,x,2.03,z,.21,.17,.2);
    decor(cylinder,m.bark,x,1.99,z,.22,.07,.2);
  }
  function cattleTruck(x,z){
    // Plataforma de tablas y barandas con huecos entre listones.
    solid(x,.94,z,2.62,.71,7.5,m.trim);
    solid(x,2.02,z+2.6,2.65,1.94,2.1,m.jade);
    block(m.glass,x,2.47,z+3.68,2.44,.77,.07);
    block(m.steel,x,1.22,z+3.78,2.74,.32,.14);
    block(m.crate,x,1.34,z-1.1,2.66,.16,5.42);
    for(const s of sides){
      block(m.streetLamp,x+s*.91,1.61,z+3.71,.51,.22,.09);
      block(m.glass,x+s*1.34,2.47,z+2.55,.06,.76,1.64);
      for(const off of [-3,-2,2.63]){
        decor(cylinder,m.hide,x+s*1.24,.56,z+off,.6,.44,.61,Math.PI/2,Math.PI/2);
        decor(cylinder,m.steel,x+s*1.48,.56,z+off,.29,.06,.29,Math.PI/2,Math.PI/2);
      }
      for(let j=0;j<=4;j++)block(m.steel,x+s*1.27,2.37,z-3.7+j*1.28,.12,2.16,.12);
      for(let j=0;j<6;j++)block(m.crate,x+s*1.31,1.59+j*.34,z-1.13,.12,.21,5.3);
    }
  }
  if(cx===-3){
    trader(X-2.2,-6.8,m.jade);
    trader(X+2.4,-10.3,m.cowBrown);
    trader(X-2.34,8.2,m.awning);
    trader(X+2.28,11.5,m.ochreClay);
    sign(m.livestock,X,-4.9,10.5,4);
    sign(m.loading,X+9,6,5,3.26);
    for(const s of sides){
      block(m.dryEarth,X,.007,s*11,35,.023,13);
      fence(X,s*17,33);
      for(const side of sides){
        const x=X+side*10;
        fence(x+side*6.5,s*11.2,11.6,true);
        fence(x-side*6.5,s*11.2,11.6,true);
        fence(x+side*1.6,s*5.4,9.8);
        solid(x+side*5.25,.37,s*11,1.2,.74,4,m.pavement);
        block(m.lake,x+side*5.25,.75,s*11,.96,.04,3.6);
        if(side===1&&s===1){
          ramp('z',6,10,x,3,0,1.42,false,m.crate);
          cattleTruck(x,13.76);
          for(const t of sides)block(m.bark,x+t*1.49,1.85,8,.12,.12,4.23,0,-.34);
          continue;
        }
        for(const dx of [-2.65,1.75])for(let i=0;i<3;i++){
          cow(x+dx+r(-.27,.27),s*(7.9+i*3.16),i%2?s:-s,[m.cowTan,m.linen,m.cowBrown][i]);
        }
        for(const t of sides)for(const dz of [12,16])solid(x+t*5,1.84,s*dz,.15,3.68,.15,m.bark);
        block(m.awning,x,3.86,s*14,11.3,.19,5.6,0,s*.13);
      }
    }
    for(const side of sides)lamp(X+side*15,-4.6,6);
  }else{
    for(const s of sides){
      fence(X,s*5,35);
      for(let i=-2;i<=2;i++){
        const x=X+i*6.8;
        tree(x,s*r(13.6,16));
        if(i%2) cow(x,s*r(7.7,10.7),s,i<0?m.linen:m.cowBrown);
        else decor(cylinder,m.ochre,x,.72,s*8,1.06,1.42,1.06,0,Math.PI/2);
      }
    }
  }
}
