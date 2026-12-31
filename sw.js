// El Service Worker compara los archivos del juego con su copia local.
// La recuperación del arranque también funciona si el módulo principal falla.
// Al añadir un recurso que deba funcionar sin Internet, incluye su ruta aquí.
// CAMBIA ESTE NÚMERO cada vez que publiques una versión nueva en GitHub.
// Ejemplo: '1.0.0' → '1.0.1' → '1.1.0'.
const GAME_VERSION='1.1.1';
const ASSETS=[
  './','./index.html','./privacidad.html','./styles.css','./qr.css','./icons/campamento.png','./icons/tablas.webp','./icons/bosque.webp','./icons/pasto.webp','./icons/arbusto.webp','./icons/selva.webp','./icons/tierra.webp','./manifest.json',
  './js/app.js','./js/duel-characters.js','./js/auth.js','./js/network.js','./js/camera.js','./js/vision.js',
  './js/vision-worker.js','./js/vision-mask.js','./js/performance.js','./js/world-batching.js','./js/melee.js','./js/controls.js','./js/hud-editor.js','./js/weapons.js','./js/ui.js','./js/shot-zone.js','./js/viewmodel.js','./js/blackout.js','./js/visitas.js','./js/tambo.js','./js/plazas.js','./js/colombia.js','./js/solo-world.js','./js/zombie-model.js','./js/zombie-leap.js','./js/combat-textures.js','./js/roof-lift.js','./js/rescue-base.js','./js/ambient-fire.js','./js/street-water.js','./js/wreck-materials.js',
  './vendor/mediapipe/vision_bundle.mjs','./vendor/mediapipe/person-mask.tflite','./vendor/mediapipe/det.tflite',
  './vendor/mediapipe/wasm/vision_wasm_internal.js','./vendor/mediapipe/wasm/vision_wasm_internal.wasm',
  './vendor/mediapipe/wasm/vision_wasm_nosimd_internal.js','./vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm',
  './vendor/qrcode.mjs','./vendor/jsQR.js',
  './vendor/three/three.module.min.js','./vendor/three/three.core.min.js',
  './icons/icon-192.png','./icons/icon-512.png',
  './weapons/revolver-fps.svg','./weapons/shotgun-fps.svg','./weapons/smg-fps.svg',
  './weapons/revolver-side.webp','./weapons/shotgun-side.webp','./weapons/smg-side.webp',
  './audio/fondo-menu.mp3','./audio/metra-loop.wav','./audio/revolver-shot.wav','./audio/escopeta-shot.wav','./audio/recargar-clean.wav',
  './audio/ronda-2.mp3','./audio/ronda-3.mp3','./audio/ronda-4.mp3',
  './audio/trueno-1.mp3','./audio/trueno-2.mp3','./audio/trueno-3.mp3','./audio/bomba-cayendo.mp3','./audio/explosiones.mp3',
  './audio/perros-1.mp3','./audio/perros-2.mp3','./audio/perros-3.mp3'
];
// El primer registro solo necesita los archivos de entrada.
const STARTUP=['./','./index.html','./manifest.json','./styles.css','./qr.css',
  './icons/icon-192.png','./icons/icon-512.png','./js/app.js'];
const META='ghostline-update-meta';
// Los proyectos de un mismo dominio comparten Cache Storage.
const PREFIX='ghostline-snapshot-'+encodeURIComponent(new URL(self.registration.scope).pathname)+'-';
const urlFor=path=>new URL(path,self.registration.scope).href;
const CURRENT=urlFor('__ghostline_current__');
const PENDING=urlFor('__ghostline_pending__');
let current=null,checking=null;

async function gameWindows(){
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const entry=new URL(self.registration.scope).pathname;
  return clients.filter(client=>{
    const path=new URL(client.url).pathname;
    return path===entry||path===entry+'index.html';
  });
}
async function notifyWindows(type,extra={}){
  const windows=await gameWindows();
  windows.forEach(client=>client.postMessage({type,...extra}));
}
async function reserveMenus(reserve=true){
  const windows=await gameWindows();
  const answers=await Promise.all(windows.map(client=>new Promise(resolve=>{
    const channel=new MessageChannel();
    const finish=value=>{clearTimeout(timer);channel.port1.close();resolve(value)};
    const timer=setTimeout(()=>finish(false),2000);
    channel.port1.onmessage=event=>finish(event.data===true);
    client.postMessage({type:'GHOSTLINE_RESERVE_MENU',reserve},[channel.port2]);
  })));
  if(answers.every(Boolean))return true;
  await notifyWindows('GHOSTLINE_UPDATE_IDLE');
  return false;
}

async function readMeta(key){
  const cache=await caches.open(META),response=await cache.match(key);
  return response?response.json():null;
}
async function writeMeta(key,value){
  const cache=await caches.open(META);
  await cache.put(key,new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
}
async function currentSnapshot(){
  return current||=(await readMeta(CURRENT));
}
async function fresh(url){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),20000);
  let response;
  try{response=await fetch(url,{cache:'no-store',signal:controller.signal});
    if(response.ok)await response.clone().arrayBuffer();
  }finally{clearTimeout(timeout)}
  if(!response.ok)throw new Error(url+' · HTTP '+response.status);
  return response;
}
async function sameContent(a,b){
  if(!a||!b)return false;
  const [left,right]=await Promise.all([a.arrayBuffer(),b.arrayBuffer()]);
  if(left.byteLength!==right.byteLength)return false;
  const x=new Uint8Array(left),y=new Uint8Array(right);
  for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;
  return true;
}

// Prepara una caché nueva antes de publicar la versión. Si falla una
// descarga, la partida instalada conserva su versión anterior completa.
async function buildSnapshot(previous=null,downloaded=new Map(),assets=ASSETS){
  const name=PREFIX+GAME_VERSION+'-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
  const dest=await caches.open(name);
  try{
    if(previous){
      const old=await caches.open(previous.name);
      for(const request of await old.keys()){
        const response=await old.match(request);
        if(response&&!downloaded.has(request.url))await dest.put(request,response);
      }
    }
    await Promise.all(assets.map(async path=>{
      const url=urlFor(path);
      const response=downloaded.get(url);
      if(response)await dest.put(url,response);
      else if(!await dest.match(url))await dest.put(url,await fresh(url));
    }));
    return {name,version:Date.now(),gameVersion:GAME_VERSION};
  }catch(error){
    await caches.delete(name);
    throw error;
  }
}
async function publish(snapshot,previous){
  await writeMeta(CURRENT,snapshot);
  current=snapshot;
  // Conserva una versión anterior por si todavía hay una ventana abierta.
  const keep=new Set([META,snapshot.name,previous?.name]);
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name.startsWith(PREFIX)&&!keep.has(name)).map(name=>caches.delete(name)));
}

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    // Una actualización del worker espera al menú, sin descargar la nueva copia.
    if(await currentSnapshot())return;
    const snapshot=await buildSnapshot(null,new Map(),STARTUP);
    snapshot.partial=true;
    await writeMeta(PENDING,snapshot);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const previous=await readMeta(CURRENT);
    const pending=await readMeta(PENDING)||await buildSnapshot();
    if(pending){
      await publish(pending,previous);
      await (await caches.open(META)).delete(PENDING);
    }
    await self.clients.claim();

  })());
});

// Reintenta solo los archivos pendientes sin bloquear el registro ni recargar el juego.
async function completeOfflineCache(snapshot){
  const cache=await caches.open(snapshot.name);
  const queue=ASSETS.slice();
  let failed=false;
  async function download(){
    while(queue.length){
      const url=urlFor(queue.shift());
      try{
        if(!await cache.match(url))await cache.put(url,await fresh(url));
      }catch(error){
        failed=true;
        console.warn('Descarga sin conexión pendiente:',error);
      }
    }
  }
  await Promise.all(Array.from({length:4},download));
  if(!failed){
    snapshot.partial=false;
    await writeMeta(CURRENT,snapshot);
  }
}

// El código, estilos, imágenes y sonidos se comparan por contenido.
// Para los recursos grandes de MediaPipe/Three.js basta comprobar sus
// validadores HTTP; solo se descargan de nuevo cuando cambian.
async function vendorChanged(url,cached){
  if(!cached)return true;
  try{
    const headers=await fetch(url,{method:'HEAD',cache:'no-store'});
    if(!headers.ok)return false;
    return ['etag','last-modified','content-length'].some(name=>{
      const before=cached.headers.get(name),after=headers.headers.get(name);
      return before!==null&&after!==null&&before!==after;
    });
  }catch{return false}
}
async function checkUpdate(){
  const old=await currentSnapshot();
  if(!old)return;
  if(old.partial)return completeOfflineCache(old);
  if(!await reserveMenus(false))return;
  try{
  const cache=await caches.open(old.name),downloaded=new Map();
  await Promise.all(ASSETS.map(async path=>{
    const url=urlFor(path),cached=await cache.match(url);
    if(path.startsWith('./vendor/')&&!await vendorChanged(url,cached))return;
    const response=await fresh(url);
    if(!await sameContent(cached,response.clone())){
      const first=downloaded.size===0;
      downloaded.set(url,response);
      if(first)await notifyWindows('GHOSTLINE_UPDATE_DOWNLOADING');
    }
  }));
  if(!downloaded.size){await notifyWindows('GHOSTLINE_UPDATE_IDLE');return}
  await notifyWindows('GHOSTLINE_UPDATE_DOWNLOADING');
  const next=await buildSnapshot(old,downloaded);
  if(!await reserveMenus()){await caches.delete(next.name);return}
  await publish(next,old);
  await notifyWindows('GHOSTLINE_UPDATE_READY',{version:next.version});
  }catch(error){await notifyWindows('GHOSTLINE_UPDATE_IDLE');throw error}
}
self.addEventListener('message',event=>{
  // Ignora avisos de páginas antiguas durante el primer registro o después de activarse.
  if(event.data?.type!=='GHOSTLINE_ACTIVATE_WAITING'||!self.registration.active||!self.registration.waiting)return;
  if(!checking){
    checking=(async()=>{
      if(!await reserveMenus(false))return;
      try{
        await notifyWindows('GHOSTLINE_UPDATE_DOWNLOADING');
        const snapshot=await buildSnapshot();
        if(!await reserveMenus()){await caches.delete(snapshot.name);return}
        await writeMeta(PENDING,snapshot);await self.skipWaiting();
      }catch(error){await notifyWindows('GHOSTLINE_UPDATE_IDLE');throw error}
    })().catch(error=>console.warn('Actualización pospuesta:',error)).finally(()=>checking=null);
  }
  event.waitUntil(checking);
});
self.addEventListener('message',event=>{
  if(event.data?.type!=='GHOSTLINE_CHECK_UPDATE')return;
  if(!checking){
    checking=checkUpdate().catch(error=>console.warn('Actualización pospuesta:',error)).finally(()=>checking=null);
  }
  event.waitUntil(checking);
});

// Sirve una sola versión del juego desde la caché, incluida sin conexión.
// Los archivos nuevos que no estén en ASSETS se guardan al usarlos.
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==location.origin||!url.href.startsWith(self.registration.scope))return;
  event.respondWith((async()=>{
    const snapshot=await currentSnapshot();
    if(!snapshot)return fetch(request);
    const cache=await caches.open(snapshot.name);
    const cached=await cache.match(request,{ignoreSearch:request.mode==='navigate'});
    if(cached)return cachedResponse(request,cached);
    try{
      const response=await fetch(request);
      if(response.ok&&response.status!==206)await cache.put(request,response.clone());
      return response;
    }catch{
      if(request.mode==='navigate')return await cache.match(urlFor('./index.html'))||Response.error();
      return Response.error();
    }
  })());
});

// Los reproductores pueden solicitar solo una parte del audio sin conexión.
async function cachedResponse(request,response){
  const range=request.headers.get('Range')?.match(/^bytes=(\d*)-(\d*)$/i);
  if(!range||(!range[1]&&!range[2])||response.status!==200)return response;
  const blob=await response.blob();
  const start=range[1]?Number(range[1]):Math.max(0,blob.size-Number(range[2]));
  const end=range[1]&&range[2]?Math.min(Number(range[2]),blob.size-1):blob.size-1;
  if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+blob.size}});
  return new Response(blob.slice(start,end+1,blob.type),{status:206,headers:{
    'Accept-Ranges':'bytes',
    'Content-Range':`bytes ${start}-${end}/${blob.size}`,
    'Content-Length':String(end-start+1)
  }});
}
