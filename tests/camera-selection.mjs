import assert from 'node:assert/strict';
import {Camera} from '../js/camera.js';
globalThis.window={isSecureContext:true};
globalThis.cancelAnimationFrame=()=>{};
let closed=0;
const requests=[];
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async({video})=>{
  requests.push(video);
  if(requests.length===2)throw Error('Resolución no disponible');
  const track={label:'Trasera',stop(){closed++}};
  return {getTracks:()=>[track],getVideoTracks:()=>[track]};
}}});
const test=new Camera({play(){},setAttribute(){},readyState:3,videoWidth:1280,videoHeight:720},null);
await test.start();
assert.equal(test.description,'Trasera · 1280 × 720');
await test.start();
assert.equal(closed,1);
assert.equal(requests.length,3);
for(const options of requests){
  assert.equal(options.facingMode.ideal,'environment');
  assert.equal(options.deviceId,undefined);
}
assert.equal(requests[2].width.ideal,640);
test.stop();
assert.equal(closed,2);
