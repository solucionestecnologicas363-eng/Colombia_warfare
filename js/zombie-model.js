import * as THREE from '../vendor/three/three.module.min.js';

// One indexed mesh per moving joint. Cross sections are in metres, feet to head.
// Build once per world, including the small details painted with vertex colours.
function sculpt(segments,draw){
  const positions=[],colors=[],indices=[],uvs=[];
  const point=new THREE.Vector3(),tint=new THREE.Color();
  let seed=17;
  function loft(rows,color,n=segments,x=0,y=0,z=0,roll=0,pitch=0){
    const rotation=new THREE.Euler(pitch,0,roll);
    const base=positions.length/3;
    rows.forEach(([height,width,depth,offset=0,shade=1,shift=0],row)=>{
      for(let i=0;i<n;i++){
        const a=i*Math.PI*2/n;
        point.set(shift+width*Math.sin(a),height,offset+depth*Math.cos(a)).applyEuler(rotation);
        positions.push(point.x+x,point.y+y,point.z+z);
        uvs.push((point.x+x)*2.7+(point.z+z)*1.1,(point.y+y)*2.7+(point.z+z)*.7);
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        tint.setHex(color).multiplyScalar(shade*(.83+.32*seed/4294967296));
        colors.push(tint.r,tint.g,tint.b);
        const k=base+row*n+i,next=base+row*n+(i+1)%n;
        if(row)indices.push(k-n,next-n,k,k,next-n,next);
      }
    });
    const top=base+(rows.length-1)*n;
    for(let i=1;i<n-1;i++)indices.push(base,base+i+1,base+i,top,top+i,top+i+1);
  }
  function oval(color,x,y,z,w,h,d,roll=0,pitch=0,n=8){
    loft([[-h,w*.3,d*.3,0,.6],[-h*.45,w*.89,d*.89],[h*.28,w,d],[h,w*.32,d*.32]],color,n,x,y,z,roll,pitch);
  }
  draw(loft,oval);
  const g=new THREE.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.computeVertexNormals();
  return g;
}

export function zombieParts(detail){
  const n=detail,skin=0x939b88,shadow=0x555c51,blood=0x9d101a,bruise=0x531221,dark=0x201e21,
    bone=0xd9c9a4,denim=0x394148,boot=0x312d2b;
  const parts={};
  const make=(key,fn)=>{parts[key]=sculpt(n,fn)};
  make('head',(loft,oval)=>{
    loft([[-.113,.052,.059,.066,.55],[-.082,.087,.084,.04],[-.018,.104,.105,.02,.72],
      [.043,.13,.124,.005],[.09,.127,.123,-.012,.66],[.145,.136,.146,-.009],
      [.207,.123,.139,-.015],[.247,.091,.106,-.02],[.267,.047,.062,-.02]],skin);
    // Sangre seca alrededor de la boca y cortes frescos en la sien.
    oval(bruise,0,-.05,.114,.086,.069,.032,-.15);
    for(let i=0;i<4;i++){
      const x=(i-1.6)*.029;
      oval(blood,x,-.092,.141-Math.abs(x)*.18,.008,.034+(i%3)*.015,.009,-.08,0,6);
    }
    oval(bruise,.074,.172,.099,.043,.049,.018,.46);
    oval(blood,.079,.155,.113,.016,.051,.009,.39);
    oval(blood,-.066,.045,.122,.012,.048,.008,-.24);
    // Broken hairline, recessed temples and a crooked nose.
    if(detail>12)oval(0x333331,0,.203,-.065,.136,.082,.126,.12,0,n);
    oval(shadow,0,.051,.13,.019,.055,.025,0,-.26);
    oval(dark,0,.024,.147,.023,.012,.012);
    oval(bruise,0,-.037,.129,.077,.054,.022,-.08);
    oval(0x10070b,0,-.036,.144,.068,.043,.012,-.08);
    oval(shadow,0,-.09,.108,.058,.023,.026,-.07);
    for(const side of [-1,1]){
      oval(skin,side*.131,.047,-.012,.018,.044,.027,side*.15);
      oval(0x737c6c,side*.076,.028,.097,.044,.022,.021,side*.38);
      oval(0x282429,side*.056,.089,.116,.056,.036,.021,side*.19);
      oval(skin,side*.058,.124,.118,.062,.017,.024,side*.19);
      oval(bruise,side*.082,-.016,.099,.013,.032,.009,-side*.46);
      for(let i=0;i<3;i++){
        const x=side*(.009+i*.017);
        oval(bone,x,-.007-x*.1,.155-i*.002,.008,.011+(i===1?.004:0),.006,0,0,5);
        if(i!==1)oval(bone,x,-.064-x*.1,.154-i*.002,.008,.009,.005,0,0,5);
      }
    }
    oval(bruise,-.059,.181,.11,.007,.048,.009,-.52);
    oval(bruise,-.038,.196,.119,.005,.035,.007,-.56);
  });
  // The roof hunter has a long muzzle, split ears and a ridge of swept quills.
  const hide=0x536356,crest=0x29342d;
  make('beastEyes',(_,oval)=>{
    for(const side of [-1,1])oval(0xffffff,side*.066,.104,.137,.033,.016,.009,side*.33);
  });
  make('beastHead',(loft,oval)=>{
    oval(hide,0,.088,-.014,.139,.163,.154,0,0,n);
    oval(crest,0,-.072,.157,.092,.038,.143,0,.34,n);
    oval(blood,0,-.06,.205,.079,.021,.093,0,.32);
    for(const side of [-1,1]){
      loft([[0,.046,.04],[.08,.029,.028,-.03],[.17,.001,.001,-.12]],bone,7,side*.071,.197,.032,-side*.21);
      loft([[-.129,.001,.001,.024],[-.055,.014,.012,.019],[0,.022,.021]],bone,7,side*.064,.025,.275);
      loft([[0,.015,.016],[.065,.001,.001,.01]],bone,6,side*.067,-.096,.236);
      oval(blood,side*.084,-.025,.197,.014,.048,.018,side*.32);
    }
    oval(0x210814,0,-.013,.169,.09,.056,.11,0,.14,n);
    oval(hide,0,.047,.157,.105,.058,.143,0,.17,n);
    oval(0x171a18,0,.05,.278,.076,.036,.037);
    for(const side of [-1,1]){
      loft([[0,.055,.039],[.08,.048,.028,-.02],[.205,.002,.002,-.075]],hide,8,side*.106,.14,-.02,-side*.45);
      oval(bruise,side*.142,.216,-.016,.024,.076,.012,-side*.45,.32);
      oval(dark,side*.058,.096,.112,.055,.031,.022,side*.29);
      oval(hide,side*.063,.13,.11,.069,.025,.028,side*.35);
      for(let i=0;i<4;i++)loft([[-(i===0?.074:.042),.002,.002],[0,.013,.013]],bone,6,side*(.062+i*.008),.015,.265-i*.032);
      oval(0x111614,side*.034,.056,.308,.012,.009,.007);
    }
  });
  make('beast',(loft,oval)=>{
    loft([[.95,.18,.135],[1.15,.145,.121],[1.39,.25,.191,-.026],[1.49,.27,.165,-.03],[1.65,.09,.107,.035]],hide);
    for(let i=0;i<7;i++){
      const height=.25-Math.abs(i-4)*.031;
      loft([[0,.044,.05],[height*.52,.027,.029],[height,.002,.002]],crest,7,0,1.16+i*.066,-.107-.054*Math.sin(i*.42),0,-2.05);
    }
    for(const side of [-1,1])for(let i=0;i<4;i++)oval(0x75816a,side*.10,1.235+i*.058,.118,.103,.016,.026,side*.32);
  });
  make('hindThigh',loft=>loft([[-.46,.07,.07],[-.32,.097,.12],[-.15,.13,.147],[.06,.107,.12]],hide));
  make('hindShin',loft=>loft([[-.44,.051,.06],[-.32,.057,.07],[-.13,.074,.099,-.025],[.04,.082,.084]],crest));
  make('paw',(loft,oval)=>{
    oval(hide,0,0,0,.085,.065,.117);
    for(let i=-1;i<=1;i++)loft([[0,.022,.024],[.085,.002,.002]],bone,6,i*.047,0,.082,0,1.97);
  });
  make('haunch',loft=>loft([[-.35,.06,.06],[-.15,.102,.113],[0,.114,.105],[.074,.054,.055]],hide));
  for(const side of [-1,1])make('claws'+side,loft=>{
    for(let i=0;i<4;i++)loft([[-.105,.001,.001,.065],[-.05,.011,.01,.021],[0,.014,.014]],bone,6,side*(i-1.5)*.03,-.155,.025);
  });
  make('eyes',(_,oval)=>{
    for(const s of [-1,1])oval(0xffffff,s*.055,.088,.136,.022,.009,.007,s*.18);
  });
  make('bloater',(loft,oval)=>{
    loft([[.82,.22,.19],[.94,.36,.32,.07],[1.16,.43,.39,.09],
      [1.36,.396,.31,.04],[1.51,.34,.24],[1.62,.12,.115]],0x858250);
    oval(bruise,0,1.17,.453,.155,.123,.04);
    for(let i=0;i<7;i++){
      const a=i*2.4,r=.045+i*.019;
      oval(i%2?0xe5a438:0xc54318,Math.sin(a)*r,1.17+Math.cos(a)*r,.47-r*r,.05,.054,.048);
    }
    for(const side of [-1,1]){
      oval(0x403131,side*.235,1.468,.143,.137,.116,.065,side*.51);
      oval(blood,side*.137,1.368,.33,.028,.102,.023,-side*.33,.56);
    }
  });
  make('hips',(loft)=>loft([[-.11,.17,.118],[0,.218,.144],[.105,.19,.122]],denim));
  for(const runner of [false,true]){
    const shirt=runner?0xb82621:0x40595a,key=runner?'runner':'walker';
    make(key,(loft,oval)=>{
      loft([[.952,.189,.135],[1.055,.19,.13,0,.68],[1.12,.18,.12],
        [1.175,.195,.123,0,.76],[1.31,.225,.148],[1.43,.254,.159,-.01],
        [1.495,.249,.131,-.017],[1.55,.123,.089]],shirt);
      loft([[1.49,.098,.092],[1.62,.073,.075,.02],[1.69,.08,.078,.035]],shadow);
      loft([[.973,.2,.142],[1.02,.201,.144]],dark);
      for(const side of [-1,1]){
        oval(0x273335,side*.06,1.487,.10,.036,.097,.022,-side*.55);
        if(side===1&&!runner){
          loft([[-.057,.059,.012],[.052,.06,.012]],0x354948,6,.112,1.35,.137,-.04,-.08);
          loft([[0,.062,.014],[.028,.062,.014]],0x273536,6,.112,1.378,.144,-.04);
        }
      }
      oval(bruise,-.067,1.439,.138,.085,.092,.023,-.43);
      for(let i=0;i<5;i++){
        const x=-.127+i*.029;
        oval(blood,x,1.4,.161-Math.abs(x)*.16,.013,.067+(i%3)*.042,.011,-.09,.115,6);
      }
      if(!runner){
        loft([[-.23,.012,.01],[0,.012,.01,.032],[.15,.012,.01,.043]],0x243636,5,0,1.33,.117);
        for(let i=0;i<4;i++)oval(0x191c1d,0,1.423-i*.084,.168-i*.011,.008,.008,.004,0,0,5);
      }
      for(let i=0;i<3;i++)oval(0x402426,-.119+i*.026,1.245-i*.014,.101+i*.012,.008,.064-i*.008,.011,-.46);
      if(runner)for(const y of [1.16,1.20])loft([[y,.20,.137],[y+.024,.205,.139]],0xc1ad72);
    });
    make(key+'Sleeve',(loft,oval)=>{
      loft([[-.33,.063,.069],[-.232,.078,.077],[-.198,.089,.091,0,.67],[-.08,.094,.105],[.023,.091,.092],[.063,.056,.062]],shirt);
      for(let i=-1;i<=1;i++)oval(shirt,i*.043,-.299,.048,.023,.056+i*.015,.019,i*.18);
    });
  }
  make('forearm',(loft,oval)=>{
    loft([[-.325,.042,.043],[-.22,.048,.049],[-.096,.073,.069],[-.041,.074,.068],[.035,.056,.057]],skin);
    oval(blood,.017,-.139,.061,.012,.052,.007,-.26);
    loft([[-.287,.05,.05],[-.26,.052,.054]],shadow);
  });
  for(const s of [-1,1])make('hand'+s,(loft,oval)=>{
    oval(skin,0,-.048,0,.054,.078,.034);
    oval(skin,-s*.055,-.078,.015,.016,.057,.016,-s*.45,0,6);
    for(let i=0;i<4;i++){
      const x=s*(i-1.5)*.025,len=[.046,.052,.048,.036][i];
      oval(skin,x,-.107-len*.55,.009,.012,len,.014,x*4,-.23,6);
      oval(blood,x*1.21,-.117-len*1.48,.035,.011,.028,.012,x*3,-.95,6);
    }
  });
  make('thigh',loft=>loft([[-.46,.079,.085],[-.36,.092,.092],[-.19,.106,.119],[.035,.11,.121]],denim));
  make('shin',(loft,oval)=>{
    loft([[-.42,.063,.068],[-.29,.071,.074],[-.16,.088,.096,-.019],[-.074,.078,.081],[.044,.082,.088]],denim);
    oval(0x272d32,0,-.03,.073,.069,.079,.027);
    loft([[-.444,.079,.084],[-.325,.076,.084],[-.314,.084,.089]],boot);
  });
  make('shoe',loft=>loft([[-.044,.086,.162],[-.006,.089,.165],[.045,.08,.145],[.099,.065,.082,-.054]],boot));
  return parts;
}
