let segmenter,personDetector,shotgunCoverage,evaluatePersonMask;
let processingSize=640;
let speed='normal',averageMs=0,samples=0;

// Medir una sola pasada para que los intentos extra no alteren la clasificación.
function measurePass(ms){
  if(ms<=0||!Number.isFinite(ms))return;
  ms=Math.min(ms,300);
  averageMs=samples?averageMs*.75+ms*.25:ms;
  if(++samples<3)return;
  if(averageMs>75)speed='slow';
  else if(averageMs<24)speed='fast';
  else if((speed==='fast'&&averageMs>34)||(speed==='slow'&&averageMs<55))speed='normal';
}
const frame=new OffscreenCanvas(320,240);
const context=frame.getContext('2d');

function drawCrop(bitmap,crop){
  const sourceWidth=Math.max(1,bitmap.width*crop.width);
  const sourceHeight=Math.max(1,bitmap.height*crop.height);
  const scale=Math.min(1,processingSize/Math.max(sourceWidth,sourceHeight));
  const width=Math.max(1,Math.round(sourceWidth*scale));
  const height=Math.max(1,Math.round(sourceHeight*scale));
  if(frame.width!==width||frame.height!==height){frame.width=width;frame.height=height}
  context.drawImage(bitmap,bitmap.width*crop.x,bitmap.height*crop.y,sourceWidth,sourceHeight,0,0,width,height);
}

function analyze(bitmap,crop,source=crop){
  drawCrop(bitmap,source);
  let analysis;
  segmenter.segment(frame,result=>{
    const masks=result.confidenceMasks;
    const mask=masks?.[1]||masks?.[0];
    if(!mask)throw new Error('No se recibió la máscara de persona');
    analysis=evaluatePersonMask(mask.getAsFloat32Array(),mask.width,mask.height,crop);
  });
  return analysis;
}

function centeredCrop(width,height){
  return {x:(1-width)/2,y:(1-height)/2,width,height};
}
function personCrop(bitmap,base,zone){
  if(!personDetector)return null;
  drawCrop(bitmap,base);
  const detections=personDetector.detect(frame).detections||[];
  const rx=zone?.radiusX||0,ry=zone?.radiusY||0;
  const candidates=[];
  for(const detection of detections){
    const category=detection.categories?.find(item=>item.categoryName==='person'||item.index===0);
    const box=detection.boundingBox;
    if(!box||!category||category.score<.38)continue;
    const x=base.x+box.originX/frame.width*base.width,y=base.y+box.originY/frame.height*base.height;
    const width=box.width/frame.width*base.width,height=box.height/frame.height*base.height;
    if(width<=0||height<=0||x>.5+rx||x+width<.5-rx||y>.5+ry||y+height<.5-ry)continue;
    candidates.push({x,y,width,height,score:category.score});
  }
  candidates.sort((a,b)=>b.score-a.score);
  const box=candidates[0];
  if(!box)return null;
  // Include the full person, some background and the complete reticle.
  const padX=Math.max(box.width*.22,36/bitmap.width),padY=Math.max(box.height*.18,36/bitmap.height);
  const x=Math.max(0,Math.min(box.x-padX,.5-rx-padX));
  const y=Math.max(0,Math.min(box.y-padY,.5-ry-padY));
  const right=Math.min(1,Math.max(box.x+box.width+padX,.5+rx+padX));
  const bottom=Math.min(1,Math.max(box.y+box.height+padY,.5+ry+padY));
  const width=right-x,height=bottom-y;
  return width*height<base.width*base.height*.92?{x,y,width,height}:null;
}

function detect(bitmap,visible,zone,shot,burst,scoped=false){
  const slow=speed==='slow',fast=speed==='fast';
  processingSize=slow?384:shot?640:480;
  const started=performance.now();
  const base=zone?centeredCrop(1,1):visible;
  const valid=result=>zone?shotgunCoverage(result.mask,zone)>0:result.hit;
  // En ráfaga el fotograma ya está recortado. Mantener coordenadas de cámara.
  if(burst||scoped){
    const primary=analyze(bitmap,visible,centeredCrop(1,1));
    const elapsed=performance.now()-started;
    measurePass(elapsed);
    if(scoped||primary.hit||!fast||elapsed>30||bitmap.width<256||bitmap.height<160)return primary;
    const detail=analyze(bitmap,centeredCrop(visible.width*.5,visible.height*.5),centeredCrop(.5,.5));
    return detail.hit&&detail.areaFraction>=.0015?detail:primary;
  }
  // En equipos lentos probar primero el centro. Si falla, recuperar la vista general.
  const focus=centeredCrop(
    Math.min(base.width,Math.max(.26,128/bitmap.width,(zone?.radiusX||0)*2.4)),
    Math.min(base.height,Math.max(.26,96/bitmap.height,(zone?.radiusY||0)*2.4))
  );
  const focused=slow&&shot&&focus.width<base.width*.9&&focus.height<base.height*.9;
  const primary=analyze(bitmap,focused?focus:base);
  measurePass(performance.now()-started);
  if(valid(primary))return primary;
  if(focused){
    if(performance.now()-started<500)return analyze(bitmap,base);
    return primary;
  }
  let best=primary;

  // Analyze a smaller native-resolution region around the crosshair when the
  // target is too small for the full-view pass.
  const width=Math.min(base.width,Math.max(base.width*.42,zone?zone.radiusX*2.4:0,96/bitmap.width));
  const height=Math.min(base.height,Math.max(base.height*.42,zone?zone.radiusY*2.4:0,96/bitmap.height));
  if((width<base.width*.98||height<base.height*.98)&&performance.now()-started<(shot?450:130)){
    const detail=analyze(bitmap,centeredCrop(width,height));
    if(detail.areaFraction>=.0015&&valid(detail))return detail;
    if(detail.confidence>best.confidence+.08&&detail.areaFraction>=.0015)best=detail;
  }
  // Segunda escala para siluetas lejanas. Conservar toda la zona de la escopeta.
  if(shot&&performance.now()-started<300){
    const farWidth=Math.max(.22,zone?zone.radiusX*2.4:0,128/bitmap.width);
    const farHeight=Math.max(.22,zone?zone.radiusY*2.4:0,112/bitmap.height);
    if(farWidth<width*.9&&farHeight<height*.9){
      const far=analyze(bitmap,centeredCrop(farWidth,farHeight));
      if(far.areaFraction>=.0015&&valid(far))return far;
    }
  }
  if(fast&&shot&&performance.now()-started<140){
    const w=Math.max(.14,(zone?.radiusX||0)*2.4,112/bitmap.width);
    const h=Math.max(.14,(zone?.radiusY||0)*2.4,88/bitmap.height);
    if(w<width*.8&&h<height*.8){
      const tiny=analyze(bitmap,centeredCrop(w,h));
      if(tiny.areaFraction>=.0015&&valid(tiny))return tiny;
    }
  }
  // The existing person detector provides a better crop for distant or
  // partially visible people. Its bounding box alone never counts as a hit.
  if(shot&&personDetector&&performance.now()-started<650){
    try{
      const crop=personCrop(bitmap,base,zone);
      if(crop&&performance.now()-started<850){
        const detail=analyze(bitmap,crop);
        if(detail.areaFraction>=.0015&&valid(detail))return detail;
        if(detail.confidence>best.confidence+.08&&detail.areaFraction>=.0015)best=detail;
      }
    }catch(error){console.warn('Detector auxiliar:',error)}
  }
  return {...best,hit:false};
}

self.onmessage=async ({data})=>{
  if(data.type==='init'){
    try{
      const {FilesetResolver,ImageSegmenter,ObjectDetector}=await import('../vendor/mediapipe/vision_bundle.mjs');
      ({shotgunCoverage}=await import('./shot-zone.js'));
      ({evaluatePersonMask}=await import('./vision-mask.js'));
      const files=await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm',self.location.href).href);
      segmenter=await ImageSegmenter.createFromOptions(files,{
        baseOptions:{modelAssetPath:new URL('../vendor/mediapipe/person-mask.tflite',self.location.href).href},
        runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true
      });
      segmenter.segment(frame,()=>{});
      self.postMessage({type:'ready'});
      // Load the optional second model after the primary detector is ready.
      ObjectDetector.createFromOptions(files,{
        baseOptions:{modelAssetPath:new URL('../vendor/mediapipe/det.tflite',self.location.href).href},
        runningMode:'IMAGE',scoreThreshold:.38,maxResults:6,categoryAllowlist:['person']
      }).then(detector=>{personDetector=detector;self.postMessage({type:'person-detector-ready'})}).catch(error=>console.warn('Detector auxiliar no disponible:',error));
    }catch(e){self.postMessage({type:'error',message:e.message})}
    return;
  }
  if(data.type==='frame'){
    const {bitmap,generation,capturedAt,shotId,crop,zone}=data;
    try{
      const result=detect(bitmap,crop||centeredCrop(1,1),zone,Boolean(shotId),data.burst,data.scoped);
      self.postMessage({type:'result',...result,speed,generation,capturedAt,shotId},[result.mask.pixels.buffer]);
    }catch(e){self.postMessage({type:'error',message:e.message,shotId})}
    finally{bitmap.close()}
  }
};
