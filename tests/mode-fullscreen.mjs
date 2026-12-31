import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../js/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const modes=Array.from(html.matchAll(/<button[^>]*data-mode="([^"]+)"/g),m=>({id:m[1]}));
assert.equal(modes.length,5);
const back={},opened=[];
const start=source.indexOf("for(const button of modeHome.querySelectorAll('[data-mode]'))");
const end=source.indexOf("document.addEventListener('keydown'",start);
vm.runInNewContext(source.slice(start,end),{
  modeHome:{querySelectorAll:()=>modes},$:()=>back,showMode:button=>opened.push(button)
});
for(const mode of modes){
  mode.onclick();
  back.onclick();
  assert.deepEqual(opened.splice(0),[mode,null]);
}
assert.doesNotMatch(source+html,/(request|exit|cancel)fullscreen\s*\(/i);
