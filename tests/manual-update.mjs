import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,existsSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const source=read('sw.js'),html=read('index.html');
const version=JSON.parse(read('manifest.json')).version;
assert(html.includes('name="game-version" content="'+version+'"'));
assert(source.includes("const GAME_VERSION='"+version+"'"));
assert(html.includes('id="check-update"'));
const scope='https://example.test/game/',store=new Map(),requests=[];
let remote=version,fail='',stale=false;
const caches={
  async open(name){
    if(!store.has(name)){
      const files=new Map();
      store.set(name,{
        async put(key,response){files.set(key,response)},
        async match(key){return files.get(key)?.clone()},
        async delete(key){return files.delete(key)}
      });
    }
    return store.get(name);
  },
  async keys(){return [...store.keys()]},
  async delete(name){return store.delete(name)}
};
async function fetch(url){
  const file=url.slice(scope.length);
  requests.push(file);
  if(file===fail&&fail)throw Error('Interrupted');
  if(file==='manifest.json')return Response.json({version:remote});
  if(!file||file==='index.html')return new Response(html.replaceAll(version,stale?'0.0.1':remote));
  assert(existsSync(new URL('../'+file,import.meta.url)),file);
  return new Response(file);
}
function worker(release){
  const handlers={};
  const self={registration:{scope},addEventListener:(type,fn)=>handlers[type]=fn,clients:{claim(){}},skipWaiting(){}};
  vm.runInNewContext(source.replaceAll(version,release),{self,URL,Response,caches,fetch,AbortController,clearTimeout,setTimeout,console:{warn(){}}});
  return async (type,data={})=>{
    let job;
    const messages=[];
    handlers[type]({data,waitUntil:promise=>job=promise,ports:[{postMessage:m=>messages.push(m),close(){}}]});
    await job;
    return messages;
  };
}
const current=async()=> (await (await caches.open('ghostline-update-meta')).match(scope+'__ghostline_current__')).json();
let run=worker(version);
await run('install');await run('activate');
await run('message',{type:'COMPLETE_OFFLINE_CACHE'});
assert.equal((await current()).partial,false);
const first=await current();
const check=()=>run('message',{type:'MANUAL_UPDATE',version});
assert.equal((await check()).at(-1).type,'current');
requests.length=0;
remote='9.9.9';
run=worker(remote);
await run('install');await run('activate');
await run('message',{type:'COMPLETE_OFFLINE_CACHE'});
assert.equal((await current()).name,first.name);
assert.deepEqual(requests,[]);
fail='js/app.js';
assert((await check()).at(-1).error);
assert.equal((await current()).name,first.name);
fail='';stale=true;
assert((await check()).at(-1).error);
assert.equal((await current()).name,first.name);
stale=false;
const events=await check();
assert.equal(events.at(-1).type,'updated');
assert.equal(events[0].done,0);
assert.equal(events.at(-2).done,events[0].total);
assert.equal((await current()).gameVersion,remote);
assert.equal((await check()).at(-1).type,'updated');
assert.equal((await run('message',{type:'MANUAL_UPDATE',version:remote})).at(-1).type,'current');

// Comprobar la interfaz con un canal de mensajes real y sin conexión al servidor.
const app=read('js/app.js'),nodes={};
const $=id=>nodes[id]??={showModal(){this.open=true},close(){this.open=false}};
const dialog=$('#update-dialog'),button=$('#check-update'),bar=$('#update-progress');
let mode='current',reloads=0;
const active={state:'activated',addEventListener(){},removeEventListener(){},postMessage(data,[port]){
  assert.equal(data.type,'MANUAL_UPDATE');
  if(mode==='updated'){
    port.postMessage({type:'progress',done:1,total:2,version:remote});
    port.postMessage({type:'progress',done:2,total:2,version:remote});
  }
  port.postMessage(mode==='error'?{error:'Sin conexión'}:{type:mode,version:remote});
  port.close();
}};
const registration={active,async update(){}};
vm.runInNewContext(app.slice(app.indexOf('const updateButton='),app.indexOf('window.ghostlineBooted=true')),{
  $,window:{},location:{pathname:'/',reload(){reloads++}},isSecureContext:true,
  navigator:{serviceWorker:{register:async()=>registration}},document:{querySelector:()=>({content:version})},
  ui:{currentScreen:'lobby'},started:false,preparation:null,MessageChannel,clearTimeout,
  setTimeout:(fn,ms)=>ms===700?fn():setTimeout(fn,ms),addEventListener(){}
});
for(mode of ['current','error','updated']){
  await button.onclick();
  assert(dialog.open);
  if(mode==='updated'){
    assert.equal(bar.hidden,false);
    assert.equal(bar.value,100);
    assert.equal(reloads,1);
  }else{
    assert.equal(reloads,0);
    assert.equal($('#update-close').hidden,false);
    $('#update-close').onclick();
  }
}
