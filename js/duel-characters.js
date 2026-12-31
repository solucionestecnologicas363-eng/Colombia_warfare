// The selector, sleeve and 3D uniforms share the same badges.
export const characters=[
  {id:'soldier',name:'Ejército colombiano',helmet:2,badge:colombianPatch},
  {id:'elm',name:'ELM',helmet:0,bot:true,badge:enemyInsignia},
  {id:'far-eg',name:'FAR-EG',helmet:1,bot:true,badge:alternateInsignia},
  {id:'n-19',name:'N-19',helmet:3,bot:true,badge:n19Insignia}
];
export function character(id){
  return characters.find(c=>c.id===id)??characters[0];
}

function enemyInsignia(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=144;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#a91924';ctx.fillRect(0,0,256,72);
  ctx.fillStyle='#141414';ctx.fillRect(0,72,256,72);
  ctx.fillStyle='#eee7de';ctx.font='900 82px system-ui, sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('ELM',128,75,226);
  return canvas;
}

function alternateInsignia(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=144;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#e6bc35';ctx.fillRect(0,0,256,48);
  ctx.fillStyle='#244a86';ctx.fillRect(0,48,256,48);
  ctx.fillStyle='#9f2936';ctx.fillRect(0,96,256,48);
  ctx.fillStyle='#f6f3e9';ctx.strokeStyle='#202525';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(119,18);ctx.lineTo(143,12);ctx.lineTo(157,4);ctx.lineTo(162,13);ctx.lineTo(145,34);ctx.lineTo(149,47);ctx.lineTo(174,54);ctx.lineTo(184,77);ctx.lineTo(169,83);ctx.lineTo(171,103);ctx.lineTo(151,111);ctx.lineTo(145,140);ctx.lineTo(132,126);ctx.lineTo(110,117);ctx.lineTo(91,103);ctx.lineTo(78,95);ctx.lineTo(94,78);ctx.lineTo(88,59);ctx.lineTo(101,35);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.fillStyle='#151515';ctx.font='900 28px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('FAR-EG',128,76,100);
  return canvas;
}
function n19Insignia(){
  const canvas=document.createElement('canvas');canvas.width=400;canvas.height=260;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#1209c8';ctx.fillRect(0,0,400,87);
  ctx.fillStyle='#ffffff';ctx.fillRect(0,87,400,87);
  ctx.fillStyle='#d70909';ctx.fillRect(0,174,400,86);
  ctx.fillStyle='#050505';ctx.font='900 87px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('N-19',200,130,320);
  return canvas;
}

function colombianPatch(){
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=40;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#f5ce35';ctx.fillRect(0,0,64,20);
  ctx.fillStyle='#234e9a';ctx.fillRect(0,20,64,10);
  ctx.fillStyle='#bd3039';ctx.fillRect(0,30,64,10);
  return canvas;
}

