import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../js/auth.js',import.meta.url),'utf8');
const elements=new Map();
function element(id){
  if(!elements.has(id))elements.set(id,{classList:{contains:()=>false},querySelector:()=>({})});
  return elements.get(id);
}
let onChange,requests=0;
const mode={matches:false,addEventListener(type,fn){onChange=fn}};
const env={document:{getElementById:element,querySelectorAll:()=>[]},navigator:{},window:{open(){}},crypto,
  AbortController,URLSearchParams,matchMedia:query=>query==='(display-mode: standalone)'?mode:{matches:false},addEventListener(){},setInterval(){},clearInterval(){},
  fetch:async()=>{requests++;return {ok:false}}};
await vm.runInNewContext('(async()=>{'+source+'})()',env);
element('privacy-accept').onclick();
assert.equal(element('app-registration').hidden,true);
assert.equal(element('install-notice').hidden,false);
await element('send-code').onclick();
assert.equal(requests,0);
assert.equal(element('device-code').textContent,'');
assert(!decodeURIComponent(element('buy-whatsapp').href).includes('Mi código'));
mode.matches=true;
onChange();
assert.equal(element('app-registration').hidden,false);
assert.equal(element('install-notice').hidden,true);
await element('send-code').onclick();
assert.equal(requests,1);
mode.matches=false;
onChange();
assert.equal(element('app-registration').hidden,true);
env.navigator.standalone=true;
onChange();
assert.equal(element('app-registration').hidden,false);

for(const browserFullscreen of [false,true]){
  elements.clear();
  const context={...env,navigator:{},document:{...env.document,fullscreenElement:browserFullscreen?{}:null},
    matchMedia:query=>({matches:query==='(display-mode: fullscreen)'})};
  await vm.runInNewContext('(async()=>{'+source+'})()',context);
  element('privacy-accept').onclick();
  assert.equal(element('app-registration').hidden,browserFullscreen);
  const previous=requests;
  await element('send-code').onclick();
  assert.equal(requests,previous+(browserFullscreen?0:1));
}

// Simular una instalación sin abrir WhatsApp ni enviar datos reales.
elements.clear();
const chats=[],registrations=[];
let confirm;
const app={...env,window:{open:url=>chats.push(new URL(url))},navigator:{standalone:true},
  localStorage:{getItem:key=>key==='ghostline:device-code'?'654321':null,setItem(){}},
  fetch:async(url,{body})=>{
    if(body.get('action')==='register'){
      registrations.push(body.get('code'));
      await new Promise(resolve=>{confirm=resolve});
    }
    return {ok:true,json:async()=>({ok:true,approved:false})};
  }};
await vm.runInNewContext('(async()=>{'+source+'})()',app);
element('privacy-accept').onclick();
const request=element('send-code');
assert.equal(request.textContent,'Solicitar activación');
for(let i=1;i<=2;i++){
  const pending=request.onclick();
  assert.equal(request.disabled,true);
  assert.equal(element('activation-progress').hidden,false);
  await request.onclick();
  assert.equal(chats.length,0);
  const link=new URL(element('buy-whatsapp').href);
  assert.equal(link.pathname,'/573122284474');
  assert.equal(link.searchParams.get('text'),'Hola, quiero comprar el juego Ghostline Colombia. Mi código de activación es 654321.');
  assert.equal(registrations.at(-1),'654321');
  confirm();
  await pending;
  assert.equal(chats.length,0);
  assert.equal(element('activation-progress').hidden,false);
  assert.equal(request.disabled,false);
  assert.equal(request.textContent,'Volver a solicitar');
}
assert(readFileSync(new URL('../index.html',import.meta.url),'utf8').includes('id="device-code"'));
assert.equal(element('device-code').textContent,'654321');
