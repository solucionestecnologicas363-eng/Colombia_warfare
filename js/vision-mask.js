const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

function sample(pixels,width,height,x,y){
  x=clamp(x,0,width-1);y=clamp(y,0,height-1);
  const left=Math.floor(x),top=Math.floor(y),right=Math.min(width-1,left+1),bottom=Math.min(height-1,top+1);
  const fx=x-left,fy=y-top;
  const a=pixels[top*width+left]*(1-fx)+pixels[top*width+right]*fx;
  const b=pixels[bottom*width+left]*(1-fx)+pixels[bottom*width+right]*fx;
  return (a*(1-fy)+b*fy)/255;
}

// Retain pixels supported by nearby foreground. This removes isolated specks
// without dilating the outline or painting background into the silhouette.
export function cleanPersonMask(probabilities,width,height){
  const raw=new Uint8Array(probabilities.length);
  for(let i=0;i<raw.length;i++){
    const value=probabilities[i];
    raw[i]=Number.isFinite(value)?Math.round(clamp(value,0,1)*255):0;
  }
  const pixels=new Uint8Array(raw.length);
  let area=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const index=y*width+x,value=raw[index];
    if(value<128)continue;
    let support=0,strong=0;
    for(let ny=Math.max(0,y-1);ny<=Math.min(height-1,y+1);ny++)for(let nx=Math.max(0,x-1);nx<=Math.min(width-1,x+1);nx++){
      if(nx===x&&ny===y)continue;
      const neighbor=raw[ny*width+nx];
      if(neighbor>=153)support++;
      if(neighbor>=194)strong++;
    }
    if(support>=2||(value>=224&&strong>=1)){
      pixels[index]=value;
      if(value>=179)area++;
    }
  }
  return {pixels,areaFraction:area/Math.max(1,raw.length)};
}

export function evaluatePersonMask(probabilities,width,height,crop){
  const {pixels,areaFraction}=cleanPersonMask(probabilities,width,height);
  const centerX=(.5-crop.x)/crop.width*width-.5;
  const centerY=(.5-crop.y)/crop.height*height-.5;
  const inside=centerX>=-.5&&centerX<=width-.5&&centerY>=-.5&&centerY<=height-.5;
  const center=inside?sample(pixels,width,height,centerX,centerY):0;
  let confidence=0,nearby=0;
  if(inside){
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const probability=sample(pixels,width,height,centerX+dx,centerY+dy);
      confidence+=probability;
      if((dx||dy)&&probability>=.68)nearby++;
    }
    confidence/=9;
  }
  // A solid core needs consistent support; a thin limb can pass with a strong
  // center and a connected neighbor. An isolated bright pixel cannot pass.
  const hit=inside&&((center>=.72&&confidence>=.60&&nearby>=2)||(center>=.86&&nearby>=1&&confidence>=.29));
  let offset=0;
  if(hit){
    const row=clamp(Math.round(centerY),0,height-1),cx=clamp(Math.round(centerX),0,width-1);
    let left=cx,right=cx;
    while(left>0&&pixels[row*width+left-1]>=166)left--;
    while(right<width-1&&pixels[row*width+right+1]>=166)right++;
    offset=clamp(Math.abs(centerX-(left+right)/2)/Math.max(1,(right-left+1)/2),0,1);
  }
  const apparentSize=Math.sqrt(areaFraction*crop.width*crop.height);
  const proximity=clamp((apparentSize-.12)/.38,0,1);
  return {hit,confidence,center,areaFraction,offset,proximity,mask:{width,height,pixels,crop}};
}
