import {graphics,mobileRuntime} from './performance.js';
import {shotgunCoverage,visibleCameraCrop} from './shot-zone.js';

let worker=null,loading=null,ready=false,busy=false,latest=null,capturedAt=0,generation=0,nextRun=0;
let pendingShot=null,shotSequence=0;
const shotFrame=document.createElement('canvas');
const shotContext=shotFrame.getContext('2d');
const trackingFrame=document.createElement('canvas');
const trackingContext=trackingFrame.getContext('2d');
export const visionReady=()=>ready;
export const shotReady=()=>ready&&!pendingShot;

export function loadVision(){
  if(ready)return Promise.resolve();
  if(loading)return loading;
  loading=new Promise((resolve,reject)=>{
    const fail=error=>{
      clearTimeout(timeout);
      worker?.terminate();worker=null;ready=false;busy=false;loading=null;finishShot(null);
      reject(error);
    };
    const timeout=setTimeout(()=>fail(new Error('El detector tardó demasiado')),45000);
    try{
      worker=new Worker(new URL('./vision-worker.js',import.meta.url));
      worker.onerror=e=>fail(new Error(e.message||'Error del detector'));
      worker.onmessage=({data})=>{
        if(data.type==='ready'){clearTimeout(timeout);ready=true;resolve()}
        if(data.type==='error'){
          if(!ready)fail(new Error(data.message));
          else if(data.shotId){if(pendingShot?.id===data.shotId)finishShot(null)}
          else{busy=false;latest=null;nextRun=performance.now()+250}
        }
        if(data.type==='result'){
          if(data.shotId){
            if(pendingShot?.id===data.shotId){
              const shot=pendingShot;
              finishShot(data.generation===generation?targetFromMask(data,shot.players,shot.zone):null);
            }
          }else{busy=false;nextRun=performance.now()+50}
          if(data.generation===generation&&data.capturedAt>=capturedAt){latest=data;capturedAt=data.capturedAt}
        }
      };
      worker.postMessage({type:'init'});
    }catch(e){fail(e)}
  });
  return loading;
}

export function resetVision(){
  generation++;latest=null;capturedAt=0;nextRun=0;finishShot(null);
}

// Keep the entire source in normalized coordinates for zoom and shotgun spread.
// Some cameras return a larger stream than requested.
function snapshot(video,canvas,context,limit){
  const scale=Math.min(1,limit/Math.max(video.videoWidth,video.videoHeight));
  const width=Math.max(1,Math.round(video.videoWidth*scale));
  const height=Math.max(1,Math.round(video.videoHeight*scale));
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  context.drawImage(video,0,0,width,height);
  return createImageBitmap(canvas);
}

export async function updateVision(video,zone=null){
  if(!ready||busy||pendingShot||video.readyState<2||performance.now()<nextRun)return;
  busy=true;
  const now=performance.now(),frameGeneration=generation,crop=visibleCameraCrop(video);
  let bitmap;
  try{
    if(mobileRuntime)bitmap=await snapshot(video,trackingFrame,trackingContext,480);
    else{
      try{bitmap=await createImageBitmap(video)}
      catch{bitmap=await snapshot(video,trackingFrame,trackingContext,Infinity)}
    }
    if(frameGeneration!==generation||!worker){bitmap.close();busy=false;return}
    worker.postMessage({type:'frame',bitmap,crop,zone,capturedAt:now,generation:frameGeneration},[bitmap]);
  }catch(e){
    bitmap?.close();busy=false;nextRun=performance.now()+250;
    console.warn('Captura:',e);
  }
}

function targetFromMask(result,players,zone){
  const player=players.length===1?players[0]:null;
  if(zone&&player){
    const coverage=shotgunCoverage(result?.mask,zone);
    return coverage>0?{id:player.id,offset:0,proximity:result.proximity,coverage}:null;
  }
  return result?.hit&&player?{id:player.id,offset:result.offset,proximity:result.proximity}:null;
}
export function inspectTargets(video,players,zone=null){
  if(!ready||!latest||performance.now()-capturedAt>500||!video.videoWidth||video.readyState<2)return {mask:null,confidence:0,target:null};
  return {mask:latest.mask,confidence:zone?shotgunCoverage(latest.mask,zone):latest.confidence,target:targetFromMask(latest,players,zone)};
}
function finishShot(result){
  if(!pendingShot)return;
  const shot=pendingShot;pendingShot=null;
  clearTimeout(shot.timer);shot.resolve(result);
}
export function findTarget(video,players,zone=null){
  if(!shotReady()||video.readyState<2||!video.videoWidth)return Promise.resolve(null);
  return new Promise(resolve=>{
    const id=++shotSequence,frameGeneration=generation,now=performance.now(),crop=visibleCameraCrop(video);
    const shot=pendingShot={id,resolve,players,zone,timer:setTimeout(()=>{if(pendingShot?.id===id)finishShot(null)},1500)};
    let capture;
    try{capture=snapshot(video,shotFrame,shotContext,mobileRuntime?graphics.cameraWidth:Infinity)}
    catch{finishShot(null);return}
    capture.then(bitmap=>{
      if(pendingShot!==shot||generation!==frameGeneration||!worker){bitmap.close();return}
      try{worker.postMessage({type:'frame',bitmap,crop,zone,capturedAt:now,generation:frameGeneration,shotId:id},[bitmap])}
      catch(e){bitmap.close();finishShot(null)}
    }).catch(()=>{if(pendingShot===shot)finishShot(null)});
  });
}
