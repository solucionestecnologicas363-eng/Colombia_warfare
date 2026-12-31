const RTC_CONFIG={
  iceServers:[
    {urls:'stun:stun.l.google.com:19302'},
    {urls:'stun:stun1.l.google.com:19302'}
  ],
  iceCandidatePoolSize:4
};
const bytesTo64=bytes=>{let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out)};
const encode=async o=>{
  const raw=new TextEncoder().encode(JSON.stringify(o));
  if(!('CompressionStream'in window))return'GL0.'+bytesTo64(raw);
  const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
  return'GL1.'+bytesTo64(new Uint8Array(await new Response(stream).arrayBuffer()));
};
const decode=async value=>{
  const clean=value.trim().replace(/\s/g,''),dot=clean.indexOf('.'),version=dot>0?clean.slice(0,dot):'OLD',payload=dot>0?clean.slice(dot+1):clean;
  const binary=atob(payload),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  if(version==='OLD')return JSON.parse(decodeURIComponent(escape(binary)));
  const raw=version==='GL1'?await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():bytes;
  return JSON.parse(new TextDecoder().decode(raw));
};
const validMode=mode=>['virtual','coop','zombies'].includes(mode)?mode:'ar';

export class PeerNetwork extends EventTarget{
  constructor({localOnly=false,mode='ar'}={}){super();this.pc=null;this.fast=null;this.reliable=null;this.role=null;this.readyAnnounced=false;this.localOnly=localOnly;this.mode=mode}
  setup(){
    // En una zona Wi-Fi sin Internet se usan candidatos locales, sin
    // consultar servidores STUN. El intercambio sigue siendo por QR.
    this.pc=new RTCPeerConnection(this.localOnly?{iceServers:[],iceCandidatePoolSize:0}:RTC_CONFIG);
    this.pc.onconnectionstatechange=()=>{const s=this.pc.connectionState;if(s==='connected')this.updateReady();else{if(['disconnected','failed','closed'].includes(s))this.readyAnnounced=false;this.emit('state',s)}};
    this.pc.ondatachannel=e=>this.bindChannel(e.channel);
  }
  bindChannel(ch){
    if(ch.label==='state')this.fast=ch;else this.reliable=ch;
    ch.onopen=()=>this.updateReady();
    ch.onclose=()=>{this.readyAnnounced=false;this.emit('state','disconnected')};
    ch.onmessage=e=>{try{this.emit('message',JSON.parse(e.data))}catch{}}
  }
  updateReady(){if(!this.readyAnnounced&&this.pc?.connectionState==='connected'&&this.fast?.readyState==='open'&&this.reliable?.readyState==='open'){this.readyAnnounced=true;this.emit('state','connected')}}
  async host(){
    this.role='host';this.setup();
    this.bindChannel(this.pc.createDataChannel('state',{ordered:false,maxRetransmits:0}));
    this.bindChannel(this.pc.createDataChannel('events',{ordered:true}));
    await this.pc.setLocalDescription(await this.pc.createOffer());await this.gather();
    return await encode({t:'o',s:this.pc.localDescription,localOnly:this.localOnly,...(this.mode!=='ar'?{mode:this.mode}:{})});
  }
  async answer(offerCode){
    this.role='guest';const data=await decode(offerCode);if(data.t!=='o')throw new Error('Este no es un código de anfitrión');
    if(data.localOnly===true)this.localOnly=true;
    this.mode=validMode(data.mode);
    this.setup();
    await this.pc.setRemoteDescription(data.s);await this.pc.setLocalDescription(await this.pc.createAnswer());await this.gather();
    return await encode({t:'a',s:this.pc.localDescription,...(this.mode!=='ar'?{mode:this.mode}:{})});
  }
  async accept(answerCode){const data=await decode(answerCode);if(data.t!=='a')throw new Error('Se esperaba el código de respuesta');if(validMode(data.mode)!==this.mode)throw new Error('Los dos jugadores deben usar el mismo modo y versión');await this.pc.setRemoteDescription(data.s)}
  gather(timeout=this.localOnly?3000:6000){
    if(this.pc.iceGatheringState==='complete')return Promise.resolve();
    return new Promise(resolve=>{const done=()=>{clearTimeout(timer);this.pc.removeEventListener('icegatheringstatechange',check);resolve()},check=()=>this.pc.iceGatheringState==='complete'&&done(),timer=setTimeout(done,timeout);this.pc.addEventListener('icegatheringstatechange',check)});
  }
  send(data,reliable=false){const ch=reliable?this.reliable:this.fast;if(ch?.readyState==='open')try{ch.send(JSON.stringify(data));return true}catch{}return false}
  emit(type,detail){this.dispatchEvent(new CustomEvent(type,{detail}))}
  close(){clearInterval(this.heartbeatTimer);this.send({type:'bye'},true);this.fast?.close();this.reliable?.close();this.pc?.close()}
}
