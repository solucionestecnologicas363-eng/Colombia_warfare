export function shotgunReticleRadius(reticle){
  const bounds=reticle.getBoundingClientRect();
  // HUD scaling is visual only; the weapon retains its original spread.
  const width=reticle.offsetWidth||bounds.width,height=reticle.offsetHeight||bounds.height;
  return Math.max(1,Math.min(width,height)/2-9);
}

export function shotgunZone(video,reticle){
  if(!video.videoWidth||!video.videoHeight)return null;
  const camera=video.getBoundingClientRect();
  const scale=Math.max(camera.width/video.videoWidth,camera.height/video.videoHeight);
  const radius=shotgunReticleRadius(reticle)/scale;
  if(!Number.isFinite(radius))return null;
  return {radiusX:radius/video.videoWidth,radiusY:radius/video.videoHeight};
}

// The source video is centered and cropped by object-fit:cover and the digital zoom.
export function visibleCameraCrop(video){
  if(!video.videoWidth||!video.videoHeight)return {x:0,y:0,width:1,height:1};
  const camera=video.getBoundingClientRect();
  const scale=Math.max(camera.width/video.videoWidth,camera.height/video.videoHeight);
  if(!Number.isFinite(scale)||scale<=0)return {x:0,y:0,width:1,height:1};
  const width=Math.min(1,video.clientWidth/(video.videoWidth*scale));
  const height=Math.min(1,video.clientHeight/(video.videoHeight*scale));
  return {x:(1-width)/2,y:(1-height)/2,width,height};
}

export function shotgunCoverage(mask,zone){
  if(!mask||!zone)return 0;
  const {width,height,pixels}=mask;
  const crop=mask.crop||{x:0,y:0,width:1,height:1};
  const rx=Math.max(.5,zone.radiusX*width/crop.width),ry=Math.max(.5,zone.radiusY*height/crop.height);
  const cx=(.5-(crop.x||0))*width/crop.width,cy=(.5-(crop.y||0))*height/crop.height;
  let covered=0,total=0;
  for(let y=Math.floor(cy-ry);y<Math.ceil(cy+ry);y++){
    for(let x=Math.floor(cx-rx);x<Math.ceil(cx+rx);x++){
      const dx=(x+.5-cx)/rx,dy=(y+.5-cy)/ry;
      if(dx*dx+dy*dy>1)continue;
      total++;
      if(x>=0&&x<width&&y>=0&&y<height&&pixels[y*width+x]>=179)covered++;
    }
  }
  return total?covered/total:0;
}

// Una región cuadrada conserva la proporción del cuerpo al entrar al segmentador.
// Las coordenadas se mantienen relativas al sensor incluso con zoom digital.
export function scopeCrop(video,zoom,zone=null){
  const {videoWidth:w,videoHeight:h}=video;
  if(!(zoom>=3.5)||!w||!h)return null;
  const side=Math.max(96,Math.min(w,h)/zoom);
  const width=Math.min(1,Math.max(side/w,(zone?.radiusX||0)*2.4));
  const height=Math.min(1,Math.max(side/h,(zone?.radiusY||0)*2.4));
  return {x:(1-width)/2,y:(1-height)/2,width,height};
}
