export const mobileRuntime=Boolean(globalThis.ReactNativeWebView)||/Android|iPhone|iPad/i.test(globalThis.navigator?.userAgent||'');

const profiles={
  low:{cameraWidth:960,fps:30,pixels:150000,density:.72,weapon:.5,segments:6,box:2,particles:.13,limit:18,lights:0},
  medium:{cameraWidth:1280,fps:30,pixels:240000,density:.9,weapon:.65,segments:9,box:2,particles:.22,limit:30,lights:1},
  high:{cameraWidth:1280,fps:60,pixels:1550000,density:2,weapon:1.5,segments:24,box:5,particles:1,limit:150,lights:4}
};
const defaultLevel=mobileRuntime?'low':'high';
export let graphics=profiles[defaultLevel];
// La calidad del mapa y la resolución de captura son independientes.
export function cameraWidth(){
  if(!mobileRuntime)return 1920;
  const {hardwareConcurrency:cores,deviceMemory:memory}=globalThis.navigator||{};
  return cores>=8&&(!memory||memory>=4)?1280:graphics.cameraWidth;
}
export function useReflections(){return !mobileRuntime||graphics!==profiles.low}
export function setGraphicsLevel(level){
  const key=typeof level==='string'&&Object.hasOwn(profiles,level)?level:defaultLevel;
  graphics=profiles[key];
  return key;
}

// Keep a fixed deadline so 60/90/120 Hz screens don't accumulate rounding drift.
export class FramePacer{
  constructor(fps=30){this.interval=1000/fps;this.next=0}
  due(now){
    if(now+1<this.next)return false;
    this.next=(this.next && now-this.next<this.interval ? this.next : now)+this.interval;
    return true;
  }
}

// Scale the 3D buffers independently of text and touch controls.
export function initialRenderScale(width,height,maximum=graphics.density){
  return Math.min(globalThis.devicePixelRatio||1,maximum,graphics.density,
    Math.sqrt(graphics.pixels/Math.max(1,width*height)));
}

export class AdaptiveRenderScale{
  constructor(width,height){
    this.maximum=initialRenderScale(width,height);
    this.minimum=this.maximum*.65;
    this.target=graphics.fps;
    this.underLoad=false;
    this.scale=this.maximum;
    this.reset();
  }
  reset(){this.elapsed=0;this.frames=0;this.fastWindows=0;this.cooldown=0}
  observe(milliseconds){
    if(milliseconds<=0)return false;
    // Limit the weight of a background pause, but count sustained slow frames.
    if(milliseconds>250){
      this.underLoad=true;
      this.fastWindows=0;
      milliseconds=250;
    }
    this.elapsed+=milliseconds;this.frames++;
    if(this.elapsed<900)return false;
    const fps=this.frames*1000/this.elapsed;
    this.elapsed=0;this.frames=0;
    this.underLoad=fps<this.target*.92;
    if(this.cooldown>0){this.cooldown--;return false}
    let next=this.scale;
    if(this.underLoad){next=Math.max(this.minimum,this.scale*.90);this.fastWindows=0}
    else if(fps>this.target*.96){
      if(++this.fastWindows>=2){next=Math.min(this.maximum,this.scale+this.maximum*.1);this.fastWindows=0}
    }else this.fastWindows=0;
    if(next===this.scale)return false;
    this.scale=next;this.cooldown=this.underLoad?0:1;return true;
  }
}

// Index only static collision walls. Moving vehicles and mission objects are
// still queried from their live positions by the world.
export class WallIndex{
  constructor(walls,size=8){
    this.size=size;this.cells=new Map();
    for(const wall of walls){
      const left=Math.floor((wall.x-wall.w/2)/size),right=Math.floor((wall.x+wall.w/2)/size);
      const top=Math.floor((wall.z-wall.d/2)/size),bottom=Math.floor((wall.z+wall.d/2)/size);
      for(let x=left;x<=right;x++)for(let z=top;z<=bottom;z++){
        const key=x+','+z;
        let cell=this.cells.get(key);
        if(!cell)this.cells.set(key,cell=[]);
        cell.push(wall);
      }
    }
  }
  query(minX,minZ,maxX,maxZ){
    const size=this.size,left=Math.floor(minX/size),right=Math.floor(maxX/size),top=Math.floor(minZ/size),bottom=Math.floor(maxZ/size);
    const overlaps=w=>w.x+w.w/2>=minX&&w.x-w.w/2<=maxX&&w.z+w.d/2>=minZ&&w.z-w.d/2<=maxZ;
    // Most movement checks fit in one cell, where each wall occurs only once.
    if(left===right&&top===bottom)return this.cells.get(left+','+top)?.filter(overlaps)||[];
    const found=new Set();
    for(let x=left;x<=right;x++)for(let z=top;z<=bottom;z++){
      const cell=this.cells.get(x+','+z);
      if(cell)for(const wall of cell)found.add(wall);
    }
    return [...found].filter(overlaps);
  }
}

// A stable minimum heap avoids sorting the entire A* frontier on every step.
export class PathQueue{
  constructor(){this.items=[];this.sequence=0}
  get length(){return this.items.length}
  before(a,b){return a.node.f<b.node.f||(a.node.f===b.node.f&&a.order<b.order)}
  push(node){
    const items=this.items,entry={node,order:this.sequence++};
    let index=items.length;items.push(entry);
    while(index>0){
      const parent=(index-1)>>1;
      if(!this.before(entry,items[parent]))break;
      items[index]=items[parent];index=parent;
    }
    items[index]=entry;
  }
  pop(){
    const items=this.items;
    if(!items.length)return undefined;
    const first=items[0],last=items.pop();
    if(items.length){
      let index=0;
      while(index*2+1<items.length){
        let child=index*2+1;
        if(child+1<items.length&&this.before(items[child+1],items[child]))child++;
        if(!this.before(items[child],last))break;
        items[index]=items[child];index=child;
      }
      items[index]=last;
    }
    return first.node;
  }
}

// AI can reuse a recent visibility sample while its observer and target
// remain almost stationary. Actual firing still performs a fresh raycast.
export class VisibilityCache{
  constructor(){this.observers=new WeakMap()}
  clear(){this.observers=new WeakMap()}
  query(observer,target,from,to,time,revision,check){
    let targets=this.observers.get(observer);
    if(!targets)this.observers.set(observer,targets=new WeakMap());
    const previous=targets.get(target);
    const moved=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2>.36;
    if(previous&&previous.revision===revision&&time<previous.expires&&!moved(from,previous.from)&&!moved(to,previous.to))return previous.blocked;
    const blocked=check(from,to);
    targets.set(target,{from:{x:from.x,y:from.y,z:from.z},to:{x:to.x,y:to.y,z:to.z},expires:time+.13,revision,blocked});
    return blocked;
  }
}
