import {mobileRuntime} from './performance.js';

export class UI{
  constructor(){
    this.canvas=document.querySelector('#fx');this.ctx=this.canvas.getContext('2d');this.toastTimer=0;
    this.model=null;this.modelLoading=null;this.activeWeapon='revolver';this.aimed=false;this.currentScreen='lobby';this.auraKind='none';
    this.motion={x:0,y:0,sprint:0};
    this.resize();addEventListener('resize',()=>this.resize());
  }
  resize(){const ratio=Math.min(devicePixelRatio,mobileRuntime?1:2);this.canvas.width=innerWidth*ratio;this.canvas.height=innerHeight*ratio;this.ctx.setTransform(ratio,0,0,ratio,0,0);this.model?.resize()}
  screen(id){
    this.currentScreen=id;
    this.onScreenChange?.(id);
    document.querySelectorAll('.screen').forEach(x=>x.classList.toggle('active',x.id===id));
    if(id==='game')this.startModel();
    else{this.retriedModel=false;this.model?.stop()}
  }
  async prepareCameraWeapon(id){
    this.activeWeapon=id;
    if(!this.model)await this.startModel();
  }
  async startModel(){
    if(this.model){this.model.start();return}
    if(this.modelLoading||this.contextLost)return this.modelLoading;
    const game=document.querySelector('#game'),canvas=document.querySelector('#weapon-3d');
    this.modelLoading=(async()=>{
      try{
        const {ViewModel}=await import('./viewmodel.js');
        const model=new ViewModel(canvas,this.activeWeapon,this.currentScreen==='loading');
        canvas.addEventListener('webglcontextlost',event=>{
          event.preventDefault();model.stop();game.classList.remove('has-3d');
          this.contextLost=true;this.model=null;this.updateWeaponImage();
          canvas.addEventListener('webglcontextrestored',()=>{
            this.contextLost=false;this.model=model;
            model.select(this.activeWeapon);model.aim(this.aimed);model.setAura(this.auraKind);
            game.classList.add('has-3d');
            if(this.currentScreen==='game')model.start();
          },{once:true});
        });
        this.model=model;model.select(this.activeWeapon);model.aim(this.aimed);model.movement(this.motion.x,this.motion.y,this.motion.sprint);model.setAura(this.auraKind);
        game.classList.add('has-3d');
        if(this.currentScreen==='game')model.start();
      }catch(e){
        console.warn('Visor 3D no disponible:',e);
        if(this.currentScreen==='game'&&!this.model&&!this.retriedModel){
          this.retriedModel=true;
          setTimeout(()=>{if(this.currentScreen==='game'&&!this.model)this.startModel()},1200);
        }
      }
    })();
    await this.modelLoading;
    this.modelLoading=null;
  }
  toast(text){const el=document.querySelector('#toast');el.textContent=text;el.classList.add('show');clearTimeout(this.toastTimer);this.toastTimer=setTimeout(()=>el.classList.remove('show'),1700)}
  setAura(kind){
    if(kind===this.auraKind)return;
    this.auraKind=kind;
    const game=document.querySelector('#game'),active=kind!=='none';
    game.classList.toggle('shield-active',active);
    game.classList.toggle('power-active',kind==='power');
    document.querySelector('#health').classList.toggle('shield-active',active);
    this.model?.setAura(kind);
  }
  droneWarning(text){const el=document.querySelector('#drone-warning');el.textContent='⚠ '+text;el.classList.remove('hidden');clearTimeout(this.droneWarningTimer);this.droneWarningTimer=setTimeout(()=>el.classList.add('hidden'),2200)}
  movement(x,y,sprint){
    this.motion={x,y,sprint};
    this.model?.movement(x,y,sprint);
    if(this.model)return;
    const view=document.querySelector('#weapon-view'),factor=this.aimed?.3:1;
    view.style.setProperty('--solo-weapon-x',x*(3+4*sprint)*factor+'px');
    view.style.setProperty('--solo-weapon-y',(y*(4+5*sprint)+sprint*5)*factor+'px');
  }
  shot(spread=1){
    const c=document.querySelector('#crosshair');c.classList.add('kick');setTimeout(()=>c.classList.remove('kick'),90);
    if(!this.model){
      const weapon=document.querySelector('#weapon-image');
      if(weapon.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        this.recoil?.cancel();
        this.recoil=weapon.animate([{transform:'none'},{transform:'translateY(8%) rotate(5deg) scale(1.035)',offset:.25},{transform:'none'}],{duration:140});
      }
    }
    this.model?.shot();
    const x=innerWidth/2+(Math.random()-.5)*spread*5,y=innerHeight/2+(Math.random()-.5)*spread*5,g=this.ctx.createRadialGradient(x,y,0,x,y,80);
    g.addColorStop(0,'rgba(255,245,190,.8)');g.addColorStop(1,'transparent');this.ctx.fillStyle=g;this.ctx.fillRect(x-80,y-80,160,160);setTimeout(()=>this.ctx.clearRect(0,0,innerWidth,innerHeight),55);
  }
  hit(){const h=document.querySelector('#hitmarker');h.classList.add('show');setTimeout(()=>h.classList.remove('show'),230)}
  melee(kind='strike'){
    this.model?.melee(kind);
    if(!this.model){const weapon=document.querySelector('#weapon-image');weapon.classList.remove('weapon-melee','weapon-grenade');void weapon.offsetWidth;weapon.classList.add(kind==='grenade'?'weapon-grenade':'weapon-melee')}
  }
  updateWeaponImage(){
    if(this.model)return;
    const image=document.querySelector('#weapon-image');
    const src='./weapons/'+this.activeWeapon+'-fps.svg';
    if(image.getAttribute('src')!==src)image.src=src;
  }
  weapons(defs,active,onPick){
    const bar=document.querySelector('#weapon-bar');
    const view=document.querySelector('#weapon-view');
    this.activeWeapon=active;
    document.querySelector('#game').dataset.weapon=active;
    this.model?.select(active);
    view.dataset.weapon=active;
    this.updateWeaponImage();
    document.querySelector('#crosshair').style.setProperty('--reticle-size',defs[active].reticle+'px');
    document.querySelector('#crosshair').dataset.weapon=active;
    bar.replaceChildren(...Object.entries(defs).map(([id,w])=>{
      const b=document.createElement('button'),thumb=document.createElement('img'),name=document.createElement('span');
      b.className='weapon'+(id===active?' active':'');b.setAttribute('aria-pressed',String(id===active));
      thumb.src='./weapons/'+id+'-side.webp';thumb.alt='';name.textContent=w.name;
      b.append(thumb,name);b.onclick=()=>onPick(id);return b;
    }));
  }
  aim(active,zoom=2.5){
    this.aimed=active;this.model?.aim(active);
    const camera=document.querySelector('#camera');
    camera.style.setProperty('--camera-zoom',String(zoom));
    document.querySelector('#camera-preview')?.style.setProperty('--camera-zoom',String(zoom));
    camera.classList.toggle('aiming',active);
    document.querySelector('#game').classList.toggle('aiming',active);
    document.querySelector('#aim-btn').setAttribute('aria-pressed',String(active));
    document.querySelector('#zoom-btn').textContent=zoom+'×';
  }
  reload(active,duration=0){
    this.model?.reload(active,duration);
    const view=document.querySelector('#weapon-view');
    view.classList.remove('weapon-reloading');
    if(active){
      view.style.setProperty('--weapon-reload-time',duration+'ms');
      void view.offsetWidth;view.classList.add('weapon-reloading');
    }
  }
  stats(s){
    for(const id of ['score','ammo','reserve'])document.querySelector('#'+id).textContent=s[id]===Infinity?'∞':s[id];
    const meter=document.querySelector('#health'),max=Math.max(1,s.maxHealth||100),ratio=Math.max(0,Math.min(1,s.health/max));
    const color=`rgb(${Math.round(245-179*ratio)},${Math.round(54+103*ratio)},${Math.round(70+185*ratio)})`;
    meter.firstElementChild.style.width=ratio*100+'%';meter.firstElementChild.style.backgroundColor=color;meter.firstElementChild.style.color=color;
    meter.setAttribute('aria-valuemax',String(max));meter.setAttribute('aria-valuenow',String(Math.max(0,s.health)));
    const reload=document.querySelector('#reload-btn');
    reload.disabled=s.reserve===0;
    reload.textContent=s.reserve===0?(s.ammo===0?'SIN MUNICIÓN':'SIN RESERVA'):'RECARGAR';
  }
  players(list){document.querySelector('#players').innerHTML=list.map(p=>`<div><i style="background:${p.color||''}"></i>${this.escape(p.name)} // ${p.health}</div>`).join('')}
  escape(s){const d=document.createElement('div');d.textContent=s;return d.innerHTML}
}
