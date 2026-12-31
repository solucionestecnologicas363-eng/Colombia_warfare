// Actualiza GAME_VERSION, manifest.json y la versión de index.html en cada publicación.
const GAME_VERSION='1.1.30';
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
const PENDING=urlFor('__ghostline_pending_'+GAME_VERSION+'__');
let current=null,checking=null;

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
async function buildSnapshot(assets,progress=()=>{}){
  let done=0;
  const name=PREFIX+GAME_VERSION+'-'+Date.now();
  const dest=await caches.open(name);
  const queue=assets.slice();
  async function download(){
    while(queue.length){
      const path=queue.shift(),url=urlFor(path);
      const response=await fresh(url);
      if(path==='./'||path==='./index.html'){
        const html=await response.clone().text();
        if(!html.includes('name="game-version" content="'+GAME_VERSION+'"'))throw new Error('Portada desactualizada');
      }
      if(path==='./manifest.json'&&(await response.clone().json()).version!==GAME_VERSION)throw new Error('Manifiesto desactualizado');
      await dest.put(url,response);
      progress(++done);
    }
  }
  try{
    await Promise.all([download(),download()]);
    return {name,version:Date.now(),gameVersion:GAME_VERSION,manual:true,assets:ASSETS};
  }catch(error){
    queue.length=0;
    await caches.delete(name);
    throw error;
  }
}
async function publish(snapshot,previous){
  await writeMeta(CURRENT,snapshot);
  current=snapshot;
  // Conserva una versión anterior por si todavía hay una ventana abierta.
  const keep=new Set([META,snapshot.name,previous?.name]);
  const names=await caches.keys().catch(()=>[]);
  await Promise.all(names.filter(name=>name.startsWith(PREFIX)&&!keep.has(name)).map(name=>caches.delete(name).catch(()=>false)));
}

// Una instalación anterior al botón manual necesita recibirlo una sola vez.
// Desde entonces Chrome puede renovar el worker sin cambiar la copia del juego.
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const previous=await currentSnapshot();
    if(previous?.manual){
      await self.skipWaiting();
      return;
    }
    const snapshot=await buildSnapshot(previous?ASSETS:STARTUP);
    snapshot.partial=!previous;
    await writeMeta(PENDING,snapshot);
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const previous=await readMeta(CURRENT);
    const pending=await readMeta(PENDING);
    if(!previous?.manual&&pending){
      await publish(pending,previous);
      await (await caches.open(META)).delete(PENDING);
    }else current=previous;
    await self.clients.claim();
  })());
});

// Reintenta solo los archivos pendientes sin bloquear el registro ni recargar el juego.
async function completeOfflineCache(snapshot){
  const cache=await caches.open(snapshot.name);
  const queue=(snapshot.assets||ASSETS).slice();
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
  await Promise.all(Array.from({length:2},download));
  if(!failed&&(await readMeta(CURRENT))?.name===snapshot.name&&!updating){
    snapshot.partial=false;
    await writeMeta(CURRENT,snapshot);
  }
}

let updating=false;
async function manualUpdate(version,port){
  if(updating){port.postMessage({error:'Ya hay una actualización en curso.'});return}
  updating=true;
  let stage='check';
  try{
    const old=await currentSnapshot();
    const remote=await (await fresh(urlFor('./manifest.json'))).json();
    if(!old||remote.version!==GAME_VERSION){
      port.postMessage({error:'La publicación aún no está completa. Vuelve a comprobar en unos minutos.'});
      return;
    }
    if(old.gameVersion===GAME_VERSION){
      port.postMessage({type:version===GAME_VERSION?'current':'updated',version:GAME_VERSION});
      return;
    }
    if(GAME_VERSION.localeCompare(old.gameVersion,'en',{numeric:true})<0){
      port.postMessage({error:'El servidor ofrece una versión anterior. Conservas la actual.'});
      return;
    }
    stage='download';
    const progress=done=>port.postMessage({type:'progress',done,total:ASSETS.length,version:GAME_VERSION});
    progress(0);
    const snapshot=await buildSnapshot(ASSETS,progress);
    await publish(snapshot,old);
    port.postMessage({type:'updated',version:GAME_VERSION});
  }catch(error){
    console.warn('Actualización manual:',error);
    port.postMessage({error:stage==='check'?'No se pudo comprobar la versión. Revisa tu conexión.':'No se completó la descarga. Conservas tu versión. Comprueba la conexión y el espacio disponible.'});
  }finally{updating=false;port.close()}
}

self.addEventListener('message',event=>{
  if(event.data?.type==='MANUAL_UPDATE'&&event.ports[0]){
    event.waitUntil(manualUpdate(event.data.version,event.ports[0]));
    return;
  }
  if(event.data?.type!=='COMPLETE_OFFLINE_CACHE'||updating)return;
  checking??=currentSnapshot().then(snapshot=>{
    if(snapshot?.partial)return completeOfflineCache(snapshot);
  }).finally(()=>checking=null);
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
