import * as THREE from '../vendor/three/three.module.min.js';

export function prepareDestinations(world){
  const ipiales=world.map==='ipiales',m=world.materials;
  if(!ipiales&&world.map!=='cartagena')return;
  for(const [key,color] of Object.entries({sandstone:0xd9aa68,chalk:0xffefcd,indigoWall:0x324978,
    bougainvillea:0xe63186,cactus:0x47774a,terracotta:0xc94d32,basalt:0x545766,seaGreen:0x0a8d88,
    goldLeaf:0xffbf27,roseWall:0xdf8081,portBlue:0x0e6697,ice:0xdee9ec})){
    m[key]=new THREE.MeshLambertMaterial({color});
  }
  const titles=ipiales?['LAS LAJAS','RUMICHACA','TEJIDOS ANDINOS','HELADOS DE PAILA','MORAS Y UCHUVAS','AV. DE LAS LAJAS']:
    ['TORRE DEL RELOJ','MUELLE DE LOS PEGASOS','AREPA DE HUEVO','COCADAS','FRUTA FRESCA','SAN FELIPE'];
  if(ipiales)titles.push('↑ SANTUARIO DE LAS LAJAS','↑ PUENTE DE RUMICHACA');
  titles.forEach((title,i)=>{
    const c=document.createElement('canvas');c.width=640;c.height=112;
    const pen=c.getContext('2d');pen.fillStyle=ipiales?'#203454':'#006460';pen.fillRect(0,0,640,112);
    pen.strokeStyle='#f6cf78';pen.lineWidth=5;pen.strokeRect(6,6,628,100);
    pen.fillStyle='#fff2c9';pen.font='bold 66px sans-serif';pen.textAlign='center';pen.fillText(title,320,81,594);
    const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;world.textures.push(map);
    m[i===6?'toLajas':i===7?'toBridge':'destination'+i]=new THREE.MeshBasicMaterial({map});
  });
  if(ipiales)return;
  const sea=m.caribbean=new THREE.MeshPhongMaterial({color:0x149698,transparent:true,opacity:.79,shininess:52,specular:0xceeafa});
  world.tide={value:0};
  sea.onBeforeCompile=shader=>{
    shader.uniforms.tide=world.tide;
    shader.vertexShader='varying vec2 shoreXZ;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      shoreXZ=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xz;
      #include <project_vertex>`);
    shader.fragmentShader='varying vec2 shoreXZ; uniform float tide;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float waves=sin(shoreXZ.x*3.+tide*1.7+sin(shoreXZ.y*.7+tide));
      float sparkle=sin(shoreXZ.x*14.+waves*2.+sin(shoreXZ.y*4.-tide));
      diffuseColor.rgb+=vec3(.16,.34,.38)*smoothstep(1.24,2.,waves+sparkle);
    `);
  };
}

export function bayHeight(x,z){
  const bay=Math.min(-x-39,x+86,z+88,52-z);
  return -Math.min(.46,Math.max(0,bay*.16));
}

export function destinationSector(map,x,z){
  if(map==='ipiales')return Math.max(Math.abs(x),Math.abs(z))>=3||Math.abs(x)===2;
  return map==='cartagena'&&((x===-1||x===-2)&&z>=-2&&z<=1||x===2&&z===-1||x===1&&z===0);
}

export function destination(world,{cx,cz,solid,decor,tree,ramp,variation:r}){
  const {materials:m,box,cylinder,sphere,map}=world,X=cx*36,Z=cz*36;
  const andes=map==='ipiales';
  const block=(mat,...args)=>decor(box,mat,...args);
  const round=(mat,...args)=>decor(sphere,mat,...args);
  const tube=(mat,...args)=>decor(cylinder,mat,...args);
  function plaque(index,x,y,z,w){
    block(m['destination'+index],x,y,z,w,w*.175,.13);
  }
  function palm(x,z){
    solid(x,2.95,z,.39,5.9,.39,m.bark);
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5;
      round(i%2?m.leaves:m.leavesLight,x+1.3*Math.sin(a),5.84,z+1.3*Math.cos(a),.51,.17,1.96,a,.35);
      if(i%2)round(m.cactus,x+.35*Math.sin(a),5.35,z+.35*Math.cos(a),.2,.25,.2);
    }
  }
  function kiosk(x,z,i){
    const trim=[m.seaGreen,m.portBlue,m.terracotta,m.indigoWall,m.bougainvillea][i];
    solid(x,.58,z,3,1.16,1.37,trim);
    for(const side of [-1,1])block(m.crate,x+side*1.38,1.77,z,.09,3.18,.09);
    for(let k=-3;k<=3;k++)block(k%2?trim:m.chalk,x+k*.54,3.36,z,.54,.14,2.65);
    plaque(i,x,2.91,z+1.19,3.66);
    for(let k=-3;k<=3;k++){
      if(andes&&i===2){
        for(let l=0;l<4;l++)block([m.chalk,m.terracotta,m.portBlue,m.goldLeaf][(l+k+4)%4],x+k*.4,1.26+l*.13,z,.39,.12,.91);
      }else for(const j of [-1,1])round([m.goldLeaf,m.cherry,m.cactus][(k+3)%3],x+k*.39,1.35,z+j*.29,.19,.21,.22);
    }
    round(m.skin,x,1.87,z-1,.19,.24,.19);
    tube(m.chalk,x,1.33,z-1,.31,.77,.3);
    round(trim,x,2.09,z-1,.41,.09,.42);
    for(const side of [-1,1])block(m.dark,x+side*.14,.5,z-1,.21,.98,.25);
  }
  function houses(){
    for(const side of [-1,1])for(let j=-1;j<=1;j++){
      const x=X+j*11,z=Z+side*11,front=z-side*4.8,h=r(4.9,6.9);
      const mat=[m.indigoWall,m.roseWall,m.chalk,m.terracotta,m.ochre,m.seaGreen][Math.abs(cx+cz*3+j+side*2)%6];
      solid(x,h/2,z,9.9,h,9.6,mat);
      for(const s of [-1,1]){
        block(m.tile,x,h+.73,z+s*2.6,10.35,.16,5.55,0,s*.27);
        for(const y of [1.54,4.03]){
          block(m.chalk,x+s*3,y,front-side*.05,1.85,1.94,.12);
          block(m.glass,x+s*3,y,front-side*.13,1.52,1.59,.09);
          for(let k=-2;k<=2;k++)block(m.bark,x+s*3+k*.3,y,front-side*.22,.052,1.57,.065);
        }
      }
      block(m.crate,x,1.26,front-side*.09,1.66,2.52,.14);
      block(m.crate,x,2.81,front-side*.64,9,.19,1.47);
      block(m.bark,x,3.69,front-side*1.33,9,.11,.11);
      for(let k=-8;k<=8;k++){
        block(m.bark,x+k*.54,3.25,front-side*1.33,.07,.9,.07);
        if(!andes)round(k%3?m.bougainvillea:m.leaves,x+k*.54,3.6+r(-.31,.12),front-side*1.54,.33,.27,.31);
      }
    }
  }
  if(andes){
    if(cx===0&&cz===-4){
      // Pasarela elevada, arcos de piedra y agujas de Las Lajas.
      ramp('z',Z+17,Z+6,0,5,0,4,false,m.basalt);
      solid(0,3.79,Z-2,5,.42,16,m.basalt);
      for(const s of [-1,1]){
        for(let i=-9;i<=5;i+=2){
          solid(s*2.4,4.53,Z+i,.19,1.1,.19,m.chalk);
          if(i%4===1)solid(s*2.22,1.91,Z+i,.49,3.82,.65,m.basalt);
        }
        block(m.chalk,s*2.4,5.07,Z-2,.24,.18,16);
        for(const offset of [-7,-1,5])for(let i=-5;i<=5;i++){
          const a=i*Math.PI/11;
          round(m.basalt,s*2.15,1.2+2.4*Math.cos(a),Z+offset+2.4*Math.sin(a),.31,.51,.51);
        }
        for(let i=-2;i<=2;i++){
          round(m.rock,s*15,0,Z+i*7,4,r(4,9),5);
          tree(s*11,Z+i*7);
        }
      }
      solid(0,8,Z-12,14,16,10,m.basalt);
      for(const s of [-1,1]){
        block(m.portBlue,s*4,.015,Z+1,4,.04,17);
        for(let k=-4;k<=4;k++)round(m.ice,s*(3.7+.43*Math.sin(k)),.044,Z+1+k*1.77,.57,.037,.19);
      }
      for(let i=-2;i<=2;i++){
        const x=i*3.1,h=i===0?23:Math.abs(i)===2?19:16;
        solid(x,h/2,Z-7,2.65,h,2.6,m.basalt);
        for(const s of [-1,1])block(m.chalk,x+s*1.24,h/2,Z-5.62,.17,h,.22);
        for(let k=0;k<8;k++)block(m.basalt,x,h+k*.71,Z-7,2.84-k*.34,.77,2.84-k*.34);
        for(const y of [10.4,14])block(m.glass,x,y,Z-5.62,1.24,2.65,.11);
        block(m.chalk,x,h+5.94,Z-7,.14,1.8,.14);
        block(m.chalk,x,h+6.14,Z-7,1,.14,.14);
      }
      block(m.crate,0,6,Z-5.52,2.12,4,.21);
      plaque(0,0,8.59,Z-5.36,5.7);
      return;
    }
    if(cx===0&&cz===3){
      block(m.road,0,.01,Z,11,.04,36);
      for(const side of [-1,1]){
        solid(side*6,3.1,Z,.74,6.2,.81,m.basalt);
        solid(side*10,1.81,Z+5,6,3.62,7,m.chalk);
        block(m.glass,side*10,2.11,Z+1.45,5,1.33,.14);
        for(let i=-3;i<=3;i++)block(m.marking,side*2.5,.045,Z+i*5,.12,.015,2.4);
        for(let i=0;i<3;i++)block([m.goldLeaf,m.indigoWall,m.terracotta][i],side*7.4,7.5-i*.36,Z,2.63,.36,.12);
      }
      solid(0,5.83,Z,13,1.8,1.44,m.indigoWall);
      plaque(1,0,5.84,Z+.82,9.1);
      plaque(1,0,5.84,Z-.82,9.1);
      return;
    }
    if((cx===0&&cz===-3)||(Math.abs(cx)===2&&cz===0)){
      block(m.pavement,X,.02,Z,36,.05,36);
      block(m.road,X,.06,Z,6,.02,36);
      for(const side of [-1,1])for(let i=-1;i<=1;i++){
        kiosk(X+side*8,Z+i*10,i+3);
        tree(X+side*14,Z+i*10);
      }
      plaque(5,X,4.95,Z+13,9);
      for(const side of [-1,1])solid(X+side*4.3,2.38,Z+13,.19,4.76,.19,m.steel);
      return;
    }
    if(Math.abs(cx)>=4||Math.abs(cz)>=4){
      for(const s of [-1,1])for(let j=-2;j<=2;j++){
        tree(X+s*8,Z+j*7);
        round(m.mountain,X+s*16,0,Z+j*7,4,6,4.9);
        for(let i=0;i<7;i++)tube(m.cactus,X+s*5+.42*Math.sin(i),.72,Z+j*7+.42*Math.cos(i),.13,1.42,.08,i,.85);
      }
    }else houses();
    return;
  }
  if(cx===-1||cx===-2){
    block(m.caribbean,X,-.032,Z,36,.012,36);
    if(cx===-1){
      block(m.sandstone,-28,.017,Z,20,.05,36);
      for(const i of [-1,0,1]){
        palm(-34,Z+i*11);kiosk(-24,Z+i*11,i+3);
      }
      solid(-43,.067,Z,13,.28,2.62,m.crate);
      for(const s of [-1,1])for(let k=0;k<5;k++)solid(-38-k*2.7,.27,Z+s*1.24,.18,1.31,.18,m.bark);
      if(!cz){
        plaque(1,-31,3.9,8,9.6);
        for(const side of [-1,1])solid(-31+side*4.5,1.99,8,.17,3.98,.18,m.bark);
      }
    }else{
      for(const side of [-1,1]){
        const x=X+side*6,z=Z+side*7;
        solid(x,.13,z,2.46,.74,7,m.portBlue);
        block(m.chalk,x,.62,z,2.56,.25,7.2);
        block(m.crate,x,4,z,.13,7,.13);
        for(let k=0;k<12;k++){
          const d=3.1-k*.24;
          block(side<0?m.chalk:m.goldLeaf,x,1.23+k*.51,z+d/2,.06,.53,d);
          block(m.chalk,x,1.2+k*.4,z-d*.38,.06,.41,d*.75);
        }
        palm(-88,Z+side*9);
      }
    }
    return;
  }
  if(cx===2){
    for(let i=0;i<3;i++){
      const w=27-i*6,h=(i+1)*2.45;
      solid(X,h-1.225,Z-i*3,w,2.45,19-i*3,m.sandstone);
      const sign=i===1?-1:1;
      ramp('x',X-sign*6,X+sign*6,Z+11-i*4.5,3.1,h-2.45,h,false,m.brick);
      solid(X+sign*6.84,h-.12,Z+11-i*4.5,1.7,.24,3.1,m.brick);
      for(const s of [-1,1])for(let j=-2;j<=2;j++)block(m.brick,X+s*(w/2-.1),h+.34,Z-i*3+j*(4-i*.7),.57,.74,1.35);
    }
    for(const s of [-1,1]){
      tube(m.sandstone,X+s*6.4,8.14,Z-10,1.5,2.1,1.5);
      round(m.terracotta,X+s*6.4,9.38,Z-10,1.55,.72,1.55);
      block(m.bark,X+s*5,7.9,Z-3,1.4,.82,1.84);
      tube(m.dark,X+s*5,8.44,Z-2,.45,2.83,.45,0,1.28);
    }
    plaque(5,X,1.69,Z+9.63,6.3);
    return;
  }
  houses();
  for(let i=-12;i<=12;i+=4){
    block(m.dark,X+i,5.72,Z,.055,.06,11);
    for(let j=-2;j<=2;j++){
      const tint=[m.bougainvillea,m.goldLeaf,m.seaGreen,m.terracotta][Math.abs(i/4+j)%4];
      tube(tint,X+i,5.48,Z+j*2,.93,.42,.93);
      block(m.dark,X+i,5.08,Z+j*2,.04,.62,.04);
    }
  }
}

export function clockTower(world,{decor,solid,originZ:Z}){
  const {materials:m,box,cylinder}=world;
  solid(0,6.48,Z-12,5.4,12.96,4.8,m.ochre);
  for(const y of [6.35,9.24,12.97])decor(box,m.chalk,0,y,Z-12,6,.34,5.43);
  decor(cylinder,m.indigoWall,0,11.15,Z-9.48,1.73,.24,1.73,0,Math.PI/2);
  decor(cylinder,m.chalk,0,11.15,Z-9.28,1.47,.17,1.47,0,Math.PI/2);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    decor(box,m.dark,1.01*Math.cos(a),11.15+1.01*Math.sin(a),Z-9.13,.11,.11,.1);
  }
  decor(box,m.dark,0,11.57,Z-9.09,.09,.87,.07);
  decor(box,m.dark,.31,11.15,Z-9.08,.69,.11,.08);
  for(let i=0;i<8;i++)decor(box,m.tile,0,13.39+i*.45,Z-12,5.55-i*.66,.5,5.4-i*.65);
  decor(box,m.destination0,0,7.76,Z-9.44,5.16,.92,.12);
}
