import {cameraWidth,mobileRuntime} from './performance.js';
import {scopeCrop,shotgunCoverage,visibleCameraCrop} from './shot-zone.js';

let worker=null,loading=null,ready=false,busy=false,latest=null,capturedAt=0,generation=0,nextRun=0;
const shots=new Map();
let shotSequence=0,burstScale=0,lastBurst=0,lastBurstResult=0;
const burstScales=[.42,.18,1];
let detectorSpeed='normal';

// Recortar antes de reducir conserva el detalle del centro sin ampliar el búfer.
function burstCrop(video,visible,now){
  if(now-lastBurst>500)burstScale=0;
  lastBurst=now;
  const factor=burstScale===0&&detectorSpeed==='slow' ? .29 : burstScales[burstScale];
  const width=Math.min(visible.width,Math.max(factor,128/video.videoWidth));
  const height=Math.min(visible.height,Math.max(factor,96/video.videoHeight));
  return {x:(1-width)/2,y:(1-height)/2,width,height};
}
const shotFrame=document.createElement('canvas');
const shotContext=shotFrame.getContext('2d');
const trackingFrame=document.createElement('canvas');
const trackingContext=trackingFrame.getContext('2d');
export const visionReady=()=>ready;
export const shotReady=()=>ready&&!shots.size;

export function loadVision(){
  if(ready)return Promise.resolve();
  if(loading)return loading;
  loading=new Promise((resolve,reject)=>{
    const fail=error=>{
      clearTimeout(timeout);
      worker?.terminate();worker=null;ready=false;busy=false;loading=null;cancelShots();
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
          else if(data.shotId){finishShot(data.shotId,null)}
          else{busy=false;latest=null;nextRun=performance.now()+250}
        }
        if(data.type==='result'){
          if(data.speed&&data.generation===generation)detectorSpeed=data.speed;
          if(data.shotId){
            const shot=shots.get(data.shotId);
            if(shot){
              // Mantener el encuadre que funcionó, nunca el impacto anterior.
              if(shot.burst&&data.shotId>lastBurstResult&&data.generation===generation){
                lastBurstResult=data.shotId;
                burstScale=data.hit?shot.scale:(shot.scale+1)%burstScales.length;
              }
              finishShot(data.shotId,data.generation===generation?targetFromMask(data,shot.players,shot.zone):null);
            }
          }else{busy=false;nextRun=performance.now()+(detectorSpeed==='slow'?150:50)}
          if(data.generation===generation&&data.capturedAt>=capturedAt){latest=data;capturedAt=data.capturedAt}
        }
      };
      worker.postMessage({type:'init'});
    }catch(e){fail(e)}
  });
  return loading;
}

export function resetVision(){
  burstScale=0;lastBurst=0;generation++;latest=null;capturedAt=0;nextRun=0;cancelShots();
}

// Keep the entire source in normalized coordinates for zoom and shotgun spread.
// Some cameras return a larger stream than requested.
function snapshot(video,canvas,context,limit,crop=null){
  const sourceWidth=video.videoWidth*(crop?.width??1),sourceHeight=video.videoHeight*(crop?.height??1);
  const scale=Math.min(1,limit/Math.max(sourceWidth,sourceHeight));
  const width=Math.max(1,Math.round(sourceWidth*scale));
  const height=Math.max(1,Math.round(sourceHeight*scale));
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  context.drawImage(video,(video.videoWidth-sourceWidth)/2,(video.videoHeight-sourceHeight)/2,
    sourceWidth,sourceHeight,0,0,width,height);
  return createImageBitmap(canvas);
}

export async function updateVision(video,zone=null,zoom=1){
  if(!ready||busy||shots.size||video.readyState<2||performance.now()<nextRun)return;
  busy=true;
  const now=performance.now(),frameGeneration=generation,scope=scopeCrop(video,zoom,zone),crop=scope||visibleCameraCrop(video);
  let bitmap;
  try{
    if(scope||mobileRuntime)bitmap=await snapshot(video,trackingFrame,trackingContext,480,scope);
    else{
      try{bitmap=await createImageBitmap(video)}
      catch{bitmap=await snapshot(video,trackingFrame,trackingContext,Infinity)}
    }
    if(frameGeneration!==generation||!worker){bitmap.close();busy=false;return}
    worker.postMessage({type:'frame',bitmap,crop,zone,scoped:!!scope,capturedAt:now,generation:frameGeneration},[bitmap]);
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
function finishShot(id,result){
  const shot=shots.get(id);
  if(!shot)return;
  shots.delete(id);
  clearTimeout(shot.timer);
  shot.resolve(result);
}
function cancelShots(){
  for(const id of shots.keys())finishShot(id,null);
}
export function findTarget(video,players,zone=null,burst=false,zoom=1){
  // Una captura en proceso y como máximo una en espera. Nunca reutilizar un impacto.
  if(!ready||shots.size>=(burst?2:1)||video.readyState<2||!video.videoWidth)return Promise.resolve(null);
  return new Promise(resolve=>{
    const id=++shotSequence,frameGeneration=generation,now=performance.now(),visible=visibleCameraCrop(video);
    const scope=scopeCrop(video,zoom,zone);
    const crop=scope||(burst?burstCrop(video,visible,now):visible);
    shots.set(id,{resolve,players,zone,burst:burst&&!scope,scale:burstScale,timer:setTimeout(()=>finishShot(id,null),1500)});
    let capture;
    const burstLimit=detectorSpeed==='fast'?640:detectorSpeed==='slow'?384:480;
    const limit=burst?burstLimit:mobileRuntime?cameraWidth():Infinity;
    try{capture=snapshot(video,shotFrame,shotContext,limit,(scope||burst)?crop:null)}
    catch{finishShot(id,null);return}
    capture.then(bitmap=>{
      if(!shots.has(id)||generation!==frameGeneration||!worker){bitmap.close();return}
      try{worker.postMessage({type:'frame',bitmap,crop,zone,capturedAt:now,generation:frameGeneration,shotId:id,burst,scoped:!!scope},[bitmap])}
      catch(e){bitmap.close();finishShot(id,null)}
    }).catch(()=>finishShot(id,null));
  });
}
