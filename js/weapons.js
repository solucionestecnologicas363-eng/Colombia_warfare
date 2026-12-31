// CONFIGURACIÓN DE ARMAS
// damage: daño base; rate y reload: milisegundos; mag: cargador;
// reserve: balas de reserva (Infinity = ilimitadas); sound: nombre del efecto.
export const WEAPONS={
  revolver:{name:'Revólver',damage:35,rate:80,spread:1.1,falloff:.08,mag:8,reserve:Infinity,reload:1300,sound:'revolver',reticle:38},
  shotgun:{name:'Escopeta',damage:75,rate:160,spread:7,falloff:.18,mag:6,reserve:74,reload:1550,sound:'shotgun',reticle:112},
  smg:{name:'Metralleta',damage:14,rate:90,spread:2.8,falloff:.25,mag:45,reserve:230,reload:1450,sound:'smg',reticle:44}
};

export function shotDamage(weapon,impact){
  if(!impact)return 0;
  const proximity=Number.isFinite(impact.proximity)?Math.max(0,Math.min(1,impact.proximity)):0;
  const distanceFactor=weapon.sound==='shotgun' ? .32+.68*proximity : 1;
  const coverage=weapon.sound==='shotgun'&&Number.isFinite(impact.coverage)?Math.max(0,Math.min(1,impact.coverage)):1;
  if(!coverage)return 0;
  return Math.max(1,Math.round(weapon.damage*distanceFactor*coverage*(1-weapon.falloff*impact.offset)));
}

// ================================================================
// 1. ARCHIVOS DE SONIDO PERSONALIZADOS — EMPIEZA AQUÍ
// ================================================================
// Guarda tus archivos de audio dentro de la carpeta audio/ del juego.
// file: ruta relativa a index.html; '' usa el sonido generado por código.
// volume: entre 0 (silencio) y 1 (máximo).
// maxMs: duración máxima en milisegundos; 0 reproduce el archivo completo.
// loop: true repite la ráfaga mientras mantienes pulsado el disparo.
// channel: los sonidos del mismo canal se sustituyen, sin superponerse.
// Ejemplo: revolver: {file:'audio/revolver.mp3', volume:.8, maxMs:0}
// Para que un archivo nuevo esté disponible sin conexión, añade su ruta
// a ASSETS en sw.js. Los archivos de esa lista se actualizan automáticamente.
const SOUNDS={
  revolver:  {file:'audio/revolver-shot.wav', volume:1, maxMs:0, channel:'shot'},
  shotgun:   {file:'audio/escopeta-shot.wav', volume:1, maxMs:0, channel:'shot'},
  smg:       {file:'audio/metra-loop.wav', volume:1, maxMs:0, loop:true, channel:'shot'},
  reload:    {file:'audio/recargar-clean.wav', volume:.92, maxMs:950}, // Inicio de recarga.
  reloadEnd: {file:'', volume:1, maxMs:0},               // Recarga terminada.
  hit:       {file:'', volume:1, maxMs:0},               // Impacto confirmado.
  victory:   {file:'', volume:1, maxMs:0}                // Victoria.
};

// Mezcla de los disparos. Los ecos son más suaves que el sonido principal.
// echoDelay y releaseMs determinan el tiempo del eco y el final de la ráfaga.
// echoVolume y feedback controlan cuánto se escucha y cuánto dura el eco.
const SHOT_MIX={
  boost:1.18,             // Amplificación moderada del conjunto.
  echoDelay:.095,         // Primer eco a los 95 ms.
  echoVolume:.18,         // Intensidad del eco.
  feedback:.22,           // Repeticiones progresivamente más suaves.
  echoLowpass:2600,       // Los ecos pierden agudos, como a cierta distancia.
  releaseMs:65           // Desvanecimiento al soltar la metralleta.
};

// Ajuste exclusivo de la metralleta: eco un poco más marcado y prolongado.
const SMG_ECHO={echoDelay:.11,echoVolume:.27,feedback:.32};

let audio,output,masterGain=null,soundVolume=1;
const shotBuses=new Map();
let shotCompressor=null,releasingShot=null;
let automaticSoundTimeout=0;
const sampleBases={};
const buffers=new Map(),activeSamples=new Map(),failedSamples=new Set();
// Sonido alegre para un disparo a la cabeza.
export function headshotFeedback(){
  const ctx=getAudio(),now=ctx.currentTime;
  [784,988,1319,1568].forEach((frequency,i)=>tone(ctx,masterOutput(ctx),now+i*.07,frequency,.22,.22,'triangle'));
}
function tone(ctx,destination,time,frequency,duration,volume,type){
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type=type;osc.frequency.value=frequency;
  gain.gain.setValueAtTime(.001,time);
  gain.gain.exponentialRampToValueAtTime(volume,time+.012);
  gain.gain.exponentialRampToValueAtTime(.001,time+duration);
  osc.connect(gain).connect(destination);osc.start(time);osc.stop(time+duration+.02);
}
// Música de fondo en bucle, con volumen independiente de los efectos.
const ROUND_MUSIC=['audio/ronda-2.mp3','audio/ronda-3.mp3','audio/ronda-4.mp3'];
const THUNDER_SAMPLES=['audio/trueno-1.mp3','audio/trueno-2.mp3','audio/trueno-3.mp3'];
const BOMB_FALL_SAMPLE='audio/bomba-cayendo.mp3',EXPLOSION_SAMPLE='audio/explosiones.mp3';
const DOG_SAMPLES=['audio/perros-1.mp3','audio/perros-2.mp3','audio/perros-3.mp3'];
const dogSounds=new Set();
let lastThunder=-1,thunderSource=null,thunderGain=null;
const MUSIC_LEVEL=.55;
let musicSource=null,musicGain=null,musicVolume=1;
let musicFile='',musicRequest=0;
let musicOffset=Math.floor(Math.random()*ROUND_MUSIC.length),lastOpening=-1;
const musicLoads=new Map();
function seamlessMusicLoop(ctx,buffer){
  // El MP3 tiene silencio al final. Recorta ese margen y mezcla la unión
  // una sola vez durante la precarga, sin temporizadores en cada repetición.
  const block=Math.max(1,Math.round(buffer.sampleRate*.025));
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  let end=buffer.length;
  while(end>block){
    let energy=0;
    for(const channel of channels)for(let i=end-block;i<end;i++)energy+=channel[i]*channel[i];
    if(Math.sqrt(energy/(block*channels.length))>.006)break;
    end-=block;
  }
  const blend=Math.min(Math.round(buffer.sampleRate*.45),Math.floor(end/4));
  if(blend<2)return buffer;
  const result=ctx.createBuffer(buffer.numberOfChannels,end-blend,buffer.sampleRate);
  for(let c=0;c<channels.length;c++){
    const source=channels[c],out=result.getChannelData(c);
    out.set(source.subarray(blend,end));
    for(let i=0;i<blend;i++){
      const t=i/(blend-1),index=out.length-blend+i;
      out[index]=out[index]*Math.cos(t*Math.PI/2)+source[i]*Math.sin(t*Math.PI/2);
    }
  }
  return result;
}
export function setMusicVolume(value){
  musicVolume=Math.max(0,Math.min(1,Number(value)||0));
  if(musicGain)musicGain.gain.value=MUSIC_LEVEL*musicVolume;
}
async function loadRoundMusic(file){
  if(buffers.has(file))return buffers.get(file);
  if(musicLoads.has(file))return musicLoads.get(file);
  const task=(async()=>{
    const response=await fetch(file);
    if(!response.ok)throw new Error('HTTP '+response.status);
    audio ||= new (window.AudioContext||window.webkitAudioContext)();
    const buffer=seamlessMusicLoop(audio,await audio.decodeAudioData(await response.arrayBuffer()));
    buffers.set(file,buffer);return buffer;
  })().finally(()=>musicLoads.delete(file));
  musicLoads.set(file,task);return task;
}
export async function startMusic(wave=1){
  const round=Math.max(1,Math.floor(wave));
  if(round===1&&!musicSource){
    musicOffset=lastOpening<0?musicOffset:(lastOpening+1+Math.floor(Math.random()*(ROUND_MUSIC.length-1)))%ROUND_MUSIC.length;
    lastOpening=musicOffset;
  }
  const file=ROUND_MUSIC[(musicOffset+round-1)%ROUND_MUSIC.length];
  if(musicSource&&musicFile===file)return;
  const request=++musicRequest;
  let buffer;
  try{buffer=await loadRoundMusic(file)}catch(error){console.warn('Música de ronda:',error);return}
  if(request!==musicRequest||!buffer)return;
  const ctx=getAudio();
  const previousSource=musicSource,previousGain=musicGain,now=ctx.currentTime;
  musicSource=ctx.createBufferSource();musicGain=ctx.createGain();
  musicSource.buffer=buffer;musicSource.loop=true;
  musicFile=file;
  musicGain.gain.setValueAtTime(previousSource?0:MUSIC_LEVEL*musicVolume,now);
  musicGain.gain.linearRampToValueAtTime(MUSIC_LEVEL*musicVolume,now+.25);
  musicSource.connect(musicGain).connect(ctx.destination);
  musicSource.start();
  if(previousSource){
    previousGain.gain.cancelScheduledValues(now);
    previousGain.gain.setValueAtTime(previousGain.gain.value,now);
    previousGain.gain.linearRampToValueAtTime(0,now+.25);
    previousSource.onended=()=>{previousSource.disconnect();previousGain.disconnect()};
    previousSource.stop(now+.25);
  }
  for(const track of ROUND_MUSIC)if(track!==file)buffers.delete(track);
}
export function stopMusic(){
  musicRequest++;musicFile='';
  if(!musicSource)return;
  musicSource.stop();musicSource.disconnect();musicGain.disconnect();
  musicSource=musicGain=null;
}
export function setSoundVolume(value){
  soundVolume=Math.max(0,Math.min(1,Number(value)||0));
  if(masterGain)masterGain.gain.value=soundVolume;
  for(const session of activeSamples.values())if(session.sound)session.sound.volume=Math.max(0,Math.min(1,session.baseVolume*soundVolume));
}
function masterOutput(ctx){
  if(!masterGain){masterGain=ctx.createGain();masterGain.gain.value=soundVolume;masterGain.connect(ctx.destination)}
  return masterGain;
}

// Precarga los archivos durante la preparación de la partida.
export async function preloadSounds(){
  const files=[...new Set([...Object.values(SOUNDS).map(config=>config.file),ROUND_MUSIC[0],...THUNDER_SAMPLES,...DOG_SAMPLES,BOMB_FALL_SAMPLE,EXPLOSION_SAMPLE].filter(Boolean))];
  await Promise.all(files.map(async file=>{
    if(buffers.has(file))return;
    try{
      const response=await fetch(file);
      if(!response.ok)throw new Error('HTTP '+response.status);
      audio ||= new (window.AudioContext||window.webkitAudioContext)();
      const buffer=await audio.decodeAudioData(await response.arrayBuffer());
      buffers.set(file,ROUND_MUSIC.includes(file)?seamlessMusicLoop(audio,buffer):buffer);
      failedSamples.delete(file);
    }catch(error){
      failedSamples.add(file);
      console.warn('No se pudo precargar '+file,error);
    }
  }));
}

// Termina cualquier desvanecimiento anterior antes de empezar otra ráfaga.
// El eco ambiental sí puede seguir decayendo, sin duplicar el disparo.
function finishShotRelease(){
  if(!releasingShot)return;
  const session=releasingShot;
  releasingShot=null;
  clearInterval(session.fadeTimer);
  if(session.source){try{session.source.stop()}catch{}}
  else{session.sound.pause();session.sound.currentTime=0}
}

// Detiene el sonido anterior del canal antes de reproducir otro.
function stopSample(channel,fadeMs=0){
  const session=activeSamples.get(channel);
  if(!session)return;
  activeSamples.delete(channel);
  clearTimeout(session.timer);
  if(fadeMs>0&&channel==='shot'){
    finishShotRelease();
    releasingShot=session;
    if(session.source){
      const now=audio.currentTime;
      session.gain.gain.cancelScheduledValues(now);
      session.gain.gain.setValueAtTime(session.gain.gain.value,now);
      session.gain.gain.linearRampToValueAtTime(0,now+fadeMs/1000);
      session.source.stop(now+fadeMs/1000);
    }else{
      const start=performance.now(),volume=session.sound.volume;
      session.fadeTimer=setInterval(()=>{
        const progress=Math.min(1,(performance.now()-start)/fadeMs);
        session.sound.volume=volume*(1-progress);
        if(progress>=1)finishShotRelease();
      },10);
    }
    return;
  }
  if(session.source){
    try{session.source.stop()}catch{}
  }else{
    session.sound.pause();
    session.sound.currentTime=0;
  }
}

// Al soltar el disparo, la ráfaga se desvanece antes de dejar su eco.
export function stopAutomaticFireSound(){
  clearTimeout(automaticSoundTimeout);automaticSoundTimeout=0;
  if(activeSamples.get('shot')?.loop)stopSample('shot',SHOT_MIX.releaseMs);
}

// Cada canal tiene una reproducción activa. Los demás efectos (por
// ejemplo, confirmación de impacto) conservan su propio canal.
function playSample(name){
  const config=SOUNDS[name];
  if(!config?.file||typeof Audio==='undefined'||failedSamples.has(config.file))return false;
  const channel=config.channel||name;
  if(config.loop&&activeSamples.get(channel)?.loop)return true;
  if(channel==='shot')finishShotRelease();
  stopSample(channel);
  const buffer=buffers.get(config.file);
  if(buffer){
    const ctx=getAudio(),source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;
    source.loop=!!config.loop;
    gain.gain.value=Math.max(0,Math.min(1,config.volume));
    source.connect(gain).connect(channel==='shot'?shotOutput(ctx,name):masterOutput(ctx));
    const session={source,gain,loop:!!config.loop};
    activeSamples.set(channel,session);
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(activeSamples.get(channel)===session)activeSamples.delete(channel);
      if(releasingShot===session)releasingShot=null;
    };
    source.start();
    if(config.maxMs&&!config.loop)source.stop(ctx.currentTime+config.maxMs/1000);
    return true;
  }
  const sound=sampleBases[name]||=new Audio(config.file);
  sound.preload='auto';
  sound.loop=!!config.loop;
  sound.volume=Math.max(0,Math.min(1,config.volume*soundVolume));
  sound.currentTime=0;
  const session={sound,baseVolume:config.volume,loop:!!config.loop};
  activeSamples.set(channel,session);
  sound.onended=()=>{if(activeSamples.get(channel)===session)activeSamples.delete(channel)};
  sound.play().catch(error=>{
    if(activeSamples.get(channel)!==session)return;
    activeSamples.delete(channel);
    if(error.name!=='AbortError')console.warn('No se pudo reproducir '+config.file,error);
  });
  if(config.maxMs&&!config.loop)session.timer=setTimeout(()=>{
    if(activeSamples.get(channel)===session)stopSample(channel);
  },config.maxMs);
  return true;
}

// ================================================================
// 2. VOLUMEN GENERAL Y GENERADOR DE SONIDOS (Web Audio)
// ================================================================
// El navegador necesita una interacción para permitir el audio.
function getAudio(){
  audio ||= new (window.AudioContext||window.webkitAudioContext)();
  if(audio.state==='suspended')audio.resume();
  return audio;
}

// Canal compartido de disparos: señal directa + eco con agudos atenuados.
// El compresor limita los picos antes de la amplificación.
function shotOutput(ctx,name){
  const key=name==='smg'?'smg':'other';
  if(shotBuses.has(key))return shotBuses.get(key);
  const mix=key==='smg'?{...SHOT_MIX,...SMG_ECHO}:SHOT_MIX;
  const input=ctx.createGain(),delay=ctx.createDelay(.5);
  const damp=ctx.createBiquadFilter(),feedback=ctx.createGain(),wet=ctx.createGain();
  if(!shotCompressor){
    shotCompressor=ctx.createDynamicsCompressor();
    const master=ctx.createGain();
    shotCompressor.threshold.value=-8;shotCompressor.knee.value=5;
    shotCompressor.ratio.value=6;shotCompressor.attack.value=.003;shotCompressor.release.value=.14;
    master.gain.value=SHOT_MIX.boost;
    shotCompressor.connect(master).connect(masterOutput(ctx));
  }
  delay.delayTime.value=mix.echoDelay;
  damp.type='lowpass';damp.frequency.value=mix.echoLowpass;
  feedback.gain.value=mix.feedback;wet.gain.value=mix.echoVolume;
  const compressor=shotCompressor;
  input.connect(compressor);
  input.connect(delay).connect(damp);
  damp.connect(feedback).connect(delay);
  damp.connect(wet).connect(compressor);
  shotBuses.set(key,input);
  return input;
}

// El compresor limita los picos. gain.gain.value ajusta el volumen de
// todos los efectos generados: 1 = original, .5 = mitad de amplitud.
// Los archivos MP3 de SOUNDS tienen su propio volumen independiente.
function audioOutput(ctx){
  if(output)return output;
  const compressor=ctx.createDynamicsCompressor(),gain=ctx.createGain();
  compressor.threshold.value=-14;
  compressor.knee.value=8;
  compressor.ratio.value=10;
  compressor.attack.value=.001;
  compressor.release.value=.16;
  gain.gain.value=1.45;
  compressor.connect(gain).connect(masterOutput(ctx));
  output=compressor;
  return output;
}
// Ruido de explosión: duration = segundos, frequency = Hz (más alto
// significa más agudo) y volume = intensidad de esta capa de sonido.
function noiseBurst(ctx,now,duration,frequency,volume,destination=audioOutput(ctx)){
  const length=Math.ceil(ctx.sampleRate*duration);
  const buffer=ctx.createBuffer(1,length,ctx.sampleRate),data=buffer.getChannelData(0);
  for(let i=0;i<length;i++)data[i]=(Math.random()*2-1)*(1-i/length);
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  source.buffer=buffer;
  filter.type='bandpass';
  filter.frequency.value=frequency;
  filter.Q.value=.65; // Anchura del filtro: valores altos estrechan el ruido.
  gain.gain.setValueAtTime(volume,now);
  gain.gain.exponentialRampToValueAtTime(.001,now+duration);
  source.connect(filter).connect(gain).connect(destination);
  source.start(now);
  source.stop(now+duration);
}

// Golpe grave. frequency controla el tono, duration la duración en
// segundos y volume la intensidad. Frecuencias bajas suenan más graves.
function thump(ctx,now,frequency,duration,volume,destination=audioOutput(ctx)){
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type='sine';
  osc.frequency.setValueAtTime(frequency,now);
  osc.frequency.exponentialRampToValueAtTime(35,now+duration);
  gain.gain.setValueAtTime(volume,now);
  gain.gain.exponentialRampToValueAtTime(.001,now+duration);
  osc.connect(gain).connect(destination);
  osc.start(now);
  osc.stop(now+duration);
}

// Chasquido corto al disparar o recargar. frequency = tono en Hz;
// volume = intensidad; la duración de este efecto es de 45 milisegundos.
function crack(ctx,now,frequency,volume,destination=audioOutput(ctx)){
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type='square';
  osc.frequency.setValueAtTime(frequency,now);
  osc.frequency.exponentialRampToValueAtTime(frequency*.3,now+.035);
  gain.gain.setValueAtTime(volume,now);
  gain.gain.exponentialRampToValueAtTime(.001,now+.04);
  osc.connect(gain).connect(destination);
  osc.start(now);
  osc.stop(now+.045);
}

// ================================================================
// 3. SONIDOS DE DISPARO — ajusta las capas de cada arma aquí
// ================================================================
export function shotFeedback(weapon){
  // Vibración en milisegundos. Un array alterna vibración, pausa y vibración.
  navigator.vibrate?.(weapon.sound==='shotgun'?[45,18,28]:weapon.sound==='revolver'?32:12);
  if(weapon.sound==='smg'){
    // Cada disparo real renueva el sonido; un disparo aislado nunca deja el bucle activo.
    clearTimeout(automaticSoundTimeout);
    automaticSoundTimeout=setTimeout(stopAutomaticFireSound,weapon.rate+65);
  }
  if(playSample(weapon.sound))return;
  const ctx=getAudio(),now=ctx.currentTime;
  const destination=shotOutput(ctx,weapon.sound);
  if(weapon.sound==='revolver'){
    // Revólver: sonido seco, corto y con un golpe grave.
    crack(ctx,now,2100,.28,destination);
    noiseBurst(ctx,now,.18,1550,.45,destination);
    noiseBurst(ctx,now,.065,5800,.29,destination);
    thump(ctx,now,145,.25,.55,destination);
    thump(ctx,now+.025,72,.3,.25,destination);
  }else if(weapon.sound==='shotgun'){
    // Escopeta: explosión más grave y prolongada.
    crack(ctx,now,1150,.27,destination);
    noiseBurst(ctx,now,.38,680,.58,destination);
    noiseBurst(ctx,now,.15,3200,.38,destination);
    thump(ctx,now,96,.42,.68,destination);
    thump(ctx,now+.035,52,.46,.34,destination);
  }else{
    // Metralleta: efecto breve y agudo para disparos consecutivos.
    crack(ctx,now,2600,.17,destination);
    noiseBurst(ctx,now,.085,2200,.29,destination);
    noiseBurst(ctx,now,.045,6500,.2,destination);
    thump(ctx,now,175,.11,.32,destination);
    thump(ctx,now+.018,75,.13,.14,destination);
  }
}
// Disparos independientes: pueden sonar varios soldados a la vez.
export function distantShotFeedback(weaponId,distance,pan=0){
  const weapon=WEAPONS[weaponId];
  if(!weapon||!Number.isFinite(distance)||distance>=85||soundVolume===0)return;
  const volume=.78/(1+(distance/30)**2)*Math.max(0,1-distance/100);
  const ctx=getAudio(),now=ctx.currentTime;
  const gain=ctx.createGain(),filter=ctx.createBiquadFilter();
  gain.gain.value=volume;
  filter.type='lowpass';filter.frequency.value=1600+10500/(1+distance/30);
  filter.connect(gain);
  const stereo=ctx.createStereoPanner?.();
  if(stereo){stereo.pan.value=Math.max(-1,Math.min(1,pan));gain.connect(stereo).connect(shotOutput(ctx,weapon.sound))}
  else gain.connect(shotOutput(ctx,weapon.sound));
  const buffer=buffers.get(SOUNDS[weapon.sound].file);
  if(buffer){
    const source=ctx.createBufferSource();source.buffer=buffer;source.connect(filter);
    const duration=weaponId==='smg'?Math.min(.23,buffer.duration):buffer.duration;
    source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();stereo?.disconnect()};
    source.start(now,0,duration);
  }else{
    noiseBurst(ctx,now,weaponId==='shotgun'?.3:.12,weaponId==='shotgun'?850:2200,.7,filter);
    thump(ctx,now,weaponId==='shotgun'?95:150,.18,.6,filter);
    setTimeout(()=>{filter.disconnect();gain.disconnect();stereo?.disconnect()},400);
  }
}
export function bulletFlybyFeedback(distance,pan=0){
  if(soundVolume===0||distance>=2.5)return;
  const ctx=getAudio(),now=ctx.currentTime,duration=.13+distance*.025;
  const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate);
  const data=buffer.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  source.buffer=buffer;filter.type='bandpass';filter.Q.value=3;
  filter.frequency.setValueAtTime(5400,now);
  filter.frequency.exponentialRampToValueAtTime(1200,now+duration);
  gain.gain.setValueAtTime(.001,now);
  gain.gain.exponentialRampToValueAtTime(.75*Math.max(.15,1-distance/3.5),now+.025);
  gain.gain.exponentialRampToValueAtTime(.001,now+duration);
  source.connect(filter).connect(gain);
  const stereo=ctx.createStereoPanner?.();
  if(stereo){stereo.pan.value=Math.max(-1,Math.min(1,pan));gain.connect(stereo).connect(masterOutput(ctx))}
  else gain.connect(masterOutput(ctx));
  source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();stereo?.disconnect()};
  source.start(now);
}
export function droneWarningFeedback(){
  if(soundVolume===0)return;
  const ctx=getAudio(),now=ctx.currentTime;
  tone(ctx,masterOutput(ctx),now,940,.17,.24,'triangle');
  if(typeof speechSynthesis!=='undefined'&&typeof SpeechSynthesisUtterance!=='undefined'){
    const warning=new SpeechSynthesisUtterance('¡Alerta de dron!');
    warning.lang='es-CO';warning.rate=1.05;warning.volume=soundVolume*.9;
    speechSynthesis.speak(warning);
  }
}
export function meleeFeedback(hit,phase='impact'){
  if(soundVolume===0)return;
  const ctx=getAudio(),now=ctx.currentTime;
  if(phase==='swing'){noiseBurst(ctx,now+.08,.18,1250,.30,masterOutput(ctx));return}
  if(hit){thump(ctx,now,105,.21,.65,masterOutput(ctx));noiseBurst(ctx,now,.10,540,.42,masterOutput(ctx))}
}
export function dogFeedback(distance,pan=0,attack=false){
  if(soundVolume===0||distance>35)return;
  const ctx=getAudio(),now=ctx.currentTime,available=DOG_SAMPLES.filter(file=>buffers.has(file));
  if(!available.length)return;
  const first=Math.floor(Math.random()*available.length),layers=attack?3:2;
  const mix=ctx.createGain(),compressor=ctx.createDynamicsCompressor();compressor.threshold.value=-14;compressor.ratio.value=5;
  mix.gain.value=(attack?.88:.42)/(1+(distance/13)**2);
  const stereo=ctx.createStereoPanner?.();mix.connect(compressor);
  if(stereo){stereo.pan.value=Math.max(-1,Math.min(1,pan));compressor.connect(stereo).connect(masterOutput(ctx))}else compressor.connect(masterOutput(ctx));
  const sources=[];
  for(let i=0;i<Math.min(layers,available.length);i++){
    const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffers.get(available[(first+i)%available.length]);
    source.playbackRate.value=.88+Math.random()*.18;gain.gain.value=i===0?.85:.48;
    source.connect(gain).connect(mix);sources.push(source);
    const start=now+i*.13,offset=Math.random()*Math.min(.6,source.buffer.duration*.15),duration=Math.min(source.buffer.duration-offset,attack?1.8:2.5);
    source.onended=()=>{source.finished=true;source.disconnect();gain.disconnect();if(sources.every(s=>s.finished)){mix.disconnect();compressor.disconnect();stereo?.disconnect();dogSounds.delete(session)}};
    source.start(start,offset,duration);
  }
  const session={sources,mix,compressor,stereo};dogSounds.add(session);
}
export function stopDogSounds(){
  for(const session of dogSounds){for(const source of session.sources)try{source.stop()}catch{}session.mix.disconnect();session.compressor.disconnect();session.stereo?.disconnect()}
  dogSounds.clear();
}
export function explosionFeedback(strength=1,distance=0){
  if(soundVolume===0)return;
  const ctx=getAudio(),now=ctx.currentTime,out=audioOutput(ctx);
  const power=Math.min(1.8,strength)*Math.max(.32,1/(1+(distance/48)**2));
  const buffer=buffers.get(EXPLOSION_SAMPLE);
  if(buffer){
    const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffer;
    source.playbackRate.value=Math.max(.82,1.06-strength*.10);gain.gain.value=Math.min(1.65,power*1.1);
    source.connect(gain).connect(out);source.onended=()=>{source.disconnect();gain.disconnect()};source.start();return;
  }
  noiseBurst(ctx,now,.19,2600,.95*power,out);
  noiseBurst(ctx,now,.65,780,1.15*power,out);
  noiseBurst(ctx,now+.08,1.15,260,.95*power,out);
  thump(ctx,now,105,1.05,1.1*power,out);
  thump(ctx,now+.12,55,1.3,.75*power,out);
}
export function startBombFallSound(){
  const buffer=buffers.get(BOMB_FALL_SAMPLE);
  if(!buffer)return null;
  const ctx=getAudio(),source=ctx.createBufferSource(),gain=ctx.createGain();
  source.buffer=buffer;gain.gain.value=.8;source.connect(gain).connect(masterOutput(ctx));
  source.loop=true;source.start();
  let stopped=false;
  source.onended=()=>{source.disconnect();gain.disconnect()};
  return {
    update(distance){if(!stopped)gain.gain.setTargetAtTime(.95/(1+(distance/28)**2),ctx.currentTime,.08)},
    stop(){if(!stopped){stopped=true;source.stop()}}
  };
}
export function thunderFeedback(){
  if(soundVolume===0)return;
  const ctx=getAudio(),now=ctx.currentTime;
  const out=masterOutput(ctx);
  const available=THUNDER_SAMPLES.filter(file=>buffers.has(file));
  if(available.length){
    const choices=available.filter(file=>file!==THUNDER_SAMPLES[lastThunder]);
    const pool=choices.length?choices:available;
    const file=pool[Math.floor(Math.random()*pool.length)];lastThunder=THUNDER_SAMPLES.indexOf(file);
    if(thunderSource){
      const previous=thunderSource,gain=thunderGain;
      gain.gain.cancelScheduledValues(now);gain.gain.setValueAtTime(gain.gain.value,now);gain.gain.linearRampToValueAtTime(0,now+.65);previous.stop(now+.65);
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffers.get(file);source.playbackRate.value=.96+Math.random()*.08;gain.gain.value=.87;
    source.connect(gain).connect(out);thunderSource=source;thunderGain=gain;
    source.onended=()=>{source.disconnect();gain.disconnect();if(thunderSource===source){thunderSource=null;thunderGain=null}};
    source.start();return;
  }
  noiseBurst(ctx,now,.24,1100,.58,out);
  noiseBurst(ctx,now,2.8,290,.7,out);
  noiseBurst(ctx,now+.35,2.4,120,.48,out);
  thump(ctx,now,85,2.1,.65,out);
  thump(ctx,now+.5,52,2.4,.42,out);
}
export function stopThunder(){
  if(!thunderSource)return;
  try{thunderSource.stop()}catch{}
  thunderSource=null;thunderGain=null;
}

// ================================================================
// 4. RECARGA, IMPACTO Y VICTORIA
// ================================================================
// Inicio de la recarga. Si SOUNDS.reload.file está vacío, se usa
// esta alternativa sintetizada en lugar de audio/recargar-clean.wav.
export function reloadStartFeedback(){
  stopSample('shot');
  if(playSample('reload'))return;
  const ctx=getAudio(),now=ctx.currentTime;
  crack(ctx,now,540,.12);
  noiseBurst(ctx,now+.04,.11,1250,.14);
  crack(ctx,now+.17,720,.09);
}

// Efecto al terminar la recarga, cuando el cargador recibe munición.
export function reloadFeedback(){
  navigator.vibrate?.([15,90,15]);
  if(playSample('reloadEnd'))return;
  const ctx=getAudio(),now=ctx.currentTime;
  crack(ctx,now,980,.14);
  noiseBurst(ctx,now,.07,2400,.12);
  crack(ctx,now+.1,1320,.17);
  thump(ctx,now+.1,105,.12,.16);
}

// Confirmación de un impacto sobre el rival.
// Cada grupo contiene [frecuencia en Hz, retraso en segundos, volumen].
export function hitConfirmFeedback(){
  if(playSample('hit'))return;
  const ctx=getAudio(),now=ctx.currentTime;
  for(const [f,t,v] of [[1180,0,.038],[1760,.055,.028]]){
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.type='sine';
    o.frequency.value=f;
    g.gain.setValueAtTime(v,now+t);
    g.gain.exponentialRampToValueAtTime(.001,now+t+.14);
    o.connect(g).connect(audioOutput(ctx));
    o.start(now+t);
    o.stop(now+t+.15);
  }
}

// Efecto de victoria. Las frecuencias, la duración y los retrasos
// determinan el tono y la separación entre los sonidos.
export function victoryFeedback(){
  if(playSample('victory'))return;
  const ctx=getAudio(),now=ctx.currentTime;
  [523,659,784,1047].forEach((f,i)=>{
    const o=ctx.createOscillator(),g=ctx.createGain(),t=now+i*.11;
    o.type=i===3?'triangle':'sine';
    o.frequency.value=f;
    g.gain.setValueAtTime(.18,t);
    g.gain.exponentialRampToValueAtTime(.001,t+.65);
    o.connect(g).connect(audioOutput(ctx));
    o.start(t);
    o.stop(t+.67);
  });
  thump(ctx,now+.34,82,.42,.24);
}
