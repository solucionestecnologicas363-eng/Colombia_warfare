import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {evaluatePersonMask} from '../js/vision-mask.js';
import {shotgunCoverage} from '../js/shot-zone.js';

let now=0,cost=100,draws=[],targetWidth=0;
const env={self:{},performance:{now:()=>now},OffscreenCanvas:class{
  getContext(){return {drawImage:(bitmap,x,y,width,height)=>draws.push({x,y,width,height})}}
}};
const worker=readFileSync(new URL('../js/vision-worker.js',import.meta.url),'utf8');
vm.runInNewContext(worker+'\nself.init=(s,e,c)=>{segmenter=s;evaluatePersonMask=e;shotgunCoverage=c}',env);
env.self.init({segment(frame,callback){
  now+=cost;
  const pixels=new Float32Array(128*128);
  // Simular una silueta que solo se distingue al ampliar el centro.
  if(draws.at(-1).width<targetWidth){
    for(let y=40;y<88;y++)pixels.fill(.96,y*128+58,y*128+70);
  }
  callback({confidenceMasks:[{width:128,height:128,getAsFloat32Array:()=>pixels}]});
}},evaluatePersonMask,shotgunCoverage);
function shoot(burst=false,zone=null){
  draws=[];
  return env.detect({width:960,height:540},env.centeredCrop(1,1),zone,true,burst);
}
for(let i=0;i<4;i++)assert.equal(shoot(true).hit,false);
assert.equal(draws.length,1);
targetWidth=300;
assert(shoot().hit);
assert.equal(draws.length,1);
assert.equal(draws[0].x+draws[0].width/2,480);
assert.equal(draws[0].y+draws[0].height/2,270);
targetWidth=0;
assert(!shoot(false,{radiusX:.18,radiusY:.2}).hit);
assert(draws[0].width>=960*.36&&draws[0].height>=540*.4);
assert.equal(draws.at(-1).width,960);
cost=12;
for(let i=0;i<16;i++)assert(!shoot(true).hit);
assert.equal(draws.length,2);
targetWidth=160;
assert(shoot().hit);
assert.equal(draws[0].width,960);
targetWidth=500;
const detail=shoot(true);
assert(detail.hit);
assert.equal(detail.mask.crop.width,.5);
console.log('Detección adaptativa verificada con tiempos y siluetas simulados.');

const {scopeCrop}=await import('../js/shot-zone.js');
const video={videoWidth:1280,videoHeight:720};
const scope=scopeCrop(video,6);
assert.equal(scope.width*1280,120);
assert.equal(scope.height*720,120);
assert.equal(scope.x+scope.width/2,.5);
assert.equal(scope.y+scope.height/2,.5);
assert.equal(scopeCrop(video,1),null);
const spread=scopeCrop(video,6,{radiusX:.08,radiusY:.16});
assert(spread.width>=.16&&spread.height>=.32);
draws=[];
targetWidth=0;
const scoped=env.detect({width:120,height:120},scope,null,true,true,true);
assert.equal(scoped.hit,false);
assert.equal(scoped.mask.crop,scope);
assert.equal(draws.length,1);
assert.equal(draws[0].width,120);
