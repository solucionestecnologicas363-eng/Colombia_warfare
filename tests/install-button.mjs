import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('beforeinstallprompt'))[1];
for(const installed of [true,false]){
  const buttons=[{hidden:true},{hidden:true}],events={},tip={};
  const help={showModal(){this.open=true},close(){this.open=false}};
  vm.runInNewContext(script,{window:{isSecureContext:true,addEventListener:(name,fn)=>events[name]=fn},
    document:{querySelectorAll:()=>buttons,getElementById:id=>id==='install-help'?help:tip},
    navigator:{userAgent:'Desktop'},matchMedia:()=>({matches:installed})});
  assert(buttons.every(b=>b.hidden===installed));
  if(installed)continue;
  await buttons[0].onclick();
  assert(help.open&&tip.textContent.includes('Chrome'));
  let requests=0;
  events.beforeinstallprompt({preventDefault(){},prompt(){requests++}});
  assert(!help.open);
  await buttons[1].onclick();
  assert.equal(requests,1);
  assert(!buttons[1].hidden);
  events.appinstalled();
  assert(buttons.every(b=>b.hidden));
}
