import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const manifest=JSON.parse(read('manifest.json'));
assert.equal(manifest.display,'standalone');
assert(!manifest.display_override?.includes('fullscreen'));
const html=read('index.html'),source=read('js/app.js');
const scripts=readdirSync(new URL('../js/',import.meta.url)).filter(name=>name.endsWith('.js'));
for(const file of ['index.html',...scripts.map(name=>'js/'+name)]){
  assert.doesNotMatch(read(file),/(?:request|exit|cancel|enter)fullscreen\b/i,file);
}

const nav=html.match(/<nav aria-label="Modos de juego y ajustes">([\s\S]*?)<\/nav>/)[1];
assert.equal(nav.match(/<button /g).length,6);
assert.match(nav,/id="lobby-controls-btn"/);
const modes=Array.from(nav.matchAll(/data-mode="([^"]+)" aria-controls="([^"]+)"/g),
  ([,mode,id])=>({dataset:{mode},getAttribute:()=>id,focus(){}}));
assert.equal(modes.length,5);
const panels=modes.map(m=>({id:m.getAttribute()}));
const nodes=new Map();
function $(id){
  if(!nodes.has(id))nodes.set(id,{focus(){},classList:{add(){},remove(){},toggle(){}}});
  return nodes.get(id);
}
const context=vm.createContext({$,modeHome:{querySelectorAll:()=>modes},
  modeSettings:{querySelectorAll:()=>panels,querySelector:()=>null},
  selectedModeButton:null,playStatus:{remove(){}},SoloWorld:true,clearMenuFocus(){},
  started:false,menuControlsPreview:false,hudEditor:{apply(){},close(){}},
  settingsButtons:[{focus(){}}],selectSettings(){}});
vm.runInContext(source.slice(source.indexOf('function showMode(button)'),source.indexOf("document.addEventListener('keydown'",source.indexOf('function showMode(button)'))),context);
for(const mode of modes){
  mode.onclick();
  assert.equal(context.modeSettings.hidden,false);
  assert.deepEqual(panels.filter(p=>!p.hidden).map(p=>p.id),[mode.getAttribute()]);
  $('#modes-back').onclick();
  assert.equal(context.modeHome.hidden,false);
}
vm.runInContext(source.slice(source.indexOf('function openSettings(preview)'),source.indexOf("$('#hud-preview-select').onchange")),context);
$('#lobby-controls-btn').onclick();
assert.equal(context.menuControlsPreview,true);
$('#resume-btn').onclick();
assert.equal(context.menuControlsPreview,false);
assert.equal($('#lobby').inert,false);
