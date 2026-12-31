const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const profileKeys=['ghostline:hud-vl','ghostline:hud-vp','ghostline:hud-cl','ghostline:hud-cp'];
const settingsKeys=['ghostline:prefs',...profileKeys];

// Local storage serves browsers. Expo also keeps these settings across tunnel URLs.
export function saveSettings(key,value){
  const json=JSON.stringify(value);
  try{localStorage.setItem(key,json)}catch{}
  window.ReactNativeWebView?.postMessage(JSON.stringify({type:'ghostline-save',key,value:json}));
}
export async function restoreSettings(){
  if(!window.ReactNativeWebView)return;
  await new Promise(resolve=>{
    const finish=values=>{
      clearTimeout(timeout);delete window.ghostlineRestoreSettings;
      for(const key of settingsKeys)if(typeof values?.[key]==='string')try{localStorage.setItem(key,values[key])}catch{}
      resolve();
    };
    const timeout=setTimeout(()=>finish({}),2000);
    window.ghostlineRestoreSettings=finish;
    window.ReactNativeWebView.postMessage(JSON.stringify({type:'ghostline-restore-settings'}));
  });
}
function readSettings(key){
  try{const value=JSON.parse(localStorage.getItem(key)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}catch{return {}}
}

const elements=[
  ['move','#move-stick','Movimiento','virtual'],['fire','#fire-btn','Disparo y vista'],
  ['aim','#aim-btn','Apuntar'],['zoom','#zoom-btn','Ampliación'],['reload','#reload-btn','Recargar'],
  ['jump','#jump-btn','Saltar','virtual'],['crouch','#crouch-btn','Agacharse','virtual'],
  ['melee','#melee-btn','Golpear','virtual'],['grenade','#grenade-btn','Granada','virtual'],
  ['flashlight','#flashlight-btn','Linterna','virtual'],
  ['mission','#mission-action','Acción de misión','virtual'],['weapons','#weapon-bar','Armas'],
  ['ammo','.ammo','Munición'],['status','.top-hud','Vida, nivel y pausa'],['radar','#radar','Radar','virtual'],
  ['players','#players','Jugadores y aliados'],['objective','#mission-hud','Objetivo','virtual'],
  ['fps','#fps-meter','FPS'],['reticle','#crosshair','Mira'],['diagnostic','#vision-debug-toggle','Diagnóstico','camera'],
  ['vision','#vision-status','Estado de visión','camera'],['reloadProgress','#reload-progress','Progreso de recarga'],
  ['drone','#drone-warning','Aviso de dron','virtual'],['toast','#toast','Mensajes']
];
const clean=value=>({
  ...(Number.isFinite(value?.x)&&Number.isFinite(value?.y)?{x:clamp(value.x,0,100),y:clamp(value.y,0,100)}:{}),
  size:Number.isFinite(value?.size)?clamp(value.size,.55,1.65):1,
  opacity:Number.isFinite(value?.opacity)?clamp(value.opacity,.2,1):1,
  hidden:value?.hidden===true
});
const copy=value=>JSON.parse(JSON.stringify(value));
const empty=value=>value.x===undefined&&value.size===1&&value.opacity===1&&!value.hidden;

export class HudEditor{
  constructor(game){
    this.game=game;this.panel=game.querySelector('#hud-editor');this.pause=game.querySelector('#pause-panel');
    this.select=this.panel.querySelector('#hud-element');this.size=this.panel.querySelector('#hud-size');
    this.opacity=this.panel.querySelector('#hud-opacity');this.visible=this.panel.querySelector('#hud-visible');
    this.handles=this.panel.querySelector('#hud-handles');this.profiles=Object.fromEntries(profileKeys.map(key=>[key,readSettings(key)]));
    this.items=elements.map(([id,selector,label,mode])=>({id,element:game.querySelector(selector),label,mode}));
    this.selected='fire';this.opened=false;this.drag=null;
    for(const item of this.items){
      item.element.dataset.hudItem=item.id;
      const handle=document.createElement('button');handle.type='button';handle.className='hud-handle';handle.textContent=item.label;handle.dataset.item=item.id;
      this.handles.append(handle);item.handle=handle;
      handle.addEventListener('pointerdown',event=>this.beginDrag(event,item));
      handle.addEventListener('pointermove',event=>this.moveDrag(event));
      for(const type of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(type,event=>{if(this.drag?.pointer===event.pointerId)this.drag=null});
      handle.onclick=()=>this.choose(item.id);
    }
    this.select.onchange=()=>this.choose(this.select.value);
    this.size.oninput=()=>this.adjust({size:Number(this.size.value)/100});
    this.opacity.oninput=()=>this.adjust({opacity:Number(this.opacity.value)/100});
    this.visible.onchange=()=>this.adjust({hidden:!this.visible.checked});
    this.panel.querySelector('#hud-save').onclick=()=>this.close(true);
    this.panel.querySelector('#hud-cancel').onclick=()=>this.close(false);
    this.panel.querySelector('#hud-reset').onclick=()=>{this.draft={};this.refresh()};
    this.panel.querySelector('#hud-reset-item').onclick=()=>{delete this.draft[this.selected];this.refresh()};
    this.panel.querySelector('#hud-toolbar-side').onclick=()=>this.panel.classList.toggle('toolbar-bottom');
    window.addEventListener('resize',()=>this.resize());
    if(typeof ResizeObserver!=='undefined'){
      this.observer=new ResizeObserver(entries=>{for(const {target} of entries)this.fit(target);if(this.opened)this.positionHandles()});
      this.items.forEach(item=>this.observer.observe(item.element));
    }
  }
  key(){return 'ghostline:hud-'+(this.game.classList.contains('solo-mode')?'v':'c')+(innerWidth>=innerHeight?'l':'p')}
  available(){const mode=this.game.classList.contains('solo-mode')?'virtual':'camera';return this.items.filter(item=>!item.mode||item.mode===mode)}
  apply(profile=this.profiles[this.key()]||{}){
    for(const {id,element} of this.items){
      const value=clean(profile[id]);
      element.classList.toggle('hud-custom-position',id!=='reticle'&&value.x!==undefined);
      element.classList.toggle('hud-custom-reticle',id==='reticle'&&value.size!==1);
      element.classList.toggle('hud-custom-hidden',id!=='status'&&value.hidden);
      element.classList.toggle('hud-custom-opacity',value.opacity!==1);
      element.style.setProperty('--hud-x',(value.x??50)+'%');element.style.setProperty('--hud-y',(value.y??50)+'%');
      element.style.setProperty('--hud-scale',value.size);element.style.setProperty('--hud-opacity',value.opacity);
    }
    for(const {element} of this.items)this.fit(element);
  }
  fit(element){
    if(!element.classList.contains('hud-custom-position')||!this.game.clientWidth||!element.offsetWidth||!element.offsetHeight)return;
    const width=this.game.clientWidth,height=this.game.clientHeight;
    const size=Math.min(Number(element.style.getPropertyValue('--hud-scale'))||1,(width-8)/element.offsetWidth,(height-8)/element.offsetHeight);
    element.style.setProperty('--hud-effective-scale',size);
    element.style.setProperty('--hud-half-width',(element.offsetWidth*size/2+4)+'px');
    element.style.setProperty('--hud-half-height',(element.offsetHeight*size/2+4)+'px');
  }
  open(){
    if(this.opened)return;
    this.opened=true;this.editKey=this.key();this.drafts={};this.draft=copy(this.profiles[this.editKey]||{});
    this.pause.classList.add('hidden');this.game.classList.add('hud-editing');this.panel.classList.remove('hidden');
    this.populate();this.refresh();
    this.select.focus({preventScroll:true});
  }
  populate(){
    const items=this.available();this.select.replaceChildren(...items.map(item=>new Option(item.label,item.id)));
    if(!items.some(item=>item.id===this.selected))this.selected='fire';
    for(const item of this.items)item.handle.hidden=!items.includes(item);
  }
  close(save=false){
    if(!this.opened)return;
    if(save){
      this.drafts[this.editKey]=this.draft;
      for(const [key,draft] of Object.entries(this.drafts)){
        const profile={};
        for(const {id} of this.items){
          const value=clean(draft[id]);
          if(id==='status')value.hidden=false;
          if(id==='reticle'){delete value.x;delete value.y}
          if(value.x!==undefined){value.x=Math.round(value.x*100)/100;value.y=Math.round(value.y*100)/100}
          if(!empty(value))profile[id]=value;
        }
        this.profiles[key]=profile;saveSettings(key,profile);
      }
    }
    this.opened=false;this.drag=null;this.game.classList.remove('hud-editing');this.panel.classList.add('hidden');this.pause.classList.remove('hidden');this.apply();
    this.pause.querySelector('#edit-hud-btn').focus({preventScroll:true});
  }
  resize(){
    if(this.opened){
      const key=this.key();if(key!==this.editKey){this.drafts[this.editKey]=this.draft;this.editKey=key;this.draft=this.drafts[key]||copy(this.profiles[key]||{});this.drag=null;this.populate()}
      this.refresh();
    }else this.apply();
  }
  choose(id){this.selected=id;this.updateSelection()}
  updateSelection(){
    const value=clean(this.draft[this.selected]);this.select.value=this.selected;
    this.size.value=Math.round(value.size*100);this.opacity.value=Math.round(value.opacity*100);
    this.panel.querySelector('#hud-size-value').textContent=this.size.value+'%';
    this.panel.querySelector('#hud-opacity-value').textContent=this.opacity.value+'%';
    this.visible.checked=!value.hidden||this.selected==='status';this.visible.disabled=this.selected==='status';
    for(const item of this.items)item.handle.classList.toggle('selected',item.id===this.selected);
  }
  refresh(){this.apply(this.draft);this.updateSelection();this.positionHandles()}
  positionHandles(){
    const root=this.game.getBoundingClientRect();
    for(const item of this.available()){
      const rect=item.element.getBoundingClientRect();
      item.handle.style.left=(rect.left-root.left+rect.width/2)+'px';item.handle.style.top=(rect.top-root.top+rect.height/2)+'px';
      item.handle.style.width=Math.max(36,rect.width)+'px';item.handle.style.height=Math.max(28,rect.height)+'px';
      item.handle.classList.toggle('is-hidden',clean(this.draft[item.id]).hidden);
    }
  }
  adjust(changes){
    const item=this.items.find(item=>item.id===this.selected),value=clean(this.draft[item.id]);
    if('size' in changes&&item.id!=='reticle'&&value.x===undefined){
      const rect=item.element.getBoundingClientRect(),root=this.game.getBoundingClientRect();
      value.x=(rect.left-root.left+rect.width/2)/root.width*100;value.y=(rect.top-root.top+rect.height/2)/root.height*100;
    }
    this.draft[item.id]={...value,...changes};this.refresh();
    if('size' in changes&&item.id!=='reticle')this.keepInside(item);
  }
  keepInside(item){
    const root=this.game.getBoundingClientRect(),rect=item.element.getBoundingClientRect(),value=this.draft[item.id];
    if(!root.width||!root.height)return;
    const halfX=Math.min(50,(rect.width/2+4)/root.width*100),halfY=Math.min(50,(rect.height/2+4)/root.height*100);
    value.x=clamp(value.x,halfX,100-halfX);value.y=clamp(value.y,halfY,100-halfY);this.refresh();
  }
  beginDrag(event,item){
    if(!this.opened||event.button!==0)return;
    this.choose(item.id);if(item.id==='reticle')return;
    event.preventDefault();const rect=item.element.getBoundingClientRect(),root=this.game.getBoundingClientRect();
    this.drag={pointer:event.pointerId,item,dx:event.clientX-(rect.left+rect.width/2),dy:event.clientY-(rect.top+rect.height/2)};
    item.handle.setPointerCapture(event.pointerId);
  }
  moveDrag(event){
    const drag=this.drag;if(!drag||drag.pointer!==event.pointerId)return;
    const root=this.game.getBoundingClientRect(),value=clean(this.draft[drag.item.id]);
    this.draft[drag.item.id]={...value,x:(event.clientX-root.left-drag.dx)/root.width*100,y:(event.clientY-root.top-drag.dy)/root.height*100};
    this.keepInside(drag.item);
  }
}
