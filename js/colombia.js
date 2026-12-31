import * as THREE from '../vendor/three/three.module.min.js';

export const ruralMaps=['cocha','mocoa','cocal','cafe','aponte'];
const signs={
  default:['Plaza de mercado','Frutas de Colombia'],blackout:['Distrito industrial','Taller de metalurgia'],
  tambo:['El Tambo • Nariño','Mercado campesino'],cartagena:['Cartagena','Portal de los Dulces'],
  medellin:['Medellín','Feria de las Flores'],bogota:['La Candelaria','Chocolate con almojábana'],
  peaje:['Ruta andina','Agua de panela y queso'],ipiales:['Ipiales • Nariño','Artesanías en tamo'],
  cocha:['La Cocha • Nariño','El Encano • Mirador ↑'],mocoa:['La Hormiga • Putumayo','Valle del Guamuez · Cascada ↑'],
  cocal:['Puerto Asís','Putumayo'],cafe:['La Unión • Nariño','Finca cafetera'],
  aponte:['Aponte • Nariño','Pueblo Inga • Atun Puncha']
};
export function regionalMaterials(world){
  const lines=signs[world.map];
  if(!lines)return;
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#113d41';ctx.fillRect(0,0,768,256);
  if(!world.rural)for(let i=0;i<24;i++){
    ctx.fillStyle=['#e66646','#ffca55','#41c4aa'][i%3];
    for(const y of [0,241])ctx.fillRect(i*32,y,30,15);
  }
  ctx.textAlign='center';
  lines.forEach((line,i)=>{
    ctx.font='bold '+(i?48:60)+'px sans-serif';ctx.fillStyle=i?'#ffd27e':'#fff9de';
    ctx.fillText(line,384,111+i*81,728);
  });
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  world.textures.push(texture);
  world.materials.localSign=new THREE.MeshBasicMaterial({map:texture});
  for(const [key,color] of Object.entries({lake:0x287a89,spray:0x9ce4e7,cherry:0xc93038,ochre:0xe7aa36}))
    world.materials[key]=new THREE.MeshStandardMaterial({color,roughness:key==='lake'?.27:.85});
}

// Texturas compartidas por todos los sectores, sin consumir el azar del mapa.
function fincaMaterial(world,species){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const c=canvas.getContext('2d'),guava=species==='guava';
  let seed=173;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  function line(x,y,u,v,width,color){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  }
  function leaf(x,y,angle,len,tone){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(len,len);
    const g=c.createLinearGradient(0,-.21,0,.21);
    g.addColorStop(0,'hsl('+tone+',46%,20%)');
    g.addColorStop(.39,'hsl('+tone+',45%,'+(33+rand()*20)+'%)');
    g.addColorStop(.51,'hsl('+tone+',61%,19%)');
    g.addColorStop(1,'hsl('+tone+',53%,31%)');
    c.fillStyle=g;c.beginPath();c.moveTo(0,0);
    c.bezierCurveTo(.27,-.29,.64,-.24,1,.04);
    c.bezierCurveTo(.68,.06,.42,.38,0,0);c.fill();
    line(0,0,.95,.025,.014,'#bbd87b');
    if(len>40)for(let i=1;i<6;i++)for(const s of [-1,1])
      line(i*.13,0,i*.13+.13,s*.13*Math.sin(i*.51),.009,'#bada8366');
    c.restore();
  }
  function fruit(x,y,r,color,stretch=1){
    c.save();c.translate(x,y);c.scale(1,stretch);
    const g=c.createRadialGradient(-r*.35,-r*.4,0,0,0,r);
    g.addColorStop(0,'#fff6bc');g.addColorStop(.32,color);g.addColorStop(.74,color);g.addColorStop(1,'#542907');
    c.fillStyle=g;c.beginPath();c.arc(0,0,r,0,7);c.fill();c.restore();
  }
  if(species==='frailejon'){
    line(256,512,256,202,57,'#614931');
    for(let i=0;i<90;i++){
      const a=i*2.4,len=76+rand()*151;
      c.save();c.translate(256,211);c.rotate(a);
      c.fillStyle=i<45?'#749074':'#b0c4a1';
      c.beginPath();c.ellipse(len/2,0,len/2,9+rand()*6,0,0,7);c.fill();
      line(0,0,len,0,2,'#e3e7ba');c.restore();
    }
    for(const x of [190,264,305]){
      line(256,209,x,47,5,'#788641');
      fruit(x,47,15,'#ffbc27');
    }
  }else if(species==='heliconia'){
    for(const side of [-1,1])for(let j=0;j<4;j++){
      const x=256+side*(28+j*16),y=200+j*65;
      line(256,512,x,y,7,'#609436');
      leaf(x,y,-Math.PI/2+side*(.47+j*.26),162,104+rand()*28);
    }
    line(256,512,256,84,8,'#629734');
    for(let j=0;j<8;j++){
      const side=j%2?1:-1,y=266-j*27;
      c.fillStyle=j>5?'#ffc62e':'#ed4520';
      c.beginPath();c.moveTo(256,y+24);c.quadraticCurveTo(256+side*54,y+12,256+side*68,y-47);
      c.lineTo(256,y);c.fill();
    }
  }else if(species==='palm'){
    // Hojas pinnadas arqueadas desde el centro de la corona.
    for(const side of [-1,1])for(let i=0;i<4;i++){
      const span=95+i*42,drop=125+i*64;
      const point=t=>[256+side*span*t,237-(325-i*42)*t+drop*t*t];
      for(let j=1;j<=42;j++){
        const t=j/42,[x,y]=point(t),[u,v]=point(t-1/42);
        line(u,v,x,y,5-3*t,'#b4b955');
        for(const sign of [-1,1]){
          const len=(18+68*Math.sin(t*Math.PI))*(.7+rand()*.4);
          line(x,y,x+side*len*.39,y+sign*len,3,sign<0?'#719237':'#35682b');
        }
      }
    }
  }else if(species==='inga'){
    for(let i=0;i<58;i++){
      const a=i*2.4,d=Math.sqrt(rand());
      const x=256+174*d*Math.cos(a),y=210+133*d*Math.sin(a);
      line(256,307,x,y,6,'#604428');
      for(let j=0;j<26;j++)leaf(x+rand()*38-19,y+rand()*30-15,rand()*6.28,28+rand()*28,97+rand()*28);
    }
    for(let i=0;i<15;i++){
      const x=64+rand()*375,y=259+rand()*58;
      for(const dir of [-1,1]){
        const len=68+rand()*75;
        for(let j=0;j<=12;j++){
          const t=j/12,u=x+dir*(t*17+9*Math.sin(4*t)),v=y+t*len;
          line(u,v,u+1,v+len/11,10,'#627b25');
          line(u-2,v,u-1,v+len/11,3,'#b7bf56');
        }
      }
    }
  }else if(species==='branch'){
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3,dx=Math.cos(a),dy=Math.sin(a);
      line(256,256,256+dx*174,256+dy*174,6,'#724423');
      for(let j=4;j>0;j--){
        const x=256+dx*j*39,y=256+dy*j*39;
        for(const side of [-1,1])leaf(x,y,a+side*.87,88+rand()*21,112+rand()*30);
        if(j===3)for(let k=0;k<7;k++)fruit(x+rand()*34-17,y+rand()*34-17,9,k===0?'#afd134':'#f31728');
      }
      leaf(256+dx*165,256+dy*165,a,84,109);
    }
  }else if(species==='coffee'){
    line(256,512,256,42,11,'#744627');
    for(let level=0;level<9;level++)for(const s of [-1,1]){
      const y=412-level*44+rand()*15,w=145-level*level*1.5;
      line(256,y,256+s*w,y-29,5,'#88602f');
      for(let i=7;i>=0;i--){
        const x=256+s*w*i/7,v=y-i*4;
        for(const a of [-.52,.75])leaf(x,v,s===1?a+rand()*.53:Math.PI-a-rand()*.53,54+rand()*39,114+rand()*33);
      }
      const bx=256+s*w*(.32+rand()*.47),by=y-14;
      if(level<6){
        for(let k=0;k<10;k++)fruit(bx+rand()*31-15,by+rand()*25,7,rand()<.22?'#9bb918':'#ed1726',1.14);
      }else for(let j=0;j<3;j++){
        const x=bx+rand()*26-13,v=by+rand()*17;
        for(let p=0;p<5;p++)fruit(x+6*Math.cos(p*1.257),v+6*Math.sin(p*1.257),4,'#fffef4');
        fruit(x,v,3,'#ffbf29');
      }
    }
  }else{
    for(let i=0;i<85;i++){
      const a=i*2.4,d=Math.sqrt(rand()),x=256+175*d*Math.cos(a),y=251+166*d*Math.sin(a);
      c.fillStyle=guava?'#45642a':'#1d4c24';c.beginPath();c.arc(x,y,40,0,7);c.fill();
      for(let j=0;j<34;j++)leaf(x+rand()*56-28,y+rand()*52-26,rand()*6.28,22+rand()*22,guava?85+rand()*18:110+rand()*20);
      if(i>50&&rand()<.7)fruit(x,y+26,guava?9:12,guava?'#cddb46':'#ff8505',guava?1.37:1);
    }
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;world.textures.push(map);
  return new THREE.MeshLambertMaterial({map,alphaTest:.38,side:THREE.DoubleSide});
}

// Una textura por especie. Los planos cruzados comparten geometría y se
// dibujan por instancias, también en los sectores que vuelven a cargarse.
export function prepareCountryside(world){
  const m=world.materials,loader=new THREE.TextureLoader();
  const load=name=>{
    const texture=loader.load(new URL('../icons/'+name+'.webp',import.meta.url).href);
    texture.colorSpace=THREE.SRGBColorSpace;
    world.textures.push(texture);
    return texture;
  };
  const leaf=new THREE.PlaneGeometry();
  const normal=leaf.attributes.normal;
  for(let i=0;i<normal.count;i++)normal.setXYZ(i,0,1,0);
  world.foliagePlane=leaf;
  const foliage=(name,color)=>new THREE.MeshLambertMaterial({
    map:load(name),color,alphaTest:.38,side:THREE.DoubleSide,forceSinglePass:true
  });
  m.canopy=foliage('selva',0xe6eddc);
  m.shrub=foliage('arbusto',0xb1c295);
  m.understory=m.shrub.clone();m.understory.color.setHex(0x719570);
  m.grassClump=foliage('pasto',0xb4be91);
  m.forest=foliage('bosque',0xb1c5b8);
  if(world.map==='cocal'){
    harvestMaterials(world);
    m.strip=new THREE.MeshLambertMaterial({color:0xb89367});
    for(const [key,label] of [['labSign','LABORATORIO · PASTA DE COCA'],['spraySign','ESTACIÓN DE FUMIGACIÓN'],['fuelSign','GASOLINA']]){
      const board=document.createElement('canvas');
      board.width=768;board.height=144;
      const pen=board.getContext('2d');
      pen.fillStyle='#292c27';pen.fillRect(0,0,768,144);
      pen.fillStyle='#ffd35e';pen.font='bold 78px sans-serif';pen.textAlign='center';
      pen.fillText(label,384,99,730);
      const map=new THREE.CanvasTexture(board);
      map.colorSpace=THREE.SRGBColorSpace;world.textures.push(map);
      m[key]=new THREE.MeshBasicMaterial({map});
    }
  }
  if(world.map==='mocoa')riverMaterials(world);
  const crops=world.map==='cafe'?['coffee','branch','orange','guava']:world.map==='cocal'?['inga','palm']:world.map==='mocoa'?['inga','palm','heliconia']:world.map==='cocha'?['frailejon']:[];
  for(const key of crops)m[key]=fincaMaterial(world,key);
  for(const mat of [...crops.map(key=>m[key]),m.shrub,m.canopy,m.understory,m.grassClump,m.forest]){
    // Una copa recibe la misma luz por ambas caras de cada plano.
    mat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal *= faceDirection;');
    };
  }
  const backdrop=new THREE.InstancedMesh(leaf,m.forest,10);
  const sector=new THREE.Object3D();
  for(let i=0;i<10;i++){
    const angle=i*Math.PI/5;
    sector.position.set(-56*Math.sin(angle),5.2,-56*Math.cos(angle));
    sector.rotation.y=angle;sector.scale.set(37,16+2*Math.sin(i*3),1);
    sector.updateMatrix();backdrop.setMatrixAt(i,sector.matrix);
  }
  world.forest=backdrop;world.scene.add(backdrop);
  if(world.map==='cocha'){
    backdrop.count=0;
    lagoonMaterials(world);
    mountainRing(world);
  }
  if(world.map==='aponte'){
    backdrop.count=0;
    valley(world);
  }
  const dirt=load('tierra');
  if(m.strip)m.strip.map=dirt;
  if(world.map==='aponte'){
    m.dust=new THREE.MeshLambertMaterial({map:dirt,color:0xffdb95});
    m.sandTrack=new THREE.MeshLambertMaterial({color:0xb18a5c});
    for(const [key,color] of Object.entries({frame:0xffffff,azure:0x095cd7,goldSeat:0xffcb09,redSeat:0xe62235}))
      m[key]=new THREE.MeshLambertMaterial({color,emissive:color,emissiveIntensity:.18});
  }
  dirt.wrapS=dirt.wrapT=THREE.RepeatWrapping;
  dirt.repeat.set(8,8);dirt.anisotropy=4;
  m.field=new THREE.MeshLambertMaterial({map:dirt});
  // Coordenadas continuas en los bordes de sector para que las huellas
  // y el cambio de tierra a hierba crucen de una parcela a la siguiente.
  m.field.onBeforeCompile=shader=>{
    shader.uniforms.grassMap={value:m.grass.map};
    shader.vertexShader='varying vec2 fieldXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfieldXZ = (modelMatrix * vec4(position,1.)).xz;');
    shader.fragmentShader='varying vec2 fieldXZ; uniform sampler2D grassMap;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 p=fieldXZ;
      float paths=abs(mod(p.x+1.25*sin(p.y*.17)+.48*sin(p.y*.31)+18.,36.)-18.);
      float crossPath=abs(mod(p.y+1.4*sin(p.x*.22)+36.,72.)-36.);
      float r=min(paths,crossPath);
      vec3 turf=texture2D(grassMap,p*.28).rgb;
      float noise=turf.r*.65+.12*sin(2.7*p.x+sin(3.3*p.y));
      float trail=1.-smoothstep(.12,.62,abs(r-.66)+noise*.33);
      float growth=smoothstep(.65,2.65,r+noise)*(.66+.21*sin(p.x*.67+sin(p.y*.84))+.1*cos(p.y*1.7));
      diffuseColor.rgb=mix(diffuseColor.rgb*(.78+.35*trail),turf*vec3(.17,.235,.082),growth);
    `);
  };
  m.wood=new THREE.MeshStandardMaterial({map:load('tablas'),color:0xccc5ad});
  m.roofTin=new THREE.MeshStandardMaterial({map:m.steel.map,color:0x80655a,metalness:.18,roughness:.77});
  const c=document.createElement('canvas');c.width=c.height=64;
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'#090e05cf');g.addColorStop(.48,'#121b0c76');g.addColorStop(1,'#121b0c00');
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  const shade=new THREE.CanvasTexture(c);world.textures.push(shade);
  m.shade=new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false});
}

// Franja continua de cinco sectores y cobertizos abiertos hacia la pista.
function airfield(world,{cz,originZ:Z,decor,solid}){
  const {box,cylinder,materials:m}=world;
  const block=(mat,...args)=>decor(box,mat,...args);
  block(m.strip,10,0,Z,12,.03,36);
  for(const side of [-1,1]){
    for(const dz of [-12,0,12]){
      block(m.dark,10+side*2,.018,Z+dz,.24,.005,11.6);
      block(m.marking,10+side*5.72,.12,Z+dz,.25,.24,.64);
    }
  }
  for(let i=-15;i<=15;i+=6)block(m.marking,10,.022,Z+i,.17,.01,2.5);
  if(Math.abs(cz)===2){
    for(const dx of [-4,-3,-2,2,3,4])block(m.marking,10+dx,.026,Z+Math.sign(cz)*15,.48,.015,4);
  }
  if(cz!==0)return;
  // Manga de viento.
  solid(2,2.4,-3,.12,4.8,.12,m.steel);
  for(let i=0;i<5;i++){
    const radius=.37-i*.043;
    decor(cylinder,i%2?m.marking:m.cherry,2,4.65-i*.07,-3.19-i*.37,radius,.405,radius,-Math.PI,-1.38);
  }
}

function farmShed(world,{decor,solid},x,z,lab){
  const {box,cylinder,materials:m,foliagePlane:plane}=world;
  const block=(mat,...args)=>decor(box,mat,...args);
  block(m.pavement,x,0,z,10,.06,9);
  for(const i of [-1,1]){
    for(const j of [-1,1])solid(x+4*i,1.65,z+3.5*j,.21,3.3,.21,m.wood);
    block(m.roofTin,x,3.55,z+i*2.12,9.8,.16,4.45,0,i*.17);
    solid(x-1.6,1.1,z+i*3.5,4.8,2.2,.12,m.roofTin);
  }
  solid(x-4,1.56,z,.14,3.12,7,m.wood);
  decor(plane,lab?m.labSign:m.spraySign,x+4.19,2.89,z,4.6,.81,1,Math.PI/2);
  block(m.wood,x+4,3.14,z,.17,.16,7.4);
  solid(x-2.9,.48,z,1.45,.96,5.8,m.wood);
  block(m.steel,x-2.9,1,z,1.56,.09,5.95);
  for(const offset of [-2,0,2]){
    if(lab){
      decor(cylinder,m.steel,x-2.9,1.51,z+offset,.56,.93,.56);
      decor(cylinder,m.dark,x-2.9,2,z+offset,.45,.08,.45);
      block(m.steel,x-2.9,2.1,z+offset,.28,.16,.1);
      block(m.marking,x-2.44,1.47,z+offset,.04,.22,.34);
    }else{
      // Mochilas de fumigación con depósito, correas y lanza.
      block(m.ochre,x-2.9,1.48,z+offset,.44,.86,.64);
      decor(cylinder,m.dark,x-2.9,1.96,z+offset,.16,.1,.16);
      for(const s of [-1,1])block(m.dark,x-2.65,1.48,z+offset+s*.19,.08,.72,.07);
      block(m.steel,x-2.52,1.7,z+offset+.38,.045,1.32,.045);
      block(m.dark,x-2.52,2.36,z+offset+.3,.07,.07,.21);
    }
  }
  for(const i of [-1,0,1]){
    const bx=x+i*.94,bz=z+2.55;
    solid(bx,.54,bz,.54,1.08,.54,m.cherry);
    for(const s of [-1,1])decor(cylinder,m.cherry,bx,.55+s*.27,bz,.45,.54,.45,0,s<0?Math.PI:0);
    for(const y of [.05,.55,1.06])decor(cylinder,m.dark,bx,y,bz,y===.55?.48:.39,.065,y===.55?.48:.39);
    decor(cylinder,m.steel,bx+.18,1.12,bz,.065,.06,.065);
    decor(plane,m.fuelSign,bx,.8,bz-.44,.54,.22,1,Math.PI);
  }
}

function harvestMaterials(world){
  const m=world.materials;
  let seed=57;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  for(const key of ['sack','pile']){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const pen=canvas.getContext('2d');
    pen.fillStyle=key==='pile'?'#304a19':'#f0dfad';pen.fillRect(0,0,256,256);
    if(key==='pile'){
      for(let i=0;i<1600;i++){
        pen.save();pen.translate(random()*256,random()*256);pen.rotate(random()*6.28);
        pen.fillStyle=['#91ac45','#5d812c','#b6c969','#42672a'][i%4];
        pen.beginPath();pen.ellipse(0,0,5+random()*7,3,0,0,Math.PI*2);pen.fill();
        pen.fillStyle='#e2ef9977';pen.fillRect(-6,0,12,.65);pen.restore();
      }
    }else{
      for(let i=0;i<4;i++){
        pen.fillStyle=['#bc5340','#427a59','#d4a341','#53688a'][i];
        pen.fillRect(i*64,0,24,256);pen.fillRect(i*64+27,0,3,256);
      }
      pen.fillStyle='#42230733';
      for(let i=0;i<256;i+=4){pen.fillRect(i,0,1,256);pen.fillRect(0,i,256,1)}
    }
    const map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;world.textures.push(map);
    m[key]=new THREE.MeshLambertMaterial({map});
  }
  for(const [key,color] of Object.entries({turquoise:0x37a69a,vinyl:0x294360,drum:0x116c9b,coconut:0x97ad36}))
    m[key]=new THREE.MeshLambertMaterial({color});
}

function orchardTree(world,{solid,decor},x,z,palm,h){
  const {materials:m,foliagePlane:plane,cylinder,sphere}=world;
  solid(x,h/2,z,.32,h,.32,m.bark);
  decor(cylinder,m.bark,x,h/2,z,.31,h,.31);
  for(let i=0;i<3;i++)decor(plane,palm?m.palm:m.inga,x,h,z,palm?7:7.6,palm?4.7:5.3,1,i*Math.PI/3);
  decor(plane,m.shade,x,.006,z,8,6,1,0,-Math.PI/2);
  if(!palm)return;
  for(let i=0;i<13;i++){
    const a=i*2.4,d=.37+.18*(i%2);
    decor(sphere,m.coconut,x+d*Math.sin(a),h-.15-.24*(i%3),z+d*Math.cos(a),.19,.26,.19,a,.32);
  }
}

function harvestSite(world,{decor,solid},x,z,variant){
  const {box,sphere,cylinder,materials:m}=world;
  const tarp=variant===1?m.vinyl:m.turquoise;
  decor(box,tarp,x,.027,z,4.8,.05,2.45);
  for(const s of [-1,1]){
    decor(box,tarp,x,.094,z+s*1.19,4.85,.07,.29,0,-s*.49);
    decor(box,tarp,x+s*2.35,.085,z,.2,.13,2.42);
  }
  for(let i=0;i<=variant;i++){
    const px=x+(i-variant/2)*1.31,pz=z+.22*Math.sin(i*4);
    decor(sphere,m.pile,px,.065,pz,variant? .88:1.65,.47+i*.07,.89,i*.2);
  }
  for(let i=0;i<3+variant;i++){
    const px=x-2.95-(i%2)*.63,pz=z+.78-Math.floor(i/2)*.81;
    const flat=i===2;
    decor(sphere,m.sack,px,flat?.34:.56,pz,.38,.59,.35,i*1.1,flat?1.57:.09);
    if(!flat){
      decor(cylinder,m.sack,px,1.14,pz,.13,.24,.13,0,Math.PI);
      decor(cylinder,m.bark,px,1.07,pz,.108,.05,.108);
    }
  }
  if(variant===0){
    solid(x+3.6,1.43,z,.15,2.86,.15,m.wood);
    decor(box,m.wood,x+3,2.79,z,1.52,.15,.15);
    decor(box,m.steel,x+2.5,2.51,z,.04,.55,.04);
    decor(cylinder,m.trim,x+2.5,2.15,z,.34,.17,.34,0,Math.PI/2);
    decor(cylinder,m.white,x+2.5,2.15,z+.1,.26,.04,.26,0,Math.PI/2);
    decor(box,m.cherry,x+2.5,2.24,z+.13,.025,.2,.025);
    decor(box,m.steel,x+2.5,1.64,z,.035,.48,.035);
    decor(cylinder,m.steel,x+2.5,1.39,z,.48,.08,.48);
  }else{
    solid(x+3.1,.28,z,.95,.56,2.86,m.wood);
    for(let i=-1;i<=1;i++){
      const pz=z+i*.94;
      decor(cylinder,i?m.drum:m.turquoise,x+3.1,1.1,pz,.43,1.08,.43,0,Math.PI);
      decor(cylinder,m.dark,x+3.1,1.65,pz,.44,.065,.44);
      decor(cylinder,m.pile,x+3.1,1.7,pz,.37,.06,.37);
    }
  }
}

function farm(world,ctx){
  const {cx,cz,originX:X,originZ:Z,decor,solid,building,variation:r}=ctx;
  const {materials:m,box,foliagePlane:plane}=world,coffee=world.map==='cafe';
  const shade=(x,z,w,d)=>decor(plane,m.shade,x,.006,z,w,d,1,0,-Math.PI/2);
  function plant(x,z,h,w,mat){
    const angle=r(0,Math.PI);
    for(let i=0;i<3;i++)decor(plane,mat,x,h*.489,z,w,h,1,angle+i*Math.PI/3);
    if(mat===m.coffee){
      for(let k=0;k<3;k++){
        const span=w*(1.13-k*.19);
        decor(plane,m.branch,x,h*(.37+.225*k),z,span,span,1,angle+k*1.43,-1.41);
      }
    }
    shade(x+.12*h,z,w*1.45,w*1.1);
  }
  function tree(x,z){
    const h=r(8,15);
    solid(x,h*.17,z,.58,h*.34,.58,m.bark);
    plant(x,z,h,h*r(.68,.94),m.canopy);
    for(let i=0;i<4;i++)plant(x+r(-1.6,1.6),z+r(-1.5,1.5),r(.5,1.4),r(.8,1.7),m.understory);
  }
  const runway=!coffee&&cx===0&&Math.abs(cz)<=2;
  if(runway)airfield(world,ctx);
  // Bordes irregulares de pasto. Se dejan libres las dos huellas.
  for(let i=0;i<140;i++){
    const a=r(-18,18),b=(i%2?1:-1)*r(1.65,5.3);
    const x=X+(i<90?b+1.25*Math.sin((Z+a)*-.17):a);
    const z=Z+(i<90?a:b-1.4*Math.sin((X+a)*.22));
    const h=r(.18,.62);
    if(runway&&x>3)continue;
    for(let j=0;j<2;j++)decor(plane,m.grassClump,x,h*.45,z,h*r(2.1,3.6),h,1,r(-.4,.4)+j*1.57);
  }
  const cabin=cx===0&&cz===0||r(0,1)<.36;
  const side=cx===0&&cz===0?1:r(0,1)<.5?-1:1;
  const end=cx===0&&cz===0?-1:r(0,1)<.5?-1:1;
  for(const s of [-1,1])for(const t of [-1,1]){
    const x=X+s*10,z=Z+t*10;
    if(runway&&s===1)continue;
    if(runway&&(cz===0||cz===-2)){
      farmShed(world,ctx,x,z,t<0);
      harvestSite(world,ctx,x,Z+t*3.52,t<0?0:cz===0?1:2);
      orchardTree(world,ctx,x-5.9,z,t>0,t>0?6.6:4.6);
      orchardTree(world,ctx,x+3,z+t*5.95,t<0,t<0?7:4.2);
      continue;
    }
    if(cabin&&s===side&&t===end){
      const h=r(3,3.45);
      building(x,z,7,7,h,s);
      // Alero, vigas y marcos de las ventanas del lateral.
      decor(box,m.roofTin,x,h+.09,z,7.9,.14,7.9);
      for(const offset of [-2.3,0,2.3]){
        const wx=x-s*3.56;
        decor(box,m.dark,wx,1.5,z+offset,.1,1.24,1.18);
        for(const dz of [-.58,0,.58])decor(box,m.wood,wx-s*.1,1.5,z+offset+dz,.12,1.32,.085);
        for(const y of [.89,1.5,2.11])decor(box,m.wood,wx-s*.1,y,z+offset,.12,.09,1.26);
      }
      for(let i=-3;i<=3;i++)decor(box,m.wood,x,h-.13,z+i,7.8,.16,.13);
      shade(x,z,14,14);
      // Galería de madera con cubierta de zinc acanalado y baranda.
      const front=z-t*4.6;
      solid(x,.13,front,7.6,.26,2.3,m.wood);
      for(const offset of [-3.4,-1.15,1.15,3.4]){
        solid(x+offset,1.45,front-t*.9,.14,2.9,.14,m.wood);
      }
      for(const j of [-1,1]){
        decor(box,m.wood,x+j*2.28,.98,front-t*.9,2.24,.11,.12);
        for(let k=0;k<8;k++)decor(box,m.wood,x+j*(1.28+k*.28),.6,front-t*.9,.055,.68,.055);
      }
      decor(box,m.roofTin,x,2.99,front,7.95,.11,2.95,0,-t*.18);
      for(let k=-15;k<=15;k++)decor(box,m.roofTin,x+k*.25,3.06,front,.045,.06,2.95,0,-t*.18);
      for(let i=-9;i<=9;i++)decor(box,m.wood,x+i*.36,.53,z-t*3.54,.348,1.06,.08);
      if(t<0){
        decor(box,m.wood,x,1.16,z+3.6,1.26,2.32,.1);
        for(const j of [-1,1]){
          decor(box,m.glass,x+j*2.2,1.68,z+3.59,1.24,1.12,.08);
          decor(box,m.wood,x+j*2.2,1.68,z+3.65,.07,1.2,.08);
          decor(box,m.wood,x+j*2.2,1.68,z+3.65,1.32,.07,.08);
        }
      }
      if(coffee){
        solid(x,.42,z+t*5.65,6,.84,2,m.wood);
        decor(box,m.ochre,x,.86,z+t*5.65,5.8,.08,1.85);
      }
      tree(x-s*5.6,z+t*4.5);
      continue;
    }
    if(r(0,1)<.22&&!(cx===0&&cz===0)){
      for(let i=0;i<6;i++)tree(x+r(-5,5),z+r(-5,5));
      continue;
    }
    if(coffee){
      // Hileras en curva de nivel con pasos libres entre las matas.
      for(let row=-2;row<=2;row++)for(let j=-4;j<=4;j++){
        const u=j*1.38,curve=.92*Math.sin((x+u)*.34+cz);
        const h=r(1.48,2.03);
        plant(x+u+r(-.07,.07),z+row*2.52+curve+r(-.08,.08),h,h*.91,m.coffee);
      }
      for(const sign of [-1,1]){
        const guava=sign===s,tx=x+sign*6.25,tz=z+sign*t*3.6;
        const width=guava?4.1:4.8,y=guava?3.42:3.78;
        solid(tx,1.58,tz,.32,3.16,.32,m.bark);
        for(let k=0;k<3;k++)decor(plane,guava?m.guava:m.orange,tx,y,tz,width,guava?3.55:4.32,1,k*Math.PI/3);
        shade(tx,tz,width*1.38,width*1.18);
      }
      continue;
    }
    const variant=Math.abs(cx*7+cz*3+s*2+t);
    if(variant%5===0){
      harvestSite(world,ctx,x,z,variant%3);
      for(const side of [-1,1]){
        orchardTree(world,ctx,x+side*4,z+side*4,side===1,side===1?7:4.5);
        for(let i=-3;i<=3;i++)plant(x+i*1.5,z-side*5,r(1,1.5),1.35,m.shrub);
      }
      continue;
    }
    const across=r(0,1)<.35,lean=r(-.16,.16);
    for(let row=-2;row<=2;row++){
      const offset=row*2.38+r(-.23,.23);
      for(let j=-3;j<=3;j++){
        if(r(0,1)<.07)continue;
        const a=offset+j*lean+r(-.14,.14),b=j*1.65+r(-.19,.19);
        const px=x+(across?b:a),pz=z+(across?a:b),h=r(.97,1.78);
        plant(px,pz,h,h*r(.81,1.09),r(0,1)<.27?m.understory:m.shrub);
      }
    }
    if(variant%3===0)tree(x+s*5.96,z+t*6.14);
    else orchardTree(world,ctx,x+s*5.96,z+t*6.14,variant%3===1,variant%3===1?r(6,8):r(4,5));
    if(r(0,1)<.55)tree(x-s*4,z+t*6.5);
    for(let i=0;i<7;i++)plant(x+r(-5,5),z-t*r(5.6,6.7),r(.17,.54),r(.3,.75),m.understory);
  }
}

// Cordilleras de fondo. Se desplazan con la cámara y se pintan antes del pueblo.
function valley(world){
  const m=world.materials;
  for(const [key,color] of Object.entries({stucco:0xf4efe4,limewash:0xffedc3,clay:0x99543c,rose:0xd58b75,mint:0x93bca9,slate:0x706862}))
    m[key]=new THREE.MeshLambertMaterial({color});
  m.concrete=new THREE.MeshLambertMaterial({color:0xb9b7ae});
  m.sport=new THREE.MeshLambertMaterial({color:0x287e78});
  const net=document.createElement('canvas');net.width=net.height=64;
  const grid=net.getContext('2d');
  grid.fillStyle='#252e35';
  for(let i=0;i<64;i+=16){
    grid.fillRect(i,0,2,64);grid.fillRect(0,i,64,2);
  }
  const meshMap=new THREE.CanvasTexture(net);
  meshMap.wrapS=meshMap.wrapT=THREE.RepeatWrapping;
  meshMap.repeat.set(12,3);
  world.textures.push(meshMap);
  m.net=new THREE.MeshBasicMaterial({map:meshMap,alphaTest:.18,side:THREE.DoubleSide});
  const signs={school:'COLEGIO AGROPECUARIO DE APONTE',majorCouncil:'CABILDO MAYOR DE JUSTICIA',minorCouncil:'CABILDO MENOR'};
  for(const [key,title] of Object.entries(signs)){
    const sign=document.createElement('canvas');sign.width=768;sign.height=112;
    const pen=sign.getContext('2d');
    pen.fillStyle='#164a43';pen.fillRect(0,0,768,112);
    pen.fillStyle='white';pen.font='bold 70px sans-serif';pen.textAlign='center';
    pen.fillText(title,384,80,730);
    const label=new THREE.CanvasTexture(sign);label.colorSpace=THREE.SRGBColorSpace;
    world.textures.push(label);
    m[key]=new THREE.MeshBasicMaterial({map:label});
  }
  mountainRing(world);
}

export function mountainRing(world){
  const m=world.materials;
  const positions=[],colors=[],indices=[];
  const steps=192,rows=12;
  for(let layer=0;layer<2;layer++){
    const start=positions.length/3;
    for(let j=0;j<=rows;j++)for(let i=0;i<=steps;i++){
      const a=i*2*Math.PI/steps,f=j/rows,b=a+layer*2+.09*f;
      const ridge=23-layer*8+5*Math.cos(5*b)+3*Math.sin(11*b)+1.4*Math.cos(23*b)+.7*Math.sin(47*b);
      const radius=56-layer*13+f*10;
      positions.push(radius*Math.sin(a),-4+f*ridge,radius*Math.cos(a));
      const tint=.82+.13*Math.sin(37*b+j)+.09*Math.cos(61*b-j*2);
      const color=new THREE.Color(layer?0x466832:0x456754).multiplyScalar(tint);
      colors.push(color.r,color.g,color.b);
      if(i&&j){
        const k=start+j*(steps+1)+i;
        indices.push(k-steps-2,k-1,k,k-steps-2,k,k-steps-1);
      }
    }
  }
  const geo=world.valleyGeometry=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  m.ridges=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,depthWrite:false});
  const hills=new THREE.Mesh(geo,m.ridges);
  hills.renderOrder=-10;
  world.forest.add(hills);
}

// La explanada del colegio queda 3,6 m por debajo del pueblo.
// Los taludes laterales enlazan con el terreno de los sectores vecinos.
export function schoolHeight(x,z){
  return -Math.max(0,Math.min(3.6,(z-18)*.15,(126-z)*.3,(18-Math.abs(x))*.6));
}

export function terrainFloor(group,material,X,Z,height){
  const geo=new THREE.PlaneGeometry(36,36,36,36);
  geo.rotateX(-Math.PI/2);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++)p.setY(i,height(X+p.getX(i),Z+p.getZ(i))-.01);
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,material);
  mesh.position.set(X,0,Z);
  mesh.userData.rampGeometry=true;
  group.add(mesh);
}

function agriculturalSchool(world,{cz,decor,solid}){
  const {box,materials:m}=world,base=schoolHeight(0,72);
  const block=(mat,x,y,z,...size)=>decor(box,mat,x,base+y,z,...size);
  const wall=(x,y,z,...args)=>solid(x,base+y,z,...args);
  if(cz===1){
    const pitch=Math.atan(.15);
    decor(box,m.concrete,2,base/2,30,5.6,.06,24/Math.cos(pitch),0,pitch);
    for(const s of [-1,1]){
      const x=2+s*3;
      decor(box,m.wood,x,base/2+.93,30,.13,.14,24/Math.cos(pitch),0,pitch);
      for(let z=19;z<42;z+=3)solid(x,schoolHeight(x,z)+.5,z,.15,1,.15,m.wood);
      wall(2+s*4,2,47,.48,4,.48,m.mint);
    }
    block(m.concrete,2,0,48,6,.06,12);
    wall(-6.9,.66,47,9.8,1.32,.28,m.mint);
    wall(9,.66,47,6,1.32,.28,m.mint);
    wall(2,4,47,10,1.4,.4,m.trim);
    decor(world.foliagePlane,m.school,2,base+4,46.78,9.9,1.32,1,Math.PI);
    return;
  }
  if(cz===2){
    block(m.concrete,0,0,72,24,.06,36);
    for(const side of [-1,1]){
      const x=side*9;
      for(const z of [61,77]){
        wall(x,3.5,z,5.6,7,13,m.stucco);
        block(m.clay,x,7.1,z,6.4,.24,14);
        block(m.mint,x-side*2.87,3.55,z,.18,.54,13);
        for(const y of [1.7,5.25])for(let i=-2;i<=2;i++)
          block(i?m.glass:m.wood,x-side*2.84,y,z+i*2.52,.14,i?1.55:3,1.75);
        for(let i=-2;i<=2;i++)block(m.frame,x-side*3.56,1.76,z+i*3,.19,3.52,.19);
        block(m.mint,x-side*3.26,3.58,z,1.5,.19,13.4);
      }
      for(const z of [61,78]){
        block(m.grass,side*3,.06,z,2.6,.08,8);
        wall(side*3,.31,z,1.9,.55,.56,m.wood);
      }
    }
    return;
  }
  // Huerta en surcos, vivero abierto y corral de prácticas.
  block(m.concrete,0,0,102,2.4,.06,24);
  for(let i=0;i<5;i++){
    const x=-10.6+i*1.8;
    block(m.dryEarth,x,.1,102,1.1,.21,21);
    for(let j=0;j<15;j++)for(const yaw of [0,Math.PI/2])
      decor(world.foliagePlane,i%2?m.grassClump:m.shrub,x,base+.58,92+j*1.4,1.16,.94,1,yaw);
  }
  for(const x of [2,6.5,11])for(const z of [91,96,101]){
    wall(x,1.58,z,.15,3.16,.15,m.frame);
    wall(x,.71,z+12,.16,1.42,.16,m.wood);
  }
  for(const s of [-1,1]){
    block(m.mint,6.5,3.53,96+s*2.6,9.7,.14,5.4,0,s*.17);
    wall(6.5,.78,108+s*5,9,.18,.18,m.wood);
    wall(11,.78,108+s*2.5,.18,.18,5,m.wood);
    wall(2,.78,108+s*3.5,.18,.18,3,m.wood);
    wall(6.5+s*2,.48,96,1.3,.96,8,m.wood);
    for(let j=0;j<8;j++)decor(world.foliagePlane,m.shrub,6.5+s*2,base+1.38,92.5+j,1,.9,1);
  }
  wall(9,.29,108,1.5,.58,3,m.pavement);
  block(m.lake,9,.6,108,1.28,.04,2.8);
}

function aponte(world,{cx,cz,originX:X,originZ:Z,decor,solid,variation:r,building,tree}){
  const {box,materials:m}=world;
  const block=(mat,...args)=>decor(box,mat,...args);
  function roof(x,y,z,w,d,mat){
    for(const s of [-1,1])block(mat,x,y+.53,z+s*d/4,w+.65,.17,d*.52+.32,0,s*Math.atan(2/d));
  }
  function home(x,z,t){
    const h=r(0,1)<.32?5.8:3.1,front=z-t*4;
    const wall=[m.stucco,m.limewash,m.rose,m.mint][Math.floor(r(0,3.999))];
    solid(x,h/2,z,6.35,h,8,wall);
    roof(x,h,z,6.35,8,r(0,1)<.65?m.clay:m.slate);
    block(m.brick,x,.36,front-t*.04,6.35,.72,.09);
    block(m.wood,x,1.13,front-t*.1,1.43,2.26,.14);
    for(const dx of [-2,2])for(let y=1.55;y<h-.6;y+=2.65){
      block(m.dark,x+dx,y,front-t*.07,1.42,1.25,.12);
      block(m.trim,x+dx,y,front-t*.15,.07,1.25,.08);
      block(m.white,x+dx,y-.68,front-t*.16,1.64,.12,.36);
    }
    if(h>4){
      block(m.wood,x,3.99,front-t*.08,1.3,2.15,.12);
      block(m.trim,x,2.89,front-t*.56,5.9,.18,1.2);
      block(m.wood,x,3.68,front-t*1.1,5.9,.1,.1);
      for(let i=-6;i<=6;i++)block(m.wood,x+i*.47,3.3,front-t*1.1,.06,.8,.06);
    }
  }
  const paint=(x,z,w,d)=>block(m.white,x,.075,z,w,.012,d);
  function court(x,z,w,d,surface=m.sport){
    block(surface,x,.044,z,w+1.2,.044,d+1.2);
    for(const s of [-1,1]){
      paint(x+s*w/2,z,.09,d);
      paint(x,z+s*d/2,w,.09);
    }
    paint(x,z,.09,d);
  }
  function cabildo(x,z,major){
    const w=major?15:10,front=z+3.5,wall=major?m.limewash:m.stucco;
    // Salón abierto al corredor, con entrada central y ventanas laterales.
    block(m.pavement,x,.012,z+1,w+.9,.044,9.6);
    solid(x,2,z-3.4,w,4,.2,wall);
    for(const side of [-1,1]){
      solid(x+side*(w/2-.1),2,z,.2,4,7,wall);
      const wing=w/2-1.25,wx=x+side*(1.25+wing/2);
      solid(wx,2,front-.1,wing,4,.2,wall);
      block(m.mint,wx,.47,front+.03,wing,.9,.08);
      block(m.wood,wx,1.91,front+.05,wing*.68,1.76,.12);
      block(m.glass,wx,1.91,front+.12,wing*.61,1.52,.06);
      block(m.wood,wx,1.91,front+.17,.09,1.52,.06);
      for(const offset of [1.6,w/2-.24])solid(x+side*offset,1.82,front+1.67,.21,3.64,.21,m.wood);
      solid(x+side*(w/2-1),.31,z,.62,.62,4,m.wood);
    }
    solid(x,3.54,front-.1,2.5,.92,.2,wall);
    solid(x,.5,z-1.9,w*.52,1,1,m.wood);
    roof(x,4,z,w,7,m.clay);
    block(m.clay,x,3.81,front+1.02,w+.8,.18,2.65,0,.18);
    const width=major?9:6.5;
    block(m.wood,x,3.14,front+1.85,width+.22,1.04,.15);
    decor(world.foliagePlane,major?m.majorCouncil:m.minorCouncil,x,3.14,front+1.94,width,.9,1);
  }
  if(cx===0&&cz===-1){
    cabildo(2,-31,true);
    block(m.concrete,2,.01,-20.5,28,.04,5);
    block(m.pavement,2,.01,-24.2,10,.04,2.4);
    for(const x of [-14,-7,0,7,14])home(x,-46,-1);
    for(const z of [-23,-32])tree(-11,z);
    return;
  }
  if(cx===0&&cz>=1&&cz<=3)return agriculturalSchool(world,{cz,decor,solid});
  if((cx===1||cx===2)&&cz===0){
    if(cx===1){
      cabildo(25,-12,false);
      block(m.pavement,22,.01,-4,8,.04,5.4);
    }
    block(m.dust,X,.01,1,36,.04,4.6);
    for(const side of [-1,1]){
      block(m.sandTrack,X,.034,1+side*.92,36,.006,.46);
      for(let i=-2;i<=2;i++){
        if(cx===1&&side<0&&i<0)continue;
        const x=X+i*7;
        tree(x,1+side*r(5,8));
        if(cx===1)home(x,side*13,side);
        else tree(x+r(-2,2),side*r(11,15));
      }
    }
    return;
  }
  if(cx===3&&cz===0){
    block(m.pavement,X,.01,0,36,.04,36);
    court(X,0,26,15);
    for(let i=0;i<36;i++){
      const a=i*Math.PI/18;
      block(m.white,X+2.75*Math.sin(a),.077,2.75*Math.cos(a),.52,.012,.09,-a);
    }
    const tiers=[m.goldSeat,m.azure,m.redSeat];
    function stand(x,z,side,length,end=false){
      tiers.forEach((color,i)=>{
        const h=.42*(i+1),offset=side*i*.81;
        const px=x+(end?offset:0),pz=z+(end?0:offset);
        const w=end?.81:length,d=end?length:.81;
        solid(px,h/2,pz,w,h,d,m.pavement);
        block(color,px,h+.026,pz,w,.065,d);
        block(color,px-(end?side*.41:0),h-.12,pz-(end?0:side*.41),end?.035:w,.26,end?d:.035);
      });
    }
    for(const s of [-1,1]){
      const gx=X+s*13;
      paint(gx-s*3.6,0,.09,8);
      for(const t of [-1,1]){
        paint(gx-s*1.8,t*4,3.6,.09);
        solid(gx,1,t*1.5,.11,2,.11,m.frame);
        block(m.frame,gx+s*.5,.08,t*1.5,1,.09,.09);
        decor(world.foliagePlane,m.net,gx+s*.5,1,t*1.5,1,2,1);
        stand(X+s*14.6,t*6,s,6,true);
      }
      block(m.frame,gx,2,0,.11,.11,3.12);
      decor(world.foliagePlane,m.net,gx+s,1,0,3,2,1,Math.PI/2);
      stand(X+s*9,-9.3,-1,6);
      stand(X+s*7,9.3,1,12);
      // Pórticos con tirante horizontal y montantes bajo la cubierta.
      for(let i=-3;i<=3;i++){
        const x=X+i*5.55;
        solid(x,4.65,s*16.8,.36,9.3,.36,m.frame);
        block(m.frame,x,10.75,s*8.7,.28,.32,17.75,0,s*.17);
        for(let j=1;j<5;j++){
          const h=3.25-j*.59;
          block(m.frame,x,9+h/2,s*j*3.45,.14,h,.14);
        }
        if(s===1)block(m.frame,x,9,0,.26,.28,34);
      }
      block(m.azure,X,11.08,s*8.85,35.8,.25,18,0,s*.17);
      block(m.frame,X,9.35,s*17.5,35.8,.36,.25);
      for(let j=1;j<=5;j++)block(m.frame,X,12.16-j*.54,s*j*3.15,35,.15,.15);
      // Vestuarios con entradas abiertas al pasillo tras las gradas.
      const x=X+s*8;
      solid(x,1.6,16.7,7,3.2,.2,m.frame);
      for(const t of [-1,1]){
        solid(x+t*3.4,1.6,14.8,.2,3.2,4,m.frame);
        solid(x+t*2.15,1.6,12.9,2.5,3.2,.2,m.frame);
        block(m.azure,x+t*2.15,.56,12.78,2.5,1.12,.06);
      }
      block(m.azure,x,2.87,12.78,7,.65,.16);
      block(m.azure,x,3.26,14.8,7.4,.16,4.45);
      solid(x,.24,16,5,.48,.58,m.wood);
    }
    // Tarima, escalones, telón, altavoces y barra de luces.
    solid(X,.62,-13.5,11,1.24,5,m.wood);
    for(let i=0;i<3;i++)solid(X,.16*(i+1),-9.75-i*.5,4,.32*(i+1),.5,m.pavement);
    solid(X,3.45,-16,11,4.5,.18,m.azure);
    block(m.frame,X,5.8,-11.5,11,.19,.18);
    for(const side of [-1,1]){
      block(m.frame,X+side*5.3,3.5,-11.5,.18,4.6,.18);
      solid(X+side*4.6,2.25,-11.7,1.1,2,.85,m.dark);
      for(const y of [1.85,2.68])decor(world.cylinder,m.trim,X+side*4.6,y,-11.24,.4,.1,.4,0,Math.PI/2);
    }
    for(let i=-4;i<=4;i++)decor(world.cylinder,tiers[(i+4)%3],X+i,5.55,-11.4,.24,.42,.24,0,-.6);
    return;
  }
  if(cx===0&&cz===0){
    block(m.pavement,0,0,0,36,.04,36);
    // La iglesia y el colegio comparten el eje del sendero del parque.
    for(const s of [-1,1]){
      block(m.concrete,2,.032,3+s*9.25,28,.02,3.4);
      block(m.concrete,2+s*12.3,.032,3,3.4,.02,15.1);
      block(m.grass,2+s*5.8,.04,-2.25,9,.05,4.15);
      for(const k of [3,9])tree(2+s*k,-2.45);
      solid(2+s*6,.29,-1.15,2.8,.51,.57,m.wood);
      block(m.wood,2+s*6,.79,-1.42,2.8,.55,.1);
      for(let i=0;i<7;i++)decor(world.sphere,i%2?m.cherry:m.ochre,2+s*(4.5+i*.5),.29,-3.55,.23,.28,.23);
    }
    block(m.concrete,2,.032,15.975,5,.02,4.05);
    block(m.concrete,17,.032,1,2,.02,4);
    court(2,5,18,9,m.dust);
    for(const s of [-1,1]){
      paint(2+s*3,5,.09,9);
      solid(2,1.31,5+s*5,.12,2.62,.12,m.blue);
    }
    decor(world.foliagePlane,m.net,2,1.96,5,10,1,1,Math.PI/2);
    block(m.white,2,2.46,5,.07,.08,10);
    block(m.white,2,1.46,5,.045,.05,10);
    // Iglesia con campanario escalonado frente a la plaza.
    solid(2,2.65,-13,10,5.3,8,m.limewash);
    roof(2,5.3,-13,10,8,m.slate);
    solid(2,3.35,-9,3.85,6.7,1.36,m.limewash);
    block(m.wood,2,1.58,-8.29,2.14,3.16,.12);
    decor(world.cylinder,m.wood,2,3.1,-8.29,1.09,.13,1.09,0,Math.PI/2);
    for(const s of [-1,1]){
      block(m.white,2+s*1.64,3,-8.25,.29,6,.28);
      block(m.dark,2+s*3.5,3.2,-8.94,.69,1.83,.15);
    }
    for(const y of [6.6,8.8])block(m.white,2,y,-9,y===6.6?4.3:3,.25,2.48);
    block(m.limewash,2,7.7,-9,2.55,2.12,2);
    block(m.dark,2,7.68,-7.97,1.17,1.57,.1);
    decor(world.cylinder,m.ochre,2,7.58,-7.79,.43,.68,.43);
    block(m.wood,2,9.84,-9,.14,2,.14);
    block(m.wood,2,10.14,-9,1.17,.14,.14);
    for(const x of [-14,-7,9,15])tree(x,16);
    home(-14.7,-13,-1);
    for(const x of [-10.3,14.3])block(m.concrete,x,.032,-13.475,3.4,.02,9.05);
    for(const z of [-5,6])tree(-15,z);
    return;
  }
  for(const s of [-1,1])for(const t of [-1,1]){
    const x=X+s*10,z=Z+t*10;
    if(Math.max(Math.abs(cx),Math.abs(cz))>1&&r(0,1)<.72){
      for(let i=0;i<5;i++)tree(x+r(-5,5),z+r(-5,5));
    }else if(s===1&&t===1)building(x,z,8,8,3.4,-s);
    else for(const dx of [-3.36,3.36])home(x+dx,z,t);
  }
}

// El ancho del cauce varía suavemente y coincide en los bordes de sector.
export function riverBed(x,z){
  const distance=Math.abs(z+36-1.7*Math.sin(x*.12));
  return -Math.max(0,Math.min(.47,(11-distance)*.16));
}

function riverMaterials(world){
  const m=world.materials;
  m.limeHouse=new THREE.MeshLambertMaterial({color:0x93c8ad});
  let seed=193;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  for(const key of ['river','falls','foam']){
    const vertical=key==='falls',foam=key==='foam';
    const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
    const c=canvas.getContext('2d');
    c.fillStyle=vertical?'#86cadcb0':foam?'#dbf9ff46':'#167071ac';
    c.fillRect(0,0,512,512);
    for(let i=0;i<1800;i++){
      const x=rand()*512,y=rand()*512,len=foam?rand()*15:12+rand()*126;
      c.strokeStyle=i%5?'#edffff':'#337e88';
      c.globalAlpha=rand()*(vertical?.48:foam?.86:.27);
      c.lineWidth=.6+rand()*(foam?6:3);
      for(const shift of [0,-512]){
        c.beginPath();
        if(vertical){c.moveTo(x,y+shift);c.lineTo(x+rand()*2,y+shift+len)}
        else{c.moveTo(x+shift,y);c.quadraticCurveTo(x+shift+len*.5,y+5,x+shift+len,y)}
        c.stroke();
      }
    }
    const map=new THREE.CanvasTexture(canvas);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.repeat.set(vertical?1:foam?2:5,vertical?2:foam?1:3);
    world.textures.push(map);
    m[key]=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:THREE.DoubleSide,opacity:vertical?.92:foam?.91:.8});
  }
  for(const [key,color] of Object.entries({yellowHouse:0xe1b451,redHouse:0xb74938,blueHouse:0x4989a2,creamHouse:0xffedcc}))
    m[key]=new THREE.MeshLambertMaterial({color});
  m.lampGlobe=new THREE.MeshBasicMaterial({color:0xffdda6});
  m.fountain=new THREE.MeshLambertMaterial({color:0x48d5eb,emissive:0x1575bc});
  // Cortina curva que se separa del saliente y se ensancha hacia el pie.
  const sheet=world.fallSheet=new THREE.PlaneGeometry(1,1,8,18);
  const p=sheet.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),drop=.5-p.getY(i);
    p.setXYZ(i,x*(.82+.52*drop),p.getY(i),Math.sqrt(drop)*.92+.07*Math.sin(x*11+drop*5));
  }
  sheet.computeVertexNormals();
  world.fallTime={value:0};
  m.cascade=new THREE.MeshBasicMaterial({map:m.falls.map,transparent:true,depthWrite:false,side:THREE.DoubleSide});
  m.cascade.onBeforeCompile=shader=>{
    shader.uniforms.fallTime=world.fallTime;
    shader.vertexShader='varying vec2 sheetUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      sheetUV=uv;`);
    shader.fragmentShader='varying vec2 sheetUV; uniform float fallTime;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      float v=clamp(1.-sheetUV.y,0.,1.);
      float u=sheetUV.x+.024*sin(13.*v+fallTime*3.)+.014*cos(23.*v-fallTime*6.);
      float streak=texture2D(map,vec2(u,sqrt(v)*1.5-fallTime*1.35)).r;
      float detail=texture2D(map,vec2(u*2.9+v*.06,sqrt(v)*2.-fallTime*1.86)).g;
      float spray=smoothstep(.63,1.,v);
      float edge=smoothstep(0.,.13,min(u,1.-u));
      diffuseColor=vec4(mix(vec3(.13,.34,.39),vec3(.88,.98,1.),clamp(streak*.62+detail*.32+spray*.39,0.,1.)),edge*(.36+streak*.54+spray*.1));`);
  };
  for(const [key,title] of [['eatery','RESTAURANTE · EL RÍO'],['tavern','BAR · LA PALMA'],
    ['founders','PARQUE DE LOS FUNDADORES'],['churchSign','NUESTRA SEÑORA DEL PERPETUO SOCORRO'],
    ['cafeSign','CAFÉ DEL VALLE'],['marketSign','MERCADO CAMPESINO'],['pharmacy','DROGUERÍA'],
    ['hotelSign','HOTEL LA HORMIGA'],['bakery','PANADERÍA'],['oasisSign','ESTADERO EL OASIS'],['cacaoSign','SENDERO DEL CACAO']]){
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=128;
    const c=canvas.getContext('2d');
    c.fillStyle=key==='eatery'?'#853a22':'#142c46';c.fillRect(0,0,768,128);
    c.fillStyle='#ffedab';c.font='bold 70px sans-serif';c.textAlign='center';c.fillText(title,384,89,730);
    const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
    world.textures.push(map);m[key]=new THREE.MeshBasicMaterial({map});
  }
}

export function animateRiver(m,time){
  m.river.map.offset.x=-time*.19;
  m.falls.map.offset.y=time*.93;
  m.foam.map.offset.x=-time*.47;
  m.foam.opacity=.84+.11*Math.sin(time*5);
}

function laHormiga(world,{cx,cz,originX:X,originZ:Z,decor,solid,rock,variation:r}){
  const {box,sphere,cylinder,materials:m,foliagePlane:plane}=world;
  const block=(mat,...v)=>decor(box,mat,...v);
  function palm(x,z){
    const h=r(6,10);
    solid(x,h/2,z,.32,h,.32,m.bark);
    decor(cylinder,m.bark,x,h/2,z,.3,h,.3);
    for(let j=0;j<3;j++)decor(plane,m.palm,x,h,z,8,5.5,1,j*Math.PI/3);
    for(let j=0;j<5;j++)decor(sphere,m.dark,x+.31*Math.sin(j*2),h-.52,z+.31*Math.cos(j*2),.13,.46,.13);
    decor(plane,m.shade,x,.006,z,7,6,1,0,-Math.PI/2);
  }
  function foliage(x,z){
    const h=r(.8,1.75);
    for(let j=0;j<3;j++)decor(plane,m.heliconia,x,h*.49,z,h,h,1,j*Math.PI/3);
  }
  function sign(mat,x,y,z,w,h=1){
    block(m.dark,x,y,z,w+.14,h+.14,.12);
    decor(plane,mat,x,y,z+.075,w,h,1);
  }
  function street(){
    block(m.pavement,X,0,Z,36,.03,36);
    block(m.road,X,.023,Z,36,.014,6.8);
    block(m.road,X,.026,Z,6.8,.014,36);
    for(const side of [-1,1]){
      for(const d of [7,12,17]){
        block(m.marking,X+side*d,.04,Z,2,.012,.11);
        block(m.marking,X,.04,Z+side*d,.11,.012,2);
      }
      for(let i=-2;i<=2;i++)block(m.marking,X+i,.041,Z+side*4,.51,.015,1.7);
    }
  }
  function shop(x,z,t,index){
    const floors=1+Math.floor(r(0,2.99)),h=floors*3.1,f=z-t*4.9;
    const paint=[m.limeHouse,m.yellowHouse,m.redHouse,m.creamHouse,m.blueHouse][index%5];
    solid(x,h/2,z,9.6,h,9.8,paint);
    block(m.trim,x,h+.12,z,10,.24,10.2);
    for(const s of [-1,1]){
      block(m.glass,x+s*2.75,1.38,f-t*.05,3.15,2.15,.12);
      block(m.wood,x+s*1.1,1.4,f-t*.12,.14,2.8,.2);
      for(let y=4.6;y<h;y+=3.1){
        block(m.glass,x+s*2.3,y,f-t*.07,2.8,1.76,.16);
        block(m.glass,x+s*4.84,y,z,.16,1.76,3);
      }
    }
    block(m.dark,x,1.26,f-t*.06,1.96,2.52,.14);
    if(floors>1){
      block(m.creamHouse,x,3.22,f-t*.64,10,.19,1.6);
      block(m.steel,x,4.16,f-t*1.34,9.7,.09,.09);
      for(let i=-5;i<=5;i++)block(m.steel,x+i*.93,3.7,f-t*1.34,.06,.94,.06);
    }
    for(let i=-4;i<=4;i++)block(i%2?m.creamHouse:m.redHouse,x+i,2.8,f-t*.88,.99,.12,1.86,0,-t*.15);
    const label=[m.cafeSign,m.marketSign,m.pharmacy,m.hotelSign,m.bakery][index%5];
    decor(plane,label,x,2.41,f-t*1.82,6.5,.66,1,t>0?Math.PI:0);
    block(m.dark,x,2.41,f-t*1.74,6.6,.74,.1);
    if(index%2)decor(cylinder,m.dark,x+2,h+1,z+1,.86,1.65,.86);
  }
  if(cz===0&&cx===1){
    // Parque de los Fundadores y templo al norte de la explanada.
    block(m.pavement,X,0,Z,36,.04,36);
    block(m.road,X,.03,15,36,.016,6);
    for(const s of [-1,1]){
      block(m.road,X+s*15,.032,-3,6,.016,30);
      for(const t of [-1,1]){
        const x=X+s*8,z=2+t*6;
        block(m.grass,x,.065,z,6,.09,6);
        palm(x,z);foliage(x+s*2,z-1);
        solid(x,.39,z-t*2.7,4,.74,.54,m.wood);
        solid(x+s*3,2.1,z,.15,4.2,.15,m.steel);
        decor(sphere,m.lampGlobe,x+s*3,4.3,z,.39,.46,.39);
      }
    }
    solid(X,.27,2,4.6,.54,4.6,m.pavement);
    decor(cylinder,m.fountain,X,.56,2,2.4,.13,2.4);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      decor(cylinder,m.fountain,X+Math.sin(a)*.87,1.4,2+Math.cos(a)*.87,.055,2.32,.055,a,-.78);
    }
    decor(sphere,m.foam,X,2.35,2,.61,.51,.61);
    sign(m.founders,X,1.17,5.2,7,.86);
    for(const side of [-1,1])solid(X+side*3,.41,5.2,.13,.82,.13,m.wood);
    solid(X,3.45,-12.6,15,6.9,9.4,m.creamHouse);
    for(const s of [-1,1]){
      block(m.redHouse,X+s*4,8.1,-12.6,10,.17,8.65,Math.PI/2,s*.33);
      solid(X+s*6.3,5,-8,2.65,10,2.9,m.creamHouse);
      block(m.dark,X+s*6.3,8.54,-6.5,1.52,2.07,.12);
      decor(cylinder,m.ochre,X+s*6.3,8.45,-6.33,.54,1,.54);
      block(m.redHouse,X+s*6.3,10.2,-8,3.16,.44,3.4);
      for(let i=0;i<3;i++)block(m.glass,X+s*(2.35+i*.88),3.88,-7.84,.59,4.8,.12);
    }
    for(let i=0;i<8;i++)block(m.creamHouse,X,7+i*.31,-12.6,15-i*1.82,.32,9.4);
    block(m.wood,X,1.87,-7.81,3.2,3.75,.19);
    sign(m.churchSign,X,5.42,-7.68,9.6,.86);
    block(m.wood,X,9.84,-7.66,.19,3.4,.2);
    block(m.wood,X,10.43,-7.65,1.8,.19,.21);
    return;
  }
  if(cz===0&&cx===-1){
    street();
    for(const s of [-1,1])for(const t of [-1,1]){
      const x=X+s*10,z=t*10;
      for(let i=-1;i<=1;i++){
        const px=x+i*3.9;
        solid(px,.49,z,3.44,.98,1.64,m.wood);
        for(const d of [-1,1])block(m.bark,px+d*1.55,1.52,z,.1,3,.12);
        for(let k=-2;k<=2;k++)block(k%2?m.creamHouse:s>0?m.redHouse:m.blueHouse,px+k*.74,3,z,.74,.15,3.76);
        for(let k=-2;k<=2;k++)decor(sphere,[m.cherry,m.ochre,m.leavesLight][i+1],px+k*.49,1.19,z,.31,.28,.48);
      }
    }
    sign(m.marketSign,X-10,2.4,-8,8);
    return;
  }
  if(cz===0&&cx===0){
    block(m.dryEarth,0,0,0,4,.03,36);
    block(m.road,0,.022,15,36,.016,6);
    for(const s of [-1,1]){
      for(let i=-2;i<=1;i++){palm(s*r(5,8),i*7);foliage(s*4,i*7+1)}
      shop(s*12,-9,-1,s+2);
      block(m.grass,s*12,.02,5,10,.05,11);
      for(let i=0;i<4;i++)foliage(s*12,1+i*2);
    }
    sign(m.founders,8,2.1,10,6,.84);
    for(const x of [5.2,10.8])solid(x,1,10,.14,2,.14,m.wood);
    return;
  }
  if(cz===-1&&Math.abs(cx)===2){
    // Dos pasos paralelos sobre la quebrada.
    decor(plane,m.river,X,-.018,Z,36,27,1,0,-Math.PI/2);
    for(const s of [-1,1]){
      const x=X+s*4.5;
      solid(x,.045,Z,6.5,.28,36,m.road);
      for(const side of [-1,1]){
        const edge=x+side*3.1;
        solid(edge,.86,Z,.13,.14,31,m.steel);
        for(let i=-5;i<=5;i++)block(m.ochre,edge,.53,Z+i*3,.15,.89,.15);
        for(const offset of [-9,0,9])block(m.pavement,edge,-.22,Z+offset,.48,.73,.48);
      }
      for(let i=-4;i<=4;i++)block(m.marking,x,.195,Z+i*4,.13,.02,2.15);
      palm(X+s*13,-21);foliage(X+s*11,-23);
    }
    return;
  }
  if(cz===-2&&cx===0){
    sign(m.oasisSign,0,3,-61,8,1.25);
    for(const s of [-1,1]){
      solid(s*3.7,1.5,-61,.24,3,.24,m.bark);
      for(const t of [-1,1]){
        const x=s*10,z=Z+t*7;
        for(const a of [-1,1])for(const b of [-1,1])solid(x+a*3,1.7,z+b*3,.18,3.4,.18,m.wood);
        for(const a of [-1,1])block(m.wood,x,4,z+a*1.9,8,.23,4.45,0,a*.38);
        solid(x,.48,z,4,.96,1.35,m.wood);
        for(const a of [-1,1])solid(x,.29,z+a*1.31,4,.58,.48,m.wood);
      }
      palm(s*5,-73);
    }
    return;
  }
  if(cz===-3&&Math.abs(cx)<=1){
    block(m.dryEarth,X,0,Z,4,.03,36);
    sign(m.cacaoSign,X+6,2,Z+12,7);
    for(const side of [-1,1])solid(X+6+side*3,.8,Z+12,.14,1.6,.14,m.wood);
    for(const s of [-1,1])for(let i=0;i<3;i++)for(let j=-2;j<=2;j++){
      const x=X+s*(4.5+5*i),z=Z+6*j;
      solid(x,1.64,z,.3,3.28,.3,m.bark);
      for(let k=0;k<3;k++)decor(plane,m.inga,x,3.44,z,4.4,3.62,1,k*Math.PI/3);
      for(let k=0;k<5;k++)decor(sphere,k%2?m.ochre:m.redHouse,x+.21*Math.cos(k*2),1.25+k*.28,z+.21*Math.sin(k*2),.13,.27,.13);
    }
    return;
  }
  if((cz>=2&&cz<=3&&Math.abs(cx)<=3)||(cz===0&&Math.abs(cx)>=2)||(cz===1&&Math.abs(cx)>2)||(cz===-2&&Math.abs(cx)===2)){
    street();
    if(Math.abs(cx)===2&&(cz===0||cz===-2)){
      const approach=cz===0?-1:1;
      block(m.road,X,.032,Z+approach*9,15.5,.01,18);
    }
    for(const s of [-1,1])for(const t of [-1,1]){
      const index=Math.abs(cx*5+cz*3+s+2*t);
      shop(X+s*11,Z+t*11,t,index);
      if(index%3&&!(Math.abs(cx)===2&&(cz===0||cz===-2)))palm(X+s*5,Z+t*13);
      if(index%2&&!(Math.abs(cx)===2&&(cz===0||cz===-2)))foliage(X+s*6,Z+t*7);
    }
    return;
  }
  if(cz===-1){
    const ends=Math.abs(cx)===world.mapLimits.x;
    decor(plane,m.river,X+(ends?Math.sign(cx)*32:0),-.018,-36,ends?100:36,27,1,0,-Math.PI/2);
    for(let i=-3;i<=3;i++){
      const x=X+i*5,h=r(12,19);
      rock(x,-51,7,h,7);
      decor(sphere,m.leaves,x,h*.9,-51,4,2.6,3.8);
      for(let j=0;j<3;j++)decor(plane,m.canopy,x,h+2,-51,9,10,1,j*Math.PI/3);
      if(Math.abs(x)>7&&Math.abs(x-14)>3){
        rock(x,-46,r(3,6),r(3,8),5);
        foliage(x,-44);
      }
    }
    if(cx===0){
      // Cortinas escalonadas, con un saliente y espuma al pie de cada salto.
      rock(0,-49,15,18,6);
      for(let i=-5;i<=5;i++){
        const x=i*1.14,h=16.3-.12*i*i,z=-45.7+Math.cos(i*1.6)*.4;
        const ledge=5.5+Math.sin(i)*.8;
        decor(world.fallSheet,m.cascade,x,(h+ledge)/2,z-.8,1.88,h-ledge+.8,2.38);
        rock(x,z+.2,2.3,ledge+1,2.5);
        decor(world.fallSheet,m.cascade,x,ledge/2,z+1.18,1.82,ledge+.74,1.98);
        for(let k=0;k<3;k++){
          const size=r(.26,.72);
          decor(sphere,m.foam,x+r(-.62,.62),r(.19,1.12),z+3.1,size,size*.9,size*.84);
        }
        decor(sphere,m.foam,x,.24,z+2.86,1.36,r(.5,1.1),1.45);
        decor(plane,m.foam,x,.018,z+3.7,2.3,r(2,4),1,0,-Math.PI/2);
      }
    }
    for(let i=0;i<27;i++){
      const x=X+r(-17,17),z=r(-42,-29);
      if(Math.abs(x)<2.8||Math.abs(x-14)<2||Math.abs(z+36)<1.7)continue;
      const size=r(.32,1.7);
      if(size>1.12)rock(x,z,size,.66*size,size*.8);
      else decor(sphere,m.rock,x,riverBed(x,z)+.06,z,size*.5,size*.31,size*.42);
      decor(plane,m.foam,x+.66,.002,z,1.35,.44,1,0,-Math.PI/2);
    }
    for(let i=-3;i<=3;i++){
      const x=X+i*5;
      if(Math.abs(x)<3)continue;
      if(i%2)palm(x,-21);
      foliage(x,-23);foliage(x+1.3,-22);
    }
    return;
  }
  if(cz===1&&Math.abs(cx)===2){
    block(m.road,X,.024,34,36,.012,4);
    for(const s of [-1,1])for(let i=-1;i<=1;i++){
      const x=X+i*11,z=35+s*11,h=i===0?6:3.3;
      solid(x,h/2,z,8,h,8,i===0?m.limeHouse:m.ochre);
      for(const side of [-1,1]){
        block(m.roofTin,x,h+.6,z+side*2.12,9,.18,4.5,0,side*.26);
        for(let y=1.7;y<h;y+=2.8)block(m.glass,x+side*2.4,y,z-s*4.05,1.7,1.33,.13);
      }
      block(m.wood,x,1.15,z-s*4.08,1.5,2.3,.18);
      block(m.brick,x,2.78,z-s*4.6,7.5,.14,1.6);
      foliage(x+3,z-s*5);
      if(i!==1)palm(x+5.5,z);
    }
    return;
  }
  if(cz===1&&Math.abs(cx)<=1){
    block(m.pavement,X,0,Z,36,.04,36);
    block(m.road,X,.024,34,36,.012,4);
    if(cx===0){
      block(m.road,0,.024,25,4,.012,14);
      for(const s of [-1,1]){
        const x=s*10,bar=s>0;
        // Locales abiertos hacia el parque, con barra y mesas exteriores.
        solid(x,2,51,13,4,.3,m.wood);
        for(const d of [-1,1]){
          solid(x+d*6.35,1.95,47,.3,3.9,8,m.brick);
          solid(x+d*6.35,1.83,41,.22,3.66,.22,m.wood);
        }
        block(bar?m.roofTin:m.brick,x,4.08,46,14,.26,11.6,0,-.09);
        solid(x,.58,48,9,1.16,.78,m.wood);
        block(m.trim,x,3.34,40.7,11,1.06,.2);
        decor(plane,bar?m.tavern:m.eatery,x,3.34,40.58,10.8,1,1,Math.PI);
        for(let j=-4;j<=4;j++)decor(cylinder,j%2?m.ochre:m.cherry,x+j,1.37,48,.09,.42,.09);
        for(const d of [-4,0,4]){
          solid(x+d,.45,43,.23,.9,.23,m.bark);
          block(m.wood,x+d,.93,43,2,.14,1.3);
          for(const dz of [-1,1])solid(x+d,.26,43+dz,1.7,.52,.42,m.wood);
        }
        for(let j=-1;j<=1;j++){
          block(m.grass,x+j*4,.05,25,3.7,.06,10);
          palm(x+j*4,24);foliage(x+j*4,26);
        }
        solid(x,.34,30,4,.64,.62,m.wood);
        block(m.wood,x,.86,30.26,4,.56,.15);
      }
    }else{
      const micro=cx===1,w=micro?26:18,d=micro?14:9;
      block(m.lake,X,.04,44,w+1,.03,d+1);
      block(m.white,X,.062,44,.1,.012,d);
      for(const s of [-1,1]){
        block(m.white,X+s*w/2,.062,44,.1,.012,d);
        block(m.white,X,.062,44+s*d/2,w,.012,.1);
        if(micro){
          for(const t of [-1,1])solid(X+s*13,1,44+t*1.5,.12,2,.12,m.white);
          block(m.white,X+s*13,2,44,.12,.12,3.12);
        }else solid(X,1.28,44+s*5,.12,2.56,.12,m.blue);
        block(m.grass,X+s*9,.04,25,15,.04,11);
        for(let i=-1;i<=1;i++){palm(X+s*9+i*5,25);foliage(X+s*9+i*5,27)}
        solid(X+s*9,.32,29,4,.64,.5,m.wood);
      }
      if(!micro){
        for(let i=0;i<=8;i++)block(m.white,X,1.44+i*.12,44,.026,.024,10);
        for(let i=-20;i<=20;i++)block(m.trim,X,1.92,44+i*.24,.02,1,.02);
      }
    }
    return;
  }
  for(const s of [-1,1])for(const t of [-1,1]){
    const x=X+s*10,z=Z+t*10;
    if(s===t)palm(x,z);
    else orchardTree(world,{decor,solid},x,z,false,r(4,6));
    for(let i=0;i<7;i++)foliage(x+r(-6,6),z+r(-6,6));
    rock(x+s*3,z-t*4,3,2.4,3);
  }
}

// El canal desemboca en la laguna. La misma cota se usa para el suelo y los pasos.
export function cochaHeight(x,z){
  const shore=z+24+3*Math.sin(x*.09)+1.2*Math.sin(x*.22);
  const bank=Math.min(shore,Math.abs(x)-6);
  const island=Math.hypot(x*.8,(z+69)*1.16);
  return Math.max(-.47,Math.min(0,bank*.22),Math.min(2.6,(11-island)*.3));
}

function lagoonMaterials(world){
  const m=world.materials;
  for(const [key,color] of Object.entries({coral:0xc63929,indigo:0x216db7,marigold:0xffb12e,jade:0x168675,
    ivory:0xfff5d8,plum:0x8748a4,cedar:0xa0542c,reed:0x859746,slateRoof:0x434952}))
    m[key]=new THREE.MeshLambertMaterial({color});
  const water=new THREE.MeshPhongMaterial({color:0x528ba0,specular:0xb4d5ed,shininess:46,transparent:true,opacity:.84,depthWrite:false});
  world.lagoonTime={value:0};
  water.onBeforeCompile=shader=>{
    shader.uniforms.lagoonTime=world.lagoonTime;
    shader.vertexShader='varying vec3 lakePos;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      lakePos=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
      #include <project_vertex>`);
    shader.fragmentShader='varying vec3 lakePos; uniform float lagoonTime;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=lakePos.xz;
      float t=lagoonTime;
      float swell=sin(p.y*4.2+p.x*.7+t+sin(p.x*.8-t*.6));
      float ripple=sin(p.y*13.+swell*2.+sin(p.x*3.1+t)+t*1.8);
      float light=smoothstep(0.68,1.,swell*.46+ripple*.54);
      float canal=smoothstep(-34.,-16.,p.y);
      float bank=canal*smoothstep(1.,5.8,abs(p.x)+ripple*.35);
      vec3 sky=mix(vec3(.085,.26,.39),vec3(.028,.105,.118),canal);
      vec3 reflection=mix(vec3(.22,.073,.035),vec3(.032,.115,.065),.5+.5*sin(p.y*.63+ripple*.23));
      diffuseColor.rgb=mix(sky,reflection,bank*.74)+vec3(.24,.32,.36)*light+.019*swell;
    `);
  };
  m.lagoon=water;
}

function cocha(world,{cx,cz,originX:X,originZ:Z,decor,solid,ramp,tree,variation:r}){
  const {materials:m,box,sphere,foliagePlane:plane}=world;
  const block=(mat,...args)=>decor(box,mat,...args);
  const colors=[m.coral,m.marigold,m.jade,m.indigo,m.ivory];
  function garden(x,z){
    for(let k=0;k<3;k++)decor(plane,m.grassClump,x,.38,z,1.65,.86,1,k*Math.PI/3);
    for(let k=0;k<5;k++){
      const h=r(.52,.93),px=x+r(-.57,.57),pz=z+r(-.32,.32);
      block(m.reed,px,h/2,pz,.025,h,.025);
      decor(sphere,k%3?m.plum:m.ivory,px,h,pz,.105,.13,.105);
    }
  }
  function cabin(x,z,side,index){
    const wall=colors[index%5],trim=index%2?m.ivory:m.marigold;
    const roof=[m.coral,m.slateRoof,m.indigo,m.cedar][index%4];
    const h=index%3===1?3.1:5.6,front=x-side*3.05;
    solid(x,h/2,z,6,h,7.6,m.wood);
    block(wall,front,h/2,z,.14,h,7.6);
    for(let k=-6;k<=6;k++)block(m.wood,front-side*.076,h/2,z+k*.58,.018,h,.035);
    for(const s of [-1,1]){
      block(wall,x,h/2,z+s*3.81,6,h,.08);
      block(roof,x,h+1.16,z+s*2.15,7.8,.2,4.94,0,s*.5);
      block(trim,front-side*.83,h+1.16,z+s*2.15,.15,.23,4.99,0,s*.5);
      for(const y of h>4?[1.59,4.19]:[1.59]){
        block(trim,front-side*.1,y,z+s*2.22,.12,1.64,1.68);
        block(m.glass,front-side*.18,y,z+s*2.22,.08,1.4,1.43);
        block(trim,front-side*.24,y,z+s*2.22,.06,1.4,.08);
        block(trim,front-side*.24,y,z+s*2.22,.06,.08,1.45);
      }
    }
    for(let i=0;i<8;i++)block(wall,x,h+.14+i*.28,z,6,.29,7.5-i*.94);
    block(m.cedar,front-side*.14,1.18,z,.15,2.36,1.42);
    if(h>4){
      block(m.wood,front-side*.66,2.83,z,1.55,.17,7.9);
      block(trim,front-side*1.35,3.78,z,.12,.12,7.85);
      for(let i=-8;i<=8;i++)block(trim,front-side*1.35,3.32,z+i*.47,.08,.92,.08);
    }
  }
  function launch(x,z,index){
    const color=colors[index%5];
    solid(x,.03,z,1.32,.55,5.3,color);
    for(const s of [-1,1]){
      block(m.ivory,x+s*.69,.4,z,.09,.33,5.4);
      block(color,x+s*.35,.18,z-3.08,.11,.71,1.15,s*.62);
      for(const end of [-1,1])block(m.ivory,x+s*.61,1,z+end*1.36,.07,1.21,.07);
    }
    for(const dz of [-2,-.8,.4,1.6])block(m.wood,x,.49,z+dz,1.28,.12,.45);
    block(m.glass,x,1,z-1.4,1.22,.91,.08,0,.26);
    block(color,x,1.66,z,1.7,.15,3.67);
    block(m.ivory,x,1.75,z,.51,.05,3.68);
    block(m.dark,x,.39,z+2.81,.5,.68,.46);
  }
  function bridge(z,covered){
    const height=x=>2.36*(1-x*x/100);
    const rail=covered?m.cedar:m.coral;
    for(let x=-10;x<10;x+=2){
      const a=height(x),b=height(x+2),y=(a+b)/2;
      ramp('x',x,x+2,z,2.55,a,b,false,m.wood);
      const tilt=Math.atan((b-a)/2),len=Math.hypot(2,b-a);
      for(const s of [-1,1]){
        const edge=z+s*1.2;
        solid(x,a+(covered?1.44:.54),edge,.11,covered?2.88:1.08,.11,rail);
        for(const dy of [.52,1.05])block(rail,x+1,y+dy,edge,.12,.13,len+.05,Math.PI/2,-tilt);
        if(covered){
          block(m.wood,x+1,y+2.81,edge,.14,.18,len+.08,Math.PI/2,-tilt);
          block(m.cedar,x+1,y+1.89,edge,.1,.1,Math.hypot(2,b-a+1.6),Math.PI/2,-Math.atan((b-a+1.6)/2));
        }
      }
      if(covered)block(m.coral,x+1,y+2.96,z,3.46,.18,len+.08,Math.PI/2,-tilt);
    }
    for(const x of [-5,5])for(const s of [-1,1])solid(x,.72,z+s*1.15,.21,2.35,.21,m.wood);
  }
  if(cz<0||cx===0){
    const extension=cz===-2?80:0;
    decor(plane,m.lagoon,X,-.029,Z-extension/2,36,36+extension,1,0,-Math.PI/2);
  }
  if(cz===-2){
    if(cx===0){
      for(let i=0;i<42;i++){
        const a=i*2.4,d=9*Math.sqrt((i+.5)/42),x=Math.sin(a)*d*1.2,z=-69+Math.cos(a)*d*.8;
        if(Math.abs(x)<1.6&&z>=-70)continue;
        const y=cochaHeight(x,z),h=r(3,7);
        solid(x,y+h*.21,z,.34,h*.42,.34,m.bark);
        for(let j=0;j<3;j++)decor(plane,m.canopy,x,y+h*.49,z,h*.96,h,1,j*Math.PI/3);
      }
    }
    return;
  }
  if(cz===-1){
    if(cx===0)for(const s of [-1,1]){
      solid(s*8,.02,-26,1.8,.22,15,m.wood);
      for(let i=0;i<8;i++)solid(s*8.78,.34,-19-i*2,.16,1.65,.16,m.cedar);
      launch(s*10,-29,s+2);
    }
    if(cx===1){
      // Mirador con pasarela, bancos y cubierta a dos aguas.
      solid(X,.015,-25,3,.25,14,m.wood);
      solid(X,.015,-35,8,.25,6,m.wood);
      for(const s of [-1,1]){
        for(let k=0;k<7;k++)solid(X+s*1.43,.45,-19-k*2,.13,1.78,.13,m.cedar);
        block(m.cedar,X+s*1.43,1.28,-25,.14,.14,14);
        for(const t of [-1,1])solid(X+s*3.6,1.53,-35+t*2.65,.22,4,.22,m.wood);
        block(m.coral,X,4.02,-35+s*1.75,9,.21,3.77,0,s*.32);
        solid(X+s*3,.41,-35,.63,.55,4,m.wood);
      }
    }
    for(let i=0;i<22;i++){
      const x=X+r(-17,17);
      if(cx===1&&Math.abs(x-X)<2)continue;
      if(Math.abs(x)<12)continue;
      const z=-24-3*Math.sin(x*.09)-1.2*Math.sin(x*.22);
      for(let j=0;j<3;j++)decor(plane,m.grassClump,x,r(.32,.67),z,1.9,1.45,1,j*Math.PI/3);
    }
    return;
  }
  if(cx===0){
    bridge(Z-10,cz!==1);
    for(const s of [-1,1]){
      block(m.pavement,s*8.1,.003,Z,4,.025,36);
      for(let i=0;i<4;i++)cabin(s*14,Z-13.5+i*9,s,i+cz*4+(s>0?2:0));
      for(let i=0;i<3;i++){
        const z=Z-3+i*7.6;
        launch(s*3.85,z,3*cz+i+(s>0?2:0));
        solid(s*5.38,.012,z,.96,.23,5.1,m.wood);
        garden(s*6.65,z+1);
      }
    }
    return;
  }
  for(const s of [-1,1]){
    if(Math.abs(cx)>=2){
      for(let k=0;k<10;k++){
        const x=X+s*r(2,17),z=Z+r(-16,16),h=r(1.1,2.35);
        for(let j=0;j<3;j++)decor(plane,m.frailejon,x,h*.49,z,h*.92,h,1,j*Math.PI/3);
      }
    }
    if(Math.abs(cx)===1&&cz===0){
      cabin(X+s*9,Z-9,-s,3+(s+1));
      garden(X+s*5,Z-4);
    }else for(let j=0;j<5;j++)tree(X+s*r(5,16),Z-r(3,15));
    for(let i=0;i<5;i++){
      const x=X+s*r(3,16),z=Z+r(3,15);
      decor(plane,m.grassClump,x,.61,z,2.3,1.35,1,r(0,3));
      if(i===0)garden(x,z);
      else tree(x,z);
    }
  }
}

export function landscape(world,ctx){
  if(world.map==='cocha')return cocha(world,ctx);
  if(world.map==='mocoa')return laHormiga(world,ctx);
  if(world.map==='aponte')return aponte(world,ctx);
  if(world.map==='cocal'||world.map==='cafe')return farm(world,ctx);
}

// A roadside sign with a timber frame and seasonal decorations.
export function landmark(world,decor,solid,x,z){
  const {materials:m,map,box,sphere}=world;
  if(world.rural){
    for(const side of [-1,1])solid(x+side*.94,.92,z,.12,1.84,.12,m.wood);
    solid(x,1.63,z,2.38,.79,.12,m.localSign);
    return;
  }
  solid(x,.42,z,4,.84,.85,m.brick);
  for(const s of [-1,1])decor(box,m.bark,x+s*1.76,1.55,z,.15,3.1,.15);
  solid(x,2.44,z,4.2,1.4,.18,m.localSign);
  if(['default','tambo','cartagena','bogota'].includes(map)){
    // Puestos de mercado con toldos, bandejas de dulces o pocillos.
    const stripe=map==='cartagena'?m.blue:map==='tambo'?m.leaves:m.cherry;
    for(let i=-4;i<=4;i++)decor(box,i%2?stripe:m.white,x+i*.5,3.25,z,.5,.16,1.55);
    for(let i=-1;i<=1;i++){
      const px=x+i*1.1;
      if(map==='bogota'){
        decor(world.cylinder,m.white,px,1.06,z,.24,.42,.24);
        decor(sphere,m.bark,px,1.28,z,.17,.02,.17);
        decor(box,m.ochre,px+.29,1.08,z,.16,.14,.1);
      }else{
        decor(box,m.bark,px,.91,z,1,.15,.74);
        for(let j=-2;j<=2;j++)decor(sphere,[m.ochre,m.cherry,m.leavesLight][i+1],px+j*.18,1.06,z,.12,map==='cartagena'?.07:.16,.18);
      }
    }
    return;
  }
  if(map==='medellin'||map==='ipiales'){
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12;
      decor(sphere,i%2?m.cherry:m.ochre,x+1.7*Math.cos(a),3.32+.48*Math.sin(a),z,.22,.18,.15);
    }
  }
  if(map==='blackout'||map==='peaje'){
    decor(box,m.steel,x,3.24,z,4.6,.16,1.2);
    for(const s of [-1,1])decor(box,m.streetLamp,x+s*1.6,3.15,z+.45,.58,.16,.2);
  }else{
    for(let i=-5;i<=5;i++){
      const px=x+i*.32;
      decor(sphere,m.leaves,px,.91,z,.29,.22,.32);
      decor(sphere,i%2?m.cherry:m.ochre,px,1.12,z+.18,.14,.14,.14);
    }
  }
}
