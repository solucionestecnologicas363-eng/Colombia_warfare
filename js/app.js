import {characters,character} from './duel-characters.js';
import {setGraphicsLevel} from './performance.js';
import {PeerNetwork} from './network.js';
import {Camera} from './camera.js';
import {loadVision,visionReady,shotReady,findTarget,inspectTargets,resetVision,updateVision} from './vision.js';
import {WEAPONS,shotDamage,shotFeedback,stopAutomaticFireSound,preloadSounds,reloadFeedback,reloadStartFeedback,hitConfirmFeedback,victoryFeedback,setSoundVolume,setMusicVolume,headshotFeedback,startMusic,stopMusic,meleeFeedback} from './weapons.js';
import {UI} from './ui.js';
import {shotgunZone,shotgunReticleRadius} from './shot-zone.js';
import {stickVector} from './controls.js';
import {HudEditor,restoreSettings,saveSettings} from './hud-editor.js';
import qrcode from '../vendor/qrcode.mjs';

const mobileDisplay=matchMedia('(pointer: coarse), (display-mode: standalone), (display-mode: fullscreen)').matches||!!window.ReactNativeWebView;
if(mobileDisplay){
  let frame,lastWidth=0,lastHeight=0;
  function refreshDisplay(){
    if(document.hidden)return;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(!document.hidden&&innerWidth&&innerHeight&&(innerWidth!==lastWidth||innerHeight!==lastHeight)){
        lastWidth=innerWidth;
        lastHeight=innerHeight;
        window.dispatchEvent(new Event('resize'));
      }
    });
  }
  let wakeLock=null,requestingLock=false;
  async function keepScreenAwake(){
    if(!navigator.wakeLock||wakeLock||requestingLock||document.hidden)return;
    requestingLock=true;
    try{
      wakeLock=await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release',()=>{wakeLock=null},{once:true});
    }catch{} // El ahorro de batería puede impedir mantener la pantalla encendida.
    finally{requestingLock=false}
  }
  function resumeDisplay(){
    if(document.hidden)return;
    keepScreenAwake();
    refreshDisplay();
  }
  document.addEventListener('visibilitychange',resumeDisplay);
  for(const type of ['focus','pageshow','orientationchange'])window.addEventListener(type,resumeDisplay);
  window.visualViewport?.addEventListener('resize',refreshDisplay);
  resumeDisplay();
}

const $=s=>document.querySelector(s),ui=new UI(),camera=new Camera($('#camera'));
let net=null,role='',signalStep='',signalCode='',started=false,matchOver=false,lastShot=0,reloading=false,reloadToken=0;
let reloadTimer=0,reloadDeadline=0,reloadRemaining=0,reloadCompletion=null;
let gameMode='ar',duelToken='',duelPoseSent=0,duelPoseReceived=-1;
const isDuel=()=>gameMode==='virtual'&&(role==='host'||role==='guest');
const isCoop=()=>(gameMode==='coop'||gameMode==='zombies')&&(role==='host'||role==='guest');
const isNetworkedVirtual=()=>isDuel()||isCoop();
const isVirtual=()=>role==='solo'||isNetworkedVirtual();
const newMapSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const VIRTUAL_HEALTH=200;
const roomHealth={ar:100,virtual:VIRTUAL_HEALTH,coop:VIRTUAL_HEALTH,zombies:VIRTUAL_HEALTH};
const validHealth=value=>Number.isInteger(value)&&value>=20&&value<=500;
let paused=false,coopSnapshotSent=0,coopSnapshotReceived=-1;
const pendingSupplies=new Map();
let preparation=null,prepareTimer=0;
let roundGeneration=0;
let aiming=false;
let SoloWorld=null,soloWorld=null,soloKills=0,soloSector=1,soloWave=1,soloWaveKills=0,soloWaveSize=4,soloWaveSpawned=0,soloNearest='';
const zoomLevels=[1.5,2.5,3.5,4,6];
const soloZoomLevels=[1.5,2.5,3.5,4,6,8];
let zoomIndex=1;
const connections=[],remotes=new Map();
await restoreSettings();
let prefs={};
try{prefs=JSON.parse(localStorage.getItem('ghostline:prefs')||'{}')||{}}catch{}
let volumeSetting=Number.isFinite(prefs.volume)?Math.max(0,Math.min(100,prefs.volume)):100;
let sensitivitySetting=Number.isFinite(prefs.sensitivity)?Math.max(25,Math.min(200,prefs.sensitivity)):100;
let scopeSensitivitySetting=Number.isFinite(prefs.scopeSensitivity)?Math.max(10,Math.min(150,prefs.scopeSensitivity)):45;
let fireLookMode=prefs.fireLookMode==='stick'?'stick':'drag';
let fireSensitivitySetting=Number.isFinite(prefs.fireSensitivity)?Math.max(20,Math.min(200,prefs.fireSensitivity)):75;
let moveSensitivitySetting=Number.isFinite(prefs.moveSensitivity)?Math.max(40,Math.min(160,prefs.moveSensitivity)):100;
let fireDeadzoneSetting=Number.isFinite(prefs.fireDeadzone)?Math.max(10,Math.min(50,prefs.fireDeadzone)):28;
let musicSetting=Number.isFinite(prefs.music)?Math.max(0,Math.min(100,prefs.music)):100;
let fighter=character(prefs.duelSkin);
const picker=$('#duel-characters');
for(const option of characters){
  const button=document.createElement('button');
  button.type='button';
  button.dataset.fighter=option.id;
  const badge=option.badge(),label=document.createElement('span');
  badge.setAttribute('aria-hidden','true');
  label.textContent=option.name;
  button.append(badge,label);
  button.setAttribute('aria-pressed',String(option===fighter));
  button.onclick=()=>{
    fighter=option;
    for(const item of picker.children)item.setAttribute('aria-pressed',String(item===button));
    displayChoices();
  };
  picker.append(button);
}
let quality=setGraphicsLevel(prefs.quality);
const qualityButtons=document.querySelectorAll('[data-quality]');
function showQuality(){
  const descriptions={
    low:'Máximo ahorro. Menor resolución, modelos simples y menos partículas.',
    medium:'Más nitidez que en Bajo, con iluminación y efectos reducidos.',
    high:'Máximo detalle, más partículas y luces de explosión para equipos potentes.'
  };
  for(const button of qualityButtons)button.setAttribute('aria-pressed',String(button.dataset.quality===quality));
  $('#quality-description').textContent=descriptions[quality]+' Los FPS son un límite. El detalle de los modelos cambia en la próxima partida.';
}
showQuality();
for(const button of qualityButtons)button.onclick=()=>{
  if(quality===button.dataset.quality)return;
  quality=setGraphicsLevel(button.dataset.quality);
  showQuality();savePrefs();
  soloWorld?.applyGraphics();
  ui.model?.applyGraphics();
  updateFpsToggle();
};
let fpsEnabled=prefs.fps===true;
const fpsMeter=$('#fps-meter'),fpsToggle=$('#fps-toggle');
let fpsFrames=0,fpsStarted=0;
function updateFpsToggle(){
  fpsToggle.setAttribute('aria-pressed',String(fpsEnabled));
  fpsToggle.textContent=fpsEnabled?'Ocultar FPS':'Mostrar FPS';
  fpsMeter.classList.toggle('hidden',!fpsEnabled);
  fpsMeter.textContent='-- FPS';fpsFrames=0;fpsStarted=0;
}
updateFpsToggle();
fpsToggle.onclick=()=>{fpsEnabled=!fpsEnabled;updateFpsToggle();savePrefs()};
const menuMusic=new Audio('audio/fondo-menu.mp3');
menuMusic.loop=true;
function applyMusicVolume(){
  setMusicVolume(musicSetting/100);
  menuMusic.volume=.25*musicSetting/100;
}
function syncMenuMusic(){
  if(document.hidden||!['lobby','connect','duel-picker'].includes(ui.currentScreen)){
    menuMusic.pause();
  }else if(menuMusic.paused){
    menuMusic.play().catch(error=>{
      if(!['NotAllowedError','AbortError'].includes(error.name))console.warn('Audio del menú',error);
    });
  }
}
setSoundVolume(volumeSetting/100);applyMusicVolume();
ui.onScreenChange=syncMenuMusic;
document.addEventListener('visibilitychange',syncMenuMusic);
for(const event of ['pointerdown','click','keydown'])addEventListener(event,()=>{
  if(menuMusic.paused&&ui.currentScreen!=='game')syncMenuMusic();
},true);
syncMenuMusic();
$('#music-setting').value=musicSetting;$('#music-value').textContent=musicSetting+'%';
$('#volume-setting').value=volumeSetting;$('#volume-value').textContent=volumeSetting+'%';
$('#sensitivity-setting').value=sensitivitySetting;$('#sensitivity-value').textContent=sensitivitySetting+'%';
$('#scope-sensitivity-setting').value=scopeSensitivitySetting;$('#scope-sensitivity-value').textContent=scopeSensitivitySetting+'%';
const hudEditor=new HudEditor($('#game'));
let menuControlsPreview=false;
for(const [id,value] of [['fire-sensitivity',fireSensitivitySetting],['move-sensitivity',moveSensitivitySetting],['fire-deadzone',fireDeadzoneSetting]]){
  $('#'+id+'-setting').value=value;$('#'+id+'-value').textContent=value+'%';
}
const makeCallsign=()=>`${['Jaguar','Cobra','Halcón','Lince','Fénix','Titán'][crypto.getRandomValues(new Uint8Array(1))[0]%6]}-${String(crypto.getRandomValues(new Uint16Array(1))[0]%1000).padStart(3,'0')}`;
const savedName=prefs.name&&prefs.name!=='Operador'?prefs.name:makeCallsign();
const makeId=()=>crypto.randomUUID?.()||`${Date.now().toString(36)}-${[...crypto.getRandomValues(new Uint32Array(4))].map(n=>n.toString(36)).join('-')}`;
const state={id:makeId(),name:savedName,weapon:WEAPONS[prefs.weapon]?prefs.weapon:'revolver',health:100,maxHealth:100,score:0,ammo:0,reserve:0,grenades:0};
const arsenal={};
function fillArsenal(){for(const [id,w] of Object.entries(WEAPONS))arsenal[id]={ammo:w.mag,reserve:w.reserve}}
fillArsenal();
$('#player-name').value=state.name;selectWeapon(state.weapon,true);
if(!isSecureContext)$('#secure-warning').classList.remove('hidden');

function savePrefs(){saveSettings('ghostline:prefs',{name:state.name,weapon:state.weapon,volume:volumeSetting,music:musicSetting,sensitivity:sensitivitySetting,scopeSensitivity:scopeSensitivitySetting,fireLookMode,fireSensitivity:fireSensitivitySetting,moveSensitivity:moveSensitivitySetting,fireDeadzone:fireDeadzoneSetting,duelSkin:fighter.id,quality,fps:fpsEnabled})}

function setP2P(text){$('#p2p-status').textContent=text}
function wireNetwork(n){
  n.addEventListener('state',e=>{if(n!==net&&!connections.includes(n))return;const s=e.detail;setP2P(labelState(s));if(s==='connected'){clearTimeout(n.leaveTimer);if(!n.joined){n.joined=true;peerConnected(n)}}else if(s==='disconnected'){clearTimeout(n.leaveTimer);n.leaveTimer=setTimeout(()=>peerLeft(n),4000)}else if(['closed','failed'].includes(s))peerLeft(n)});
  n.addEventListener('message',e=>{if(n!==net&&!connections.includes(n))return;
    const message=e.detail;
    n.lastReceived=performance.now();
    if(message?.type==='bye')return peerLeft(n);
    if(message?.type==='heartbeat')return;
    if(message?.type==='hello'&&message.heartbeat===true&&!n.heartbeatTimer){
      n.heartbeatTimer=setInterval(()=>{
        if(performance.now()-n.lastReceived>12000)return peerLeft(n);
        n.send({type:'heartbeat'},true);
      },2000);
    }
    onMessage(message,n)});
}
function labelState(s){return({new:'Preparando…',connecting:'Conectando directamente…',connected:'Conectado',disconnected:'Par desconectado',failed:'No se pudo conectar'}[s]||s)}
function showQR(code){
  const qr=qrcode(0,'L');qr.addData(code);qr.make();
  $('#qr-box').innerHTML=qr.createSvgTag({cellSize:4,margin:0,scalable:true});
  $('#qr-box').classList.remove('hidden');
  $('#qr-controls').classList.remove('hidden');
}
function setQRExpanded(expanded){
  const dialog=$('#qr-dialog'),controls=$('#qr-controls'),box=$('#qr-box');
  if(expanded===dialog.open||expanded&&controls.classList.contains('hidden'))return;
  if(expanded){
    dialog.append(controls);
    dialog.showModal();
  }else{
    dialog.close();
    $('#connection-options').before(controls);
  }
  $('#qr-enlarge').disabled=expanded;
  $('#qr-reduce').disabled=!expanded;
  box.setAttribute('aria-label',expanded?'Alejar código QR':'Ampliar código QR a pantalla completa');
  box.title=expanded?'Toca para alejar':'Toca para ampliar';
  (expanded?$('#qr-reduce'):$('#qr-enlarge')).focus();
}
function hideQR(){
  setQRExpanded(false);
  $('#qr-controls').classList.add('hidden');
  $('#qr-box').classList.add('hidden');
  $('#qr-box').replaceChildren();
}
function toggleQRFullscreen(){setQRExpanded(!$('#qr-dialog').open)}
$('#qr-enlarge').onclick=()=>setQRExpanded(true);
$('#qr-reduce').onclick=()=>setQRExpanded(false);
$('#qr-box').onclick=toggleQRFullscreen;
$('#qr-box').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleQRFullscreen()}};
$('#qr-dialog').addEventListener('cancel',e=>{e.preventDefault();setQRExpanded(false)});
const duelMessages=new Set(['shot','damage','eliminated','gameover','virtual-pose','virtual-pickup','virtual-weapon','virtual-pause-request','virtual-pause-state','coop-bots','coop-hit','coop-health','coop-bot-shot','coop-pickup-request','coop-pickup-result','coop-revive-hold']);
function send(data,reliable=false,except=null){
  if(isNetworkedVirtual()&&duelMessages.has(data.type))data={...data,duelToken};
  const list=role==='host'?connections:[net];list.filter(n=>n&&n!==except).forEach(n=>n.send(data,reliable))
}
function setGameMode(mode){
  const nextMode=['virtual','coop','zombies'].includes(mode)?mode:'ar';
  if(nextMode!==gameMode){
    roomHealth[gameMode]=Number($('#health-range').value);
    $('#health-range').value=roomHealth[nextMode];
    $('#health-value').textContent=$('#health-range').value;
  }
  gameMode=nextMode;
  setSoundVolume(volumeSetting/100);
  $('#network-mode-label').textContent=gameMode==='zombies'?'Zombis cooperativo · Wi-Fi local':gameMode==='coop'?'Hordas cooperativas · Wi-Fi local':gameMode==='virtual'?'Mapa virtual · Wi-Fi local':'Red Wi-Fi local';
}
function playerHello(){
  return {type:'hello',heartbeat:true,id:state.id,name:state.name,health:state.health};
}
function peerConnected(n){
  if(role==='host'&&!connections.includes(n))connections.push(n);
  $('#retry-network').classList.add('hidden');
  send(playerHello(),true);
  if(role==='host'){showRoom();setP2P('Jugador conectado · puedes iniciar')}
  else {showWaiting();send({type:'request-room'},true)}
}
function peerLeft(n){
  if(n!==net&&!connections.includes(n))return;
  if(net===n)net=null;
  const i=connections.indexOf(n);if(i>=0)connections.splice(i,1);
  clearTimeout(n.leaveTimer);
  n.close();
  if(n.remoteId)remotes.delete(n.remoteId);
  if(started&&gameMode==='ar'){
    leaveRound();
    $('#back-btn').click();
    showMode(null);
    showPlayStatus($('#mode-home .subtitle'),'El rival se desconectó. Partida finalizada.');
    return;
  }
  if(preparation)cancelPreparation('El rival se desconectó');
  if(started&&!matchOver&&isCoop())showGameOver(null);
  else if(started&&!matchOver&&role==='host')checkWinner();
  else if(started&&!matchOver&&isDuel())showGameOver({id:state.id,name:state.name});
  else if(!started){
    if(role==='host')showRoom();
    $('#connect-help').textContent='Comprueba que ambos teléfonos siguen en la misma red Wi-Fi. Si aparece el aviso sin Internet, mantén la conexión y vuelve a intentarlo.';
    $('#retry-network').classList.remove('hidden');
    setP2P('Conexión local interrumpida');
  }
}
function showRoom(){
  if(role!=='host')return;hideQR();$('#scan-btn').classList.add('hidden');$('#waiting-panel').classList.add('hidden');$('#room-panel').classList.remove('hidden');$('#connect-role').textContent='ANFITRIÓN';$('#connect-title').textContent='Sala lista';$('#connect-help').textContent='Configura la vida e inicia la partida cuando tu rival esté preparado.';
  if(isDuel())$('#connect-help').textContent='Al iniciar la partida, cada jugador elegirá su grupo.';
  if(isCoop())$('#connect-help').textContent='Configura la vida y empieza a sobrevivir a las hordas juntos.';
  updateRoomList();
}
function updateRoomList(){
  const users=[{id:state.id,name:state.name,host:role==='host'},...remotes.values()];
  $('#room-count').textContent=users.length+' / 2';$('#room-users').innerHTML=users.map(u=>`<div class="room-user"><span>${ui.escape(u.name)}</span><span>${u.host?'Anfitrión':'Invitado'}</span></div>`).join('');
  $('#start-btn').disabled=remotes.size!==1||connections.length!==1;
  if(role==='host')send({type:'room',users:users.map(u=>({id:u.id,name:u.name,host:u.host}))},true);
}
function showWaiting(){
  $('#waiting-panel p').textContent=isDuel()?
    'Cuando el anfitrión inicie la partida, podrás elegir tu grupo.':
    'Espera a que el anfitrión inicie la partida. Puedes usar cualquier ropa.';
  hideQR();$('#scan-btn').classList.add('hidden');$('#room-panel').classList.add('hidden');$('#waiting-panel').classList.remove('hidden');$('#connect-role').textContent='INVITADO';$('#connect-title').textContent='Esperando al anfitrión';$('#connect-help').textContent='';setP2P('Conectado · partida aún no iniciada')}
async function createInvitation(){net=new PeerNetwork({localOnly:true,mode:gameMode});wireNetwork(net);signalCode=await net.host();signalStep='host-answer';showQR(signalCode);$('#waiting-panel').classList.add('hidden');$('#room-panel').classList.remove('hidden');updateRoomList();$('#scan-btn').classList.remove('hidden');$('#scan-btn').textContent='Escanear respuesta';setP2P('El nuevo jugador debe escanear este QR')}

async function startHosting(mode='ar'){
  role='host';setGameMode(mode);readName();ui.screen('connect');$('#room-panel').classList.add('hidden');$('#waiting-panel').classList.add('hidden');$('#connect-role').textContent='ANFITRIÓN';$('#connect-title').textContent='Muestra tu QR';
  $('#retry-network').classList.add('hidden');
  $('#connect-help').textContent='Pide a tu amigo que pulse Unirse y escanee este QR. Luego pulsa Escanear respuesta y apunta al QR de su teléfono.';setP2P('Creando QR de la sala…');
  try{await createInvitation()}catch(e){fail(e)}
}
function startJoining(mode='ar'){
  role='guest';setGameMode(mode);readName();ui.screen('connect');hideQR();$('#room-panel').classList.add('hidden');$('#waiting-panel').classList.add('hidden');$('#scan-btn').classList.add('hidden');$('#connect-role').textContent='INVITADO';$('#connect-title').textContent='Escanea al anfitrión';
  $('#retry-network').classList.add('hidden');
  $('#connect-help').textContent='Apunta la cámara al QR del teléfono que creó la sala. Después muestra tu QR de respuesta a tu amigo.';signalStep='guest-offer';setP2P('Abriendo cámara…');scanSignal()
}
async function processSignal(code){
  try{
    if(signalStep==='guest-offer'){
      net=new PeerNetwork({localOnly:true});wireNetwork(net);setP2P('Creando respuesta…');signalCode=await net.answer(code);setGameMode(net.mode);signalStep='guest-wait';
      showQR(signalCode);$('#scan-btn').classList.add('hidden');$('#connect-role').textContent='INVITADO';$('#connect-title').textContent='Muestra este QR al anfitrión';$('#connect-help').textContent='Cuando lo escanee quedarás conectado y pasarás a la pantalla de espera.';setP2P('Esperando confirmación');
    }else if(signalStep==='host-answer'){
      await net.accept(code);setP2P('Conectando directamente…');
    }
  }catch(e){fail(e)}
}
$('#back-btn').onclick=()=>{
  stopScanner();hideQR();const old=new Set([net,...connections]);net=null;connections.length=0;remotes.clear();role='';setGameMode('ar');duelToken='';
  old.forEach(n=>{if(n){clearTimeout(n.leaveTimer);n.close()}});
  ui.screen('lobby');
};
$('#retry-network').onclick=()=>$('#back-btn').click();
const modeHome=$('#mode-home'),modeSettings=$('#mode-settings');
let selectedModeButton=null;
const playStatus=document.createElement('p');
playStatus.className='warning';
playStatus.setAttribute('role','status');
function showPlayStatus(button,message){
  button.after(playStatus);
  playStatus.textContent=message;
  playStatus.scrollIntoView({block:'nearest'});
}
function showMode(button){
  playStatus.remove();
  const returning=selectedModeButton;
  selectedModeButton=button;
  if(button&&button.dataset.mode!=='camera'&&!SoloWorld){
    import('./solo-world.js').then(module=>module.warmTextures()).catch(error=>console.warn('Precarga del mapa',error));
    import('./viewmodel.js').catch(error=>console.warn('Precarga del arma',error));
  }
  modeHome.hidden=!!button;
  modeSettings.hidden=!button;
  for(const panel of modeSettings.querySelectorAll('.mode')){
    panel.hidden=!button||panel.id!==button.getAttribute('aria-controls');
  }
  clearMenuFocus();
  const focus=button?modeSettings.querySelector('.mode:not([hidden]) .actions :is(select,input,button):not(:disabled)'):returning;
  focus?.focus({preventScroll:true});
  $('.lobby-card').scrollTop=0;
}
for(const button of modeHome.querySelectorAll('[data-mode]'))button.onclick=()=>showMode(button);
$('#modes-back').onclick=()=>showMode(null);
document.addEventListener('keydown',event=>{
  if(event.code==='Escape'&&!wifiDialog.open&&selectedModeButton&&ui.currentScreen==='lobby'&&!menuControlsPreview)showMode(null);
});
const wifiDialog=$('#wifi-dialog');
$('#wifi-cancel').onclick=()=>wifiDialog.close();
function askForWifi(mode,host){
  $('#wifi-title').textContent=host?'Activa la zona Wi-Fi':'Activa el Wi-Fi';
  $('#wifi-help').textContent=host
    ?'Abre los ajustes rápidos del celular y activa Zona Wi-Fi o Punto de acceso. Comparte el nombre y la contraseña con tu compañero. Cuando se conecte, vuelve para crear el QR.'
    :'Conéctate a la zona Wi-Fi del anfitrión desde los ajustes del celular. Si aparece «Sin Internet», mantén la conexión. Vuelve para escanear el QR.';
  const ready=$('#wifi-ready');
  ready.disabled=false;
  ready.textContent=host?'Crear QR':'Escanear QR';
  ready.onclick=()=>{
    wifiDialog.close();
    if(!$('#activation').hidden)return;
    if(!host)return startJoining(mode);
    startHosting(mode);
    if(mode==='zombies'){
      $('#health-range').value=$('#zombie-health-range').value;
      $('#health-value').textContent=$('#health-range').value;
    }
  };
  wifiDialog.showModal();
}
for(const [prefix,mode] of [['','ar'],['coop-','coop'],['zombie-','zombies']]){
  $('#'+prefix+'host-btn').onclick=()=>askForWifi(mode,true);
  $('#'+prefix+'join-btn').onclick=()=>askForWifi(mode,false);
}
$('#virtual-host-btn').onclick=()=>startHosting('virtual');
$('#virtual-join-btn').onclick=()=>startJoining('virtual');
let soloMap='random',soloMission='random',soloHealth=VIRTUAL_HEALTH,lastSoloMap='',lastSoloSeed=null,soloLives=2,soloInvulnerableUntil=0;
let soloShieldUntil=0;
let soloPowerUntil=0;
let localReviveHeld=false,peerReviveHeld=false,reviveStarted=0,reviveActor='',reviveDisplayStart=0;
function nextSoloMap(selected=soloMap){
  if(selected!=='random')return selected;
  const choices=Array.from($('#solo-map-select').options,option=>option.value).filter(map=>map!=='random'&&map!==lastSoloMap);
  return choices[Math.floor(Math.random()*choices.length)];
}
let infiniteHealth=false,infiniteAmmo=false;
function networkRoundSettings(){
  const settings={mode:gameMode,seed:newMapSeed()};
  if(isCoop()){
    const mode=gameMode==='zombies'?'zombie':'coop';
    settings.infiniteHealth=$('#'+mode+'-infinite').checked;
    settings.infiniteAmmo=$('#'+mode+'-ammo').checked;
  }
  if(gameMode==='zombies'){
    settings.map=nextSoloMap($('#zombie-map-select').value);
    lastSoloMap=settings.map;
  }
  return settings;
}
const zombieButton=$('#zombie-btn');
for(const id of ['solo-map-select','solo-health-range']){
  const label=$('#'+id).closest('label').cloneNode(true);
  label.querySelectorAll('[id]').forEach(el=>el.id=el.id.replace('solo-','zombie-'));
  $('.zombie-mode .round-switches').before(label);
}
for(const mode of ['solo','zombie']){
  const health=$('#'+mode+'-health-range');
  health.oninput=()=>$('#'+mode+'-health-value').textContent=health.value;
  const button=mode==='solo'?$('#town-btn'):zombieButton;
  button.onclick=()=>{
    soloMap=$('#'+mode+'-map-select').value;
    soloMission=mode==='solo'?$('#solo-mission-select').value:'zombies';
    soloHealth=Number(health.value);
    prepareSoloGame(button);
  };
}
$('#scan-btn').onclick=()=>scanSignal();
$('#health-range').oninput=e=>$('#health-value').textContent=e.target.value;
$('#start-btn').onclick=()=>{
  if(connections.length!==1||remotes.size!==1||preparation)return;
  const round={type:'prepare',token:makeId(),health:Number($('#health-range').value),resetScores:true,...(isNetworkedVirtual()?networkRoundSettings():{})};
  send(round,true);prepareGame(round);
};

let scanStream=null,scanFrame=0,scanGeneration=0,scanCancel=null,nativeScanId=null,nativeScanTimeout=0;
async function scanSignal({onCode=processSignal,onCancel=null,title='Apunta al QR del otro teléfono'}={}){
  stopScanner();const generation=scanGeneration;scanCancel=onCancel;
  try{
    $('#scanner-title').textContent=title;
    $('#scanner').classList.add('active');
    if(window.ReactNativeWebView){
      nativeScanId=generation;
      $('#scanner-title').textContent='Abriendo cámara…';
      window.ghostlineScanStatus=id=>{
        if(id!==nativeScanId)return;
        clearTimeout(nativeScanTimeout);
        $('#scanner-title').textContent='Esperando permiso de cámara…';
      };
      window.ghostlineScanResult=async(id,value,error)=>{
        if(id!==nativeScanId||generation!==scanGeneration)return;
        const cancel=scanCancel;
        stopScanner();
        if(value){try{await onCode(value)}catch(e){fail(e)}return}
        if(cancel)cancel(error||undefined);
        else {if(error)ui.toast(error);setP2P(error||'Escaneo cancelado');$('#scan-btn').classList.remove('hidden');$('#scan-btn').textContent='Escanear QR'}
      };
      nativeScanTimeout=setTimeout(()=>{
        if(nativeScanId===generation)window.ghostlineScanResult?.(generation,null,'Expo no respondió a la cámara. Recarga el proyecto y vuelve a intentar.');
      },6000);
      window.ReactNativeWebView.postMessage(JSON.stringify({type:'ghostline-scan-open',id:generation,title}));
      return;
    }
    let stream;
    try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false})}catch{stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false})}
    if(generation!==scanGeneration){stream.getTracks().forEach(track=>track.stop());return}
    scanStream=stream;
    const video=$('#scanner-video');video.srcObject=scanStream;await video.play();
    const detector='BarcodeDetector'in window?new BarcodeDetector({formats:['qr_code']}):null,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});let lastFallback=0;
    const tick=async time=>{
      if(!scanStream||generation!==scanGeneration)return;let value='';
      try{
        if(detector)value=(await detector.detect(video))[0]?.rawValue||'';
        else if(window.jsQR&&time-lastFallback>100&&video.videoWidth){lastFallback=time;canvas.width=Math.min(640,video.videoWidth);canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth);ctx.drawImage(video,0,0,canvas.width,canvas.height);value=window.jsQR(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'})?.data||''}
        if(value&&generation===scanGeneration){stopScanner();await onCode(value);return}
      }catch{}
      scanFrame=requestAnimationFrame(tick)
    };tick(0);
  }catch(e){
    if(generation!==scanGeneration)return;
    stopScanner();
    if(onCancel)onCancel('No se pudo abrir la cámara. Comprueba su permiso.');
    else{ui.toast('No se pudo abrir la cámara');setP2P('Permiso de cámara requerido')}
  }
}
function stopScanner(){
  clearTimeout(nativeScanTimeout);
  if(nativeScanId!==null){window.ReactNativeWebView?.postMessage(JSON.stringify({type:'ghostline-scan-close',id:nativeScanId}));nativeScanId=null;delete window.ghostlineScanResult;delete window.ghostlineScanStatus}
  scanGeneration++;scanCancel=null;cancelAnimationFrame(scanFrame);scanStream?.getTracks().forEach(t=>t.stop());scanStream=null;$('#scanner-video').srcObject=null;$('#scanner').classList.remove('active')
}
$('#close-scanner').onclick=()=>{const cancel=scanCancel;stopScanner();cancel?.()};

function displayChoices(){
  const pending=preparation;
  const locked=!!pending.localCharacter;
  for(const item of picker.children)item.disabled=locked;
  $('#fighter-ready').disabled=locked;
  $('#fighter-ready').textContent=locked?'Confirmado':'Confirmar';
  $('#fighter-status').textContent=locked?
    fighter.name+' · Esperando al rival…':
    fighter.name+(pending.rivalCharacter?' · El rival ya confirmó':' · Todos tienen la misma vida y daño');
}
function loadWhenChosen(pending){
  if(!pending.localCharacter||!pending.rivalCharacter||pending.loading)return;
  pending.loading=true;
  clearTimeout(prepareTimer);
  loadRound(pending);
}
$('#fighter-ready').onclick=()=>{
  const pending=preparation;
  if(!pending?.choosing||pending.localCharacter)return;
  pending.localCharacter=fighter.id;
  savePrefs();
  send({type:'duel-choice',token:pending.token,skin:fighter.id},true);
  displayChoices();
  loadWhenChosen(pending);
};
$('#fighter-back').onclick=()=>cancelPreparation('Selección cancelada. Vuelve a iniciar el duelo.',true);
function prepareGame(round){
  if(preparation||started)return;
  const pending=preparation={...round,localReady:false,remoteReady:false,
    choosing:isDuel(),localCharacter:null,rivalCharacter:null,loading:false};
  if(pending.choosing){
    ui.screen('duel-picker');
    clearMenuFocus();
    displayChoices();
    picker.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    prepareTimer=setTimeout(()=>{
      if(preparation===pending)cancelPreparation('Se agotó el tiempo para elegir grupo.',true);
    },120000);
    return;
  }
  loadRound(pending);
}
async function loadRound(pending){
  const round=pending;
  ui.screen('loading');
  $('#loading-status').textContent=isNetworkedVirtual()?'Generando la ciudad compartida…':'Cargando cámara y detector de personas…';
  prepareTimer=setTimeout(()=>{if(preparation===pending)cancelPreparation('No se pudo preparar la partida. Intenta de nuevo.',true)},60000);
  try{
    if(isNetworkedVirtual()){
      if(round.mode!==gameMode||!Number.isInteger(round.seed))throw new Error('El compañero no tiene el modo virtual actualizado');
      preloadSounds().catch(error=>console.warn('Audio pendiente',error));
      const module=await import('./solo-world.js');
      if(preparation!==pending)return;
      SoloWorld=module.SoloWorld;buildDuelWorld(round);
    }else{
      // Preparar el arma mientras se abre la cámara, antes de entrar en la ronda.
      await Promise.all([camera.start(),loadVision(),preloadSounds(),ui.prepareCameraWeapon(state.weapon)]);
    }
    if(preparation!==pending){if(!started&&!preparation)camera.stop();return}
    pending.localReady=true;
    $('#loading-status').textContent=isNetworkedVirtual()?'Ciudad lista. Esperando al compañero…':'Detector listo. Esperando al rival…';
    if(role==='guest')send({type:'ready',token:pending.token},true);
    else completePreparation();
  }catch(e){
    if(preparation===pending)cancelPreparation(e.message||'No se pudo cargar el detector',true);
  }
}
function completePreparation(){
  if(role!=='host'||!preparation?.localReady||!preparation.remoteReady)return;
  const {token,health,resetScores}=preparation;
  send({type:'start',token,health,resetScores},true);
  startGame(health,resetScores);
}
function cancelPreparation(message,notify=false){
  if(notify&&preparation)send({type:'prepare-error',token:preparation.token,message},true);
  clearTimeout(prepareTimer);preparation=null;camera.stop();resetVision();if(isNetworkedVirtual())stopSoloRound();
  ui.screen('connect');
  role==='host'?showRoom():showWaiting();
  $('#connect-help').textContent=message;
}
function startGame(health=state.maxHealth,resetScores=false){
  if(started){resetRound(health,resetScores);return}
  $('#game').dataset.duelGroup=isDuel()?preparation.localCharacter:'';
  clearTimeout(prepareTimer);preparation=null;started=true;
  if(role==='solo'){
    stopSoloRound();resetRound(health,resetScores);startSoloRound();ui.screen('game');hudEditor.apply();return;
  }
  if(!isVirtual())stopSoloRound();
  if(isNetworkedVirtual())$('#game').classList.add('solo-mode',isCoop()?'virtual-coop':'virtual-duel');
  ui.screen('game');hudEditor.apply();
  resetRound(health,resetScores);
  if(isNetworkedVirtual()){soloWorld?.start();startMusic()}
  else if(!isVirtual())startTracking();
}
async function prepareSoloGame(button=soloMission==='zombies'?zombieButton:$('#town-btn')){
  if(started||preparation||ui.currentScreen==='loading')return;
  playStatus.remove();
  try{
    role='solo';setGameMode('ar');readName();ui.screen('loading');
    $('#loading-status').textContent='Generando zona de combate…';
    // La descarga del audio no debe retrasar la entrada al mapa.
    preloadSounds().catch(error=>console.warn('Audio pendiente',error));
    const module=await import('./solo-world.js');
    SoloWorld=module.SoloWorld;
    $('#game').classList.add('solo-mode');
    startGame(soloHealth,false);
  }catch(e){
    console.error('Error al iniciar la partida',e);
    stopSoloRound();started=false;role='';ui.screen('lobby');
    const detail=/webgl/i.test(e.message)?'El navegador no pudo iniciar WebGL 2. Revisa la aceleración gráfica.':e.message;
    showPlayStatus(button,'No se pudo abrir el mapa. '+(detail||'Vuelve a intentarlo.'));
  }
}
function resetRound(health,resetScores=false){
  health=validHealth(Number(health))?Number(health):state.maxHealth;
  $('#damage-flash').classList.remove('show');$('#toast').classList.remove('show');
  const healthFill=$('#health').firstElementChild;healthFill.style.transition='none';
  localReviveHeld=peerReviveHeld=false;reviveStarted=reviveDisplayStart=0;reviveActor='';
  for(const peer of [net,...connections])if(peer)peer.lastIncomingShot=-Infinity;
  roundGeneration++;
  clearGamePause();
  clearTimeout(reloadTimer);reloadTimer=0;reloadCompletion=null;
  stopFire();
  setAim(false);ui.reload(false);
  resetVision();
  startMusic();
  matchOver=false;reloadToken++;reloading=false;$('#reload-progress').classList.remove('active');$('#game-over').classList.add('hidden');state.maxHealth=state.health=Number(health);if(resetScores)state.score=0;fillArsenal();Object.assign(state,arsenal[state.weapon]);remotes.forEach(p=>{p.health=state.maxHealth;if(resetScores)p.score=0});render();
  void healthFill.offsetWidth;healthFill.style.removeProperty('transition');
  if(role==='host'&&!isCoop())setTimeout(checkWinner,150);
}

function scheduleReload(duration){
  reloadRemaining=duration;reloadDeadline=performance.now()+duration;
  reloadTimer=setTimeout(()=>{reloadTimer=0;reloadCompletion?.();reloadCompletion=null},duration);
}
function clearGamePause(){
  hudEditor.close(false);
  paused=false;$('#pause-panel').classList.add('hidden');
  $('#game').classList.remove('virtual-paused');
  soloWorld?.setPaused(false);
}
function applyGamePause(active){
  if(!started||matchOver||paused===active)return;
  paused=active;
  if(!active)hudEditor.close(false);
  soloWorld?.setPaused(active);
  $('#pause-panel').classList.toggle('hidden',!active);
  $('#game').classList.toggle('virtual-paused',active);
  if(active){
    openSettings(false);
    stopFire();
    ui.model?.stop();
    if(reloading&&reloadTimer){
      clearTimeout(reloadTimer);reloadTimer=0;reloadRemaining=Math.max(0,reloadDeadline-performance.now());
    }
  }else{
    ui.model?.start();
    if(reloading&&reloadCompletion&&!reloadTimer)scheduleReload(reloadRemaining);
  }
}
function requestGamePause(active){
  if(!active&&hudEditor.opened){hudEditor.close(false);return}
  if(!started||matchOver)return;
  if(role==='guest')send({type:'virtual-pause-request',paused:active},true);
  else{
    applyGamePause(active);
    if(role==='host')send({type:'virtual-pause-state',paused:active},true);
  }
}
const settingsButtons=document.querySelectorAll('.settings-sidebar nav button');
function selectSettings(id){
  for(const button of settingsButtons){
    const target=button.getAttribute('aria-controls');
    button.setAttribute('aria-pressed',String(target===id));
    document.getElementById(target).hidden=target!==id;
  }
  $('.settings-content').scrollTop=0;
}
for(const button of settingsButtons)button.onclick=()=>selectSettings(button.getAttribute('aria-controls'));
function openSettings(preview){
  $('#settings-title').textContent=preview?'Ajustes':'En pausa';
  selectSettings('control-settings');
  clearMenuFocus();
  settingsButtons[0].focus({preventScroll:true});
}
$('#pause-btn').onclick=()=>requestGamePause(true);
$('#resume-btn').onclick=()=>{
  if(menuControlsPreview){
    $('#lobby').inert=false;
    menuControlsPreview=false;hudEditor.close(false);$('#pause-panel').classList.add('hidden');
    $('#game').classList.remove('active','solo-mode','hud-menu-preview');$('#resume-btn').textContent='Continuar';
    clearMenuFocus();
    $('#lobby-controls-btn').focus({preventScroll:true});
    return;
  }
  requestGamePause(false);
};
$('#edit-hud-btn').onclick=()=>hudEditor.open();
$('#lobby-controls-btn').onclick=()=>{
  if(started||menuControlsPreview)return;
  $('#lobby').inert=true;
  menuControlsPreview=true;$('#game').classList.add('active','hud-menu-preview');
  $('#game').classList.toggle('solo-mode',$('#hud-preview-select').value==='virtual');
  hudEditor.apply();$('#pause-panel').classList.remove('hidden');$('#resume-btn').textContent='Volver al menú';
  openSettings(true);
};
$('#hud-preview-select').onchange=e=>{if(menuControlsPreview){$('#game').classList.toggle('solo-mode',e.target.value==='virtual');hudEditor.apply()}};
$('#volume-setting').oninput=e=>{
  volumeSetting=Number(e.target.value);$('#volume-value').textContent=volumeSetting+'%';
  setSoundVolume(volumeSetting/100);savePrefs();
};
$('#music-setting').oninput=e=>{
  musicSetting=Number(e.target.value);$('#music-value').textContent=musicSetting+'%';
  applyMusicVolume();savePrefs();
};
$('#sensitivity-setting').oninput=e=>{
  sensitivitySetting=Number(e.target.value);$('#sensitivity-value').textContent=sensitivitySetting+'%';
  soloWorld?.setSensitivity(sensitivitySetting/100);savePrefs();
};
$('#scope-sensitivity-setting').oninput=e=>{
  scopeSensitivitySetting=Number(e.target.value);$('#scope-sensitivity-value').textContent=scopeSensitivitySetting+'%';
  soloWorld?.setScopeSensitivity(scopeSensitivitySetting/100);savePrefs();
};
function syncFireLookMode(){
  $('#fire-look-mode').value=fireLookMode;
  $('#drag-hint').hidden=fireLookMode==='stick';
  for(const label of document.querySelectorAll('.fire-stick-setting'))label.hidden=fireLookMode!=='stick';
}
syncFireLookMode();
$('#fire-look-mode').onchange=e=>{
  fireLookMode=e.target.value;
  syncFireLookMode();savePrefs();
};
$('#fire-sensitivity-setting').oninput=e=>{
  fireSensitivitySetting=Number(e.target.value);$('#fire-sensitivity-value').textContent=fireSensitivitySetting+'%';
  soloWorld?.setFireSensitivity(fireSensitivitySetting/100);savePrefs();
};
$('#move-sensitivity-setting').oninput=e=>{
  moveSensitivitySetting=Number(e.target.value);$('#move-sensitivity-value').textContent=moveSensitivitySetting+'%';
  soloWorld?.setMoveSensitivity(moveSensitivitySetting/100);savePrefs();
};
$('#fire-deadzone-setting').oninput=e=>{
  fireDeadzoneSetting=Number(e.target.value);$('#fire-deadzone-value').textContent=fireDeadzoneSetting+'%';savePrefs();
};
document.addEventListener('keydown',e=>{
  if(e.code==='Escape'&&!e.repeat&&menuControlsPreview){e.preventDefault();if(hudEditor.opened)hudEditor.close(false);else $('#resume-btn').click();return}
  if(e.code==='Escape'&&!e.repeat&&started&&!matchOver){e.preventDefault();requestGamePause(!paused)}
});

$('#reload-btn').onclick=reload;
function setAim(active){
  aiming=active;
  const levels=isVirtual()?soloZoomLevels:zoomLevels;
  zoomIndex=Math.min(zoomIndex,levels.length-1);
  const zoom=levels[zoomIndex];
  ui.aim(active,zoom);soloWorld?.setZoom(active?zoom:1);
}
$('#aim-btn').onclick=()=>{if(started&&!matchOver&&!paused&&!reloading&&state.health>0)setAim(!aiming)};
$('#zoom-btn').onclick=()=>{
  if(!started||matchOver||paused||!aiming)return;
  const levels=isVirtual()?soloZoomLevels:zoomLevels;
  zoomIndex=(zoomIndex+1)%levels.length;
  setAim(true);
};
document.addEventListener('keydown',e=>{
  if(e.code==='KeyE'&&!e.repeat&&started&&!matchOver&&!paused&&!reloading&&state.health>0)setAim(!aiming);
});
let autoFire=0;
let firePointer=null;
const fireButton=$('#fire-btn');
let fireStickBounds=null;
function startFire(){
  if(autoFire)return;
  if(state.weapon!=='smg'){fire();return}
  const repeat=()=>{
    // Programar antes de disparar permite que stopFire cancele incluso el primer tiro.
    const remaining=lastShot+WEAPONS.smg.rate-performance.now();
    autoFire=setTimeout(repeat,remaining>0?Math.ceil(remaining):WEAPONS.smg.rate);
    if(remaining<=0)fire();
  };
  repeat();
}
// Keep every input delta for aiming, but paint only the latest knob position.
let fireKnobFrame=null;
function paintFireKnob(){
  fireKnobFrame=null;
  if(!fireStickBounds)return;
  const {visualX,visualY}=fireStickBounds;
  fireButton.style.setProperty('--fire-x',visualX+'px');
  fireButton.style.setProperty('--fire-y',visualY+'px');
}
function moveFireStick(event){
  if(event.pointerId!==firePointer||!fireStickBounds)return;
  const {cx,cy,radius,deadZone,visualScale}=fireStickBounds;
  const stick=stickVector(event.clientX,event.clientY,cx,cy,radius,deadZone);
  fireStickBounds.visualX=stick.visualX*visualScale;
  fireStickBounds.visualY=stick.visualY*visualScale;
  if(fireKnobFrame===null)fireKnobFrame=requestAnimationFrame(paintFireKnob);
  // In AR the phone is the camera; the same control still fires normally.
  if(fireLookMode==='stick'){
    soloWorld?.setFireStick(stick.x,stick.y);
  }else{
    // Only the on-screen knob is constrained by the button radius.
    soloWorld?.dragLook(event.clientX-fireStickBounds.lastX,event.clientY-fireStickBounds.lastY);
    fireStickBounds.lastX=event.clientX;
    fireStickBounds.lastY=event.clientY;
  }
}
fireButton.addEventListener('pointerdown',event=>{
  if(event.button!==0||firePointer!==null||!started||paused||matchOver||state.health<=0)return;
  event.preventDefault();firePointer=event.pointerId;
  const bounds=fireButton.getBoundingClientRect();
  const radius=bounds.width*.26;
  // Anchor the view to the point where the finger first touched. Even a
  // slightly off-center press fires without rotating the camera.
  fireStickBounds={cx:event.clientX,cy:event.clientY,lastX:event.clientX,lastY:event.clientY,radius,deadZone:fireLookMode==='stick'?fireDeadzoneSetting/100:0,visualScale:fireButton.offsetWidth/Math.max(1,bounds.width)};
  fireButton.classList.add('stick-active');
  fireButton.setPointerCapture?.(event.pointerId);
  soloWorld?.setFireStick(0,0);startFire();
});
fireButton.addEventListener('pointermove',moveFireStick);
const stopFire=()=>{
  clearTimeout(autoFire);autoFire=0;firePointer=null;stopAutomaticFireSound();
  if(fireStickBounds){
    if(fireKnobFrame!==null){cancelAnimationFrame(fireKnobFrame);fireKnobFrame=null}
    fireStickBounds=null;fireButton.classList.remove('stick-active');
    fireButton.style.removeProperty('--fire-x');fireButton.style.removeProperty('--fire-y');
  }
  soloWorld?.setFireStick(0,0);
};
for(const event of ['pointerup','pointercancel','lostpointercapture'])fireButton.addEventListener(event,e=>{if(e.pointerId===firePointer)stopFire()});
addEventListener('blur',stopFire);
for(const event of ['pointerup','pointercancel'])addEventListener(event,e=>{if(e.pointerId===firePointer)stopFire()},true);
addEventListener('pagehide',()=>{
  stopFire();
  send({type:'bye'},true);
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopFire()});

function selectWeapon(id,initial=false){
  if(!WEAPONS[id])id='revolver';if(!initial){if(id===state.weapon)return;stopFire();arsenal[state.weapon]={ammo:state.ammo,reserve:state.reserve}}reloadToken++;reloading=false;$('#reload-progress').classList.remove('active');state.weapon=id;const w=WEAPONS[id];Object.assign(state,arsenal[id]);
  zoomIndex=id==='shotgun'?0:1;
  clearTimeout(reloadTimer);reloadTimer=0;reloadCompletion=null;
  if(soloWorld){
    const revision=soloWorld.setWeapon(id);
    if(isNetworkedVirtual()&&started&&!matchOver)send({type:'virtual-weapon',weapon:id,revision},true);
  }
  setAim(false);ui.reload(false);ui.weapons(WEAPONS,id,x=>selectWeapon(x));updateStats();if(!initial){savePrefs();ui.toast(w.name)}
}
const rivals=()=>[...remotes.values()].filter(p=>p.health>0);
const aimZone=()=>state.weapon==='shotgun'?shotgunZone($('#camera'),$('#crosshair')):null;
let trackingTimer=0;
function startTracking(){
  clearInterval(trackingTimer);
  trackingTimer=setInterval(()=>{
    if(!started||matchOver||!debugEnabled)return;
    updateVision($('#camera'),aimZone(),aiming?zoomLevels[zoomIndex]:1);
  },70);
}
const debugButton=$('#vision-debug-toggle'),debugLayer=$('#vision-debug');
const maskCanvas=document.createElement('canvas'),maskContext=maskCanvas.getContext('2d');
maskCanvas.className='vision-mask';
let debugEnabled=false,debugFrame=0;
function drawDiagnostics(){
  if(!debugEnabled||!started)return;
  const video=$('#camera');
  debugLayer.replaceChildren();
  try{
    const {mask,confidence,target}=inspectTargets(video,rivals(),aimZone());
    if(mask){
      maskCanvas.width=mask.width;maskCanvas.height=mask.height;
      const image=maskContext.createImageData(mask.width,mask.height);
      for(let i=0;i<mask.pixels.length;i++){
        const alpha=mask.pixels[i];
        if(alpha<179)continue;
        image.data[i*4]=34;image.data[i*4+1]=214;image.data[i*4+2]=74;image.data[i*4+3]=Math.round(alpha*.45);
      }
      maskContext.putImageData(image,0,0);debugLayer.append(maskCanvas);
      const crop=mask.crop||{x:0,y:0,width:1,height:1};
      const rect=video.getBoundingClientRect();
      const scale=Math.max(rect.width/video.videoWidth,rect.height/video.videoHeight);
      const width=video.videoWidth*scale,height=video.videoHeight*scale;
      Object.assign(maskCanvas.style,{
        left:(rect.left+(rect.width-width)/2+crop.x*width)+'px',
        top:(rect.top+(rect.height-height)/2+crop.y*height)+'px',
        width:(crop.width*width)+'px',height:(crop.height*height)+'px',right:'auto',bottom:'auto'
      });
    }
    $('#crosshair').classList.toggle('target-locked',!!target);
    $('#vision-status').textContent=camera.description+' · '+(!visionReady()?'Cargando detector…':!mask?'Actualizando silueta…':(target?'Persona en la mira':'Fondo o borde')+' · '+Math.round(confidence*100)+'%');
  }catch(e){
    $('#vision-status').textContent='Error del detector';
    $('#crosshair').classList.remove('target-locked');
    console.warn(e);
  }
  debugFrame=setTimeout(drawDiagnostics,180);
}
function stopDiagnostics(){
  debugEnabled=false;clearTimeout(debugFrame);debugLayer.replaceChildren();
  debugButton.setAttribute('aria-pressed','false');
  $('#vision-status').classList.add('hidden');
  $('#crosshair').classList.remove('target-locked');
}
debugButton.onclick=()=>{
  if(debugEnabled){stopDiagnostics();return}
  debugEnabled=true;debugButton.setAttribute('aria-pressed','true');
  $('#vision-status').classList.remove('hidden');drawDiagnostics();
};
async function fire(){
  const w=WEAPONS[state.weapon],now=performance.now();if(!started||matchOver||paused||state.health<=0||reloading||now-lastShot<w.rate)return;if(!isVirtual()&&!visionReady()){ui.toast('Detector no disponible');return}if(state.ammo<=0){if(state.reserve===0){stopFire();ui.toast('Sin munición · cambia al revólver')}else reload();return}
  if(role==='solo'&&soloWorld?.isMeleeActive())return;
  if(isVirtual()){fireAtBot(w,now);return}
  if(state.weapon!=='smg'&&!shotReady())return;
  const round=roundGeneration,weapon=state.weapon;
  const validation=findTarget($('#camera'),rivals(),aimZone(),weapon==='smg',aiming?zoomLevels[zoomIndex]:1);
  lastShot=now;state.ammo--;shotFeedback(w);ui.shot(w.spread*(aiming ? .65 : 1));updateStats();
  const found=await validation;
  if(round!==roundGeneration||!started||matchOver)return;
  const hit=!!found,damage=shotDamage(w,found);
  send({type:'shot',id:state.id,target:hit?found.id:null,weapon,damage},true);
  if(hit){ui.hit();hitConfirmFeedback();navigator.vibrate?.([20,20,35])}
  if(state.weapon===weapon&&state.ammo===0){
    if(state.reserve===0){stopFire();ui.toast('Sin munición · cambia al revólver')}
    else ui.toast('Cargador vacío');
  }
}
function showHeadshot(){
  const label=document.createElement('div');
  label.className='headshot-pop';label.textContent='¡A LA CABEZA!';
  $('#game').append(label);setTimeout(()=>label.remove(),900);
  headshotFeedback();
}
function meleeAttack(){
  if(role!=='solo'||!started||paused||matchOver||state.health<=0||reloading||!soloWorld)return;
  if(!soloWorld.melee())return;
  stopFire();setAim(false);ui.melee();meleeFeedback(false,'swing');
}
function meleeImpact(hit){
  if(!started||matchOver||paused||role!=='solo')return;
  meleeFeedback(hit);
  if(hit){ui.hit();hitConfirmFeedback();navigator.vibrate?.([65,20,45]);ui.toast('GOLPE CUERPO A CUERPO')}
}
$('#melee-btn').addEventListener('pointerdown',e=>{e.preventDefault();meleeAttack()});
document.addEventListener('keydown',e=>{if(e.code==='KeyV'&&!e.repeat)meleeAttack()});
function throwGrenade(){
  if(role!=='solo'||!started||paused||matchOver||state.health<=0||state.grenades<=0||soloWorld?.isMeleeActive()||!soloWorld?.throwGrenade())return;
  state.grenades--;stopFire();ui.melee('grenade');render();
}
const flashlightButton=$('#flashlight-btn');
flashlightButton.onclick=()=>{
  if(!soloWorld||!started||paused||matchOver||state.health<=0||hudEditor.opened)return;
  const light=soloWorld.flashlight;
  light.visible=!light.visible;
  flashlightButton.setAttribute('aria-pressed',String(light.visible));
};
$('#grenade-btn').addEventListener('pointerdown',e=>{e.preventDefault();throwGrenade()});
document.addEventListener('keydown',e=>{if(e.code==='KeyG'&&!e.repeat)throwGrenade()});
// DualShock 4 con la asignación estándar de Gamepad API del navegador.
let activePad=-1,padButtons=[],padSprint=false,padAim=false,padFire=false,padMission=false;
for(const [id,symbol] of Object.entries({'jump-btn':'×','crouch-btn':'○','reload-btn':'□','mission-action':'□','melee-btn':'R3','grenade-btn':'R1','flashlight-btn':'↓','fire-btn':'R2','aim-btn':'L2','zoom-btn':'L1','move-stick':'L3','pause-btn':'OPTIONS'}))$('#'+id).dataset.pad=symbol;
function resetPadInput(){
  if(padFire)stopFire();
  if(padAim&&aiming)setAim(false);
  if(padMission){soloWorld?.setMissionInteraction(false);setReviveHeld(false)}
  soloWorld?.setGamepadInput();padSprint=padAim=padFire=padMission=false;
}
function stickDeadzone(x,y){
  const length=Math.hypot(x,y),dead=.16;
  if(length<=dead)return [0,0];
  const amount=Math.min(1,(length-dead)/(1-dead));
  return [x/length*amount,y/length*amount];
}
let menuFocus=null,menuRoot=null,menuDirection='',menuRepeatAt=0;
function clearMenuFocus(){menuFocus?.classList.remove('pad-focused');menuFocus=null;menuRoot=null;menuDirection=''}
function navigatePadMenu(pad,buttons,pressed){
  const dialog=document.querySelector('dialog[open]');
  const scanner=$('#scanner');
  const modePanel=ui.currentScreen==='lobby'&&!modeSettings.hidden&&!menuControlsPreview;
  const root=dialog||(scanner.classList.contains('active')?scanner:modePanel?modeSettings:hudEditor.opened?$('#hud-editor'):menuControlsPreview?$('#pause-panel'):paused&&ui.currentScreen==='game'&&!matchOver?$('#pause-panel'):matchOver&&ui.currentScreen==='game'?$('#game-over'):document.querySelector('.screen.active'));
  // Back belongs to the visible screen, even after a previous round ended.
  if(buttons[1]){
    if(!pressed(1))return;
    clearMenuFocus();
    if(dialog===updateDialog&&updateClose.hidden)return;
    if(dialog)dialog.close();
    else if($('#scanner').classList.contains('active'))$('#close-scanner').click();
    else if(hudEditor.opened)hudEditor.close(false);
    else if(menuControlsPreview)$('#resume-btn').click();
    else if(root?.id==='pause-panel')requestGamePause(false);
    else if(root?.id==='game-over'){
      $('#duel-result-exit').click();
      showMode(null);
    }else if(ui.currentScreen==='duel-picker')$('#fighter-back').click();
    else if(ui.currentScreen==='connect')$('#back-btn').click();
    else if(ui.currentScreen==='lobby'&&selectedModeButton)showMode(null);
    return;
  }
  if(!root)return;
  const items=[...root.querySelectorAll('button,input,select,textarea,a[href],summary')].filter(el=>
    !el.disabled&&!el.closest('[inert]')&&el.type!=='hidden'&&el.getClientRects().length&&getComputedStyle(el).visibility==='visible');
  if(!items.length)return;
  const focus=element=>{
    menuFocus?.classList.remove('pad-focused');
    menuFocus=element;
    element.classList.add('pad-focused');
    element.focus({preventScroll:true});
    (element.closest('.infinite-toggle')||element).scrollIntoView({block:'nearest',inline:'nearest'});
  };
  if(menuRoot!==root||!items.includes(menuFocus)){clearMenuFocus();menuRoot=root;focus(items.includes(document.activeElement)?document.activeElement:items.find(el=>el.type!=='text'&&el.tagName!=='TEXTAREA')||items[0])}
  const stepFocus=step=>focus(items[(items.indexOf(menuFocus)+step+items.length)%items.length]);
  // Shoulder buttons also reach controls in irregular grids and scrollable menus.
  if(pressed(4)||pressed(5)){stepFocus(pressed(4)?-1:1);return}
  const [x,y]=stickDeadzone(pad.axes[0]||0,pad.axes[1]||0);
  const vertical=buttons[12]?-1:buttons[13]?1:Math.abs(y)>.45&&Math.abs(y)>=Math.abs(x)?Math.sign(y):0;
  const horizontal=vertical?0:buttons[14]?-1:buttons[15]?1:Math.abs(x)>.45&&Math.abs(x)>Math.abs(y)?Math.sign(x):0;
  const direction=vertical?'v'+vertical:horizontal?'h'+horizontal:'',now=performance.now();
  const changeValue=step=>{
    if(menuFocus.tagName==='SELECT'){
      menuFocus.selectedIndex=(menuFocus.selectedIndex+step+menuFocus.options.length)%menuFocus.options.length;
    }else if(menuFocus.type==='range'){
      menuFocus.value=String(Math.max(Number(menuFocus.min),Math.min(Number(menuFocus.max),Number(menuFocus.value)+step*(Number(menuFocus.step)||1))));
    }else return false;
    menuFocus.dispatchEvent(new Event('input',{bubbles:true}));menuFocus.dispatchEvent(new Event('change',{bubbles:true}));return true;
  };
  if(direction&&(direction!==menuDirection||now>=menuRepeatAt)){
    menuRepeatAt=now+(direction===menuDirection?130:350);
    const switches=menuFocus.closest('.round-switches');
    if(vertical&&(modePanel||root.id==='pause-panel'||root.id==='connect')){
      stepFocus(vertical);
    }else if(horizontal&&switches){
      const pair=items.filter(item=>switches.contains(item));
      if(pair.length>1)focus(pair[(pair.indexOf(menuFocus)+horizontal+pair.length)%pair.length]);
    }else if(!(horizontal&&changeValue(horizontal))){
      const rect=menuFocus.getBoundingClientRect(),cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
      let best=null,score=Infinity;
      for(const item of items){
        if(item===menuFocus)continue;const r=item.getBoundingClientRect(),dx=r.left+r.width/2-cx,dy=r.top+r.height/2-cy;
        const forward=vertical?dy*vertical:dx*horizontal,cross=Math.abs(vertical?dx:dy);
        if(forward<=5)continue;const cost=forward+cross*2.8;if(cost<score){score=cost;best=item}
      }
      if(best)focus(best);
    }
  }
  menuDirection=direction;
  if(pressed(0)){
    if(menuFocus.type==='checkbox'){
      menuFocus.click();
    }else if(root.id==='pause-panel'&&menuFocus.matches('.settings-sidebar nav button')){
      menuFocus.click();
      const section=document.getElementById(menuFocus.getAttribute('aria-controls'));
      const first=[...section.querySelectorAll('input,select,button')].find(item=>!item.disabled&&item.getClientRects().length);
      if(first)focus(first);
    }else if(!changeValue(1))menuFocus.click();
  }

}
function pollGamepad(){
  let pads=[];
  let status='Mando no disponible en este navegador';
  if(navigator.getGamepads){
    try{
      pads=Array.from(navigator.getGamepads());
      status=pads.some(p=>p?.connected)?'Mando sin distribución compatible':'Pulsa un botón del mando para detectarlo';
    }catch{status='Acceso al mando bloqueado'}
  }
  const pad=pads.find(p=>p?.connected&&p.mapping==='standard')||pads.find(p=>p?.connected&&(p.buttons.length>=16&&p.axes.length>=4));
  if(pad)status=pad.mapping==='standard'?'L1 / R1: recorrer · ✕: aceptar · ○: volver':'Mando detectado · Comprueba los botones en partida';
  const guide=$('.gamepad-guide');
  if(guide.textContent!==status)guide.textContent=status;
  if(!pad){if(activePad!==-1){resetPadInput();clearMenuFocus();activePad=-1;padButtons=[];$('#game').classList.remove('gamepad-connected')}return}
  const buttons=Array.from(pad.buttons,b=>b.pressed||b.value>.3);
  if(pad.index!==activePad){resetPadInput();activePad=pad.index;padButtons=buttons;$('#game').classList.add('gamepad-connected');if(started&&isVirtual())ui.toast('MANDO CONECTADO');return}
  const pressed=i=>buttons[i]&&!padButtons[i],released=i=>!buttons[i]&&padButtons[i];
  if(document.hidden||!document.hasFocus()){
    resetPadInput();padButtons=buttons;return;
  }
  if(!started||matchOver||paused||ui.currentScreen!=='game'){
    resetPadInput();
    if(paused&&pressed(9))requestGamePause(false);else navigatePadMenu(pad,buttons,pressed);
    padButtons=buttons;return;
  }
  clearMenuFocus();
  if(!isVirtual()||!soloWorld){padButtons=buttons;return}
  if(pressed(9))requestGamePause(!paused);
  if(paused||state.health<=0){resetPadInput();padButtons=buttons;return}
  const [x,y]=stickDeadzone(pad.axes[0]||0,pad.axes[1]||0),[lookX,lookY]=stickDeadzone(pad.axes[2]||0,pad.axes[3]||0);
  if(pressed(10)){padSprint=!padSprint;if(padSprint&&soloWorld.crouching)soloWorld.setCrouch(false)}
  if(!buttons[10]&&Math.hypot(x,y)<.15)padSprint=false;
  soloWorld.setGamepadInput(x,y,lookX,lookY,padSprint);
  if(pressed(0))soloWorld.jumpQueued=true;
  if(pressed(1)){soloWorld.setCrouch(!soloWorld.crouching);padSprint=false}
  const missionAvailable=!$('#mission-action').classList.contains('hidden');
  if(buttons[2]&&missionAvailable){if(!padMission){if(isCoop())setReviveHeld(true);else soloWorld.setMissionInteraction(true)}padMission=true}
  else{if(padMission){setReviveHeld(false)}padMission=false;if(pressed(2))reload()}
  if(pressed(3)){const weapons=Object.keys(WEAPONS);selectWeapon(weapons[(weapons.indexOf(state.weapon)+1)%weapons.length])}
  if(pressed(14))selectWeapon('revolver');if(pressed(12))selectWeapon('smg');if(pressed(15))selectWeapon('shotgun');
  if(pressed(13))flashlightButton.click();
  if(pressed(11))meleeAttack();if(pressed(5))throwGrenade();
  if(pressed(4)&&aiming)$('#zoom-btn').click();
  if(buttons[6]&&!reloading&&!aiming){setAim(true);padAim=true}
  if(released(6)&&padAim){setAim(false);padAim=false}
  if(pressed(7)){startFire();padFire=true}
  if(released(7)&&padFire){stopFire();padFire=false}
  padButtons=buttons;
}
let nextPadPoll=0,nextHudPoll=0,nextRevivePoll=0;
function gamepadFrame(now){
  try{
    if(fpsEnabled&&started&&!paused&&!matchOver&&!document.hidden){
      const rendered=soloWorld?.renderer.info.render.frame;
      if(!fpsStarted){fpsStarted=now;fpsFrames=rendered??0}
      else if(rendered==null)fpsFrames++;
      const elapsed=now-fpsStarted;
      if(elapsed>=1000){fpsMeter.textContent=Math.round((rendered==null?fpsFrames:rendered-fpsFrames)*1000/elapsed)+' FPS';fpsFrames=rendered??0;fpsStarted=now}
    }else{fpsFrames=0;fpsStarted=0}
    if(now>=nextPadPoll){pollGamepad();nextPadPoll=now+(activePad<0?250:0)}
    if(started&&now>=nextHudPoll){updateShieldStatus();nextHudPoll=now+120}
    if(isCoop()&&started&&now>=nextRevivePoll){updateCoopRevive();nextRevivePoll=now+33}
  }catch(error){resetPadInput();console.warn('Controles:',error)}
  requestAnimationFrame(gamepadFrame)
}
function updateShieldStatus(){
  const remaining=role==='solo'&&started&&!matchOver&&soloWorld?Math.max(0,Math.ceil(soloShieldUntil-soloWorld.time)):0;
  const lethal=!!remaining&&soloPowerUntil>soloWorld.time;
  const aura=remaining?(lethal?'power':'shield'):'none';
  if(ui.auraKind!==aura){
    const status=$('#shield-status');status.hidden=!remaining;status.classList.toggle('hidden',!remaining);
    $('#shield-status small').textContent=lethal?'TIRO LETAL':'ESCUDO';
    ui.setAura(aura);
  }
  const timer=$('#shield-time'),text=remaining?String(remaining):'';
  if(timer.textContent!==text)timer.textContent=text;
}
requestAnimationFrame(gamepadFrame);
addEventListener('gamepaddisconnected',event=>{if(event.gamepad.index===activePad){resetPadInput();clearMenuFocus();activePad=-1;padButtons=[];$('#game').classList.remove('gamepad-connected')}});
addEventListener('blur',resetPadInput);
function fireAtBot(w,now){
  const radius=state.weapon==='shotgun'?shotgunReticleRadius($('#crosshair')):0;
  lastShot=now;
  if(!infiniteAmmo)state.ammo--;
  shotFeedback(w);ui.shot(w.spread*(aiming ? .65 : 1));updateStats();
  const hit=soloWorld?.shoot(w,radius,role==='solo'&&soloPowerUntil>soloWorld.time);
  if(hit){ui.hit();hitConfirmFeedback();navigator.vibrate?.([20,20,35])}
  if(hit&&soloWorld.lastHeadshot)showHeadshot();
  if(isCoop()||isDuel()&&!hit)send({type:'shot',id:state.id,target:null,weapon:state.weapon,damage:0},true);
  if(state.ammo===0)ui.toast(state.reserve===0?'Sin munición · cambia al revólver':'Cargador vacío');
}
const HEALTH_PICKUP=50;
function restoreHealth(player){
  const gained=Math.min(HEALTH_PICKUP,Math.max(0,state.maxHealth-player.health));
  player.health+=gained;
  return gained;
}
function collectVirtualSupply(kind,id){
  if(kind==='power'){
    if(role!=='solo'||!soloWorld||soloPowerUntil>soloWorld.time)return false;
    soloPowerUntil=soloWorld.time+20;soloShieldUntil=soloPowerUntil;ui.toast('TIRO LETAL · 20 SEGUNDOS');
  }else if(kind==='shield'){
    if(role!=='solo'||!soloWorld||soloShieldUntil>soloWorld.time)return false;
    soloShieldUntil=soloWorld.time+20;ui.toast('ESCUDO ACTIVADO · 20 SEGUNDOS');
  }else if(kind==='health'){
    if(state.health>=state.maxHealth)return false;
    if(isCoop()&&role==='guest'){
      if(performance.now()-(pendingSupplies.get(id)??-Infinity)>1800){
        pendingSupplies.set(id,performance.now());send({type:'coop-pickup-request',id},true);
      }
      return false;
    }
    const gained=restoreHealth(state);ui.toast('Vida +'+gained);
    if(isDuel())send({type:'damage',id:state.id,health:state.health},true);
    if(isCoop())sendCoopHealth();
  }else{
    let added=false;
    for(const [id,w] of Object.entries(WEAPONS)){
      if(!Number.isFinite(w.reserve))continue;
      const slot=id===state.weapon?state:arsenal[id];
      if(slot.reserve<w.reserve){slot.reserve=Math.min(w.reserve,slot.reserve+w.mag*2+50);added=true}
    }
    const grenadeAdded=role==='solo'&&state.grenades<3;
    if(grenadeAdded)state.grenades++;
    if(!added&&!grenadeAdded)return false;
    ui.toast(grenadeAdded?'Munición · +1 granada':'Munición recogida');
  }
  if(isNetworkedVirtual())send({type:'virtual-pickup',id},true);
  render();return true;
}
function buildDuelWorld(round){
  const zombies=gameMode==='zombies';
  infiniteHealth=isCoop()&&round.infiniteHealth===true;
  infiniteAmmo=isCoop()&&round.infiniteAmmo===true;
  if(zombies&&!Array.from($('#solo-map-select').options).some(o=>o.value!=='random'&&o.value===round.map))throw new Error('Mapa de zombis inválido');
  stopSoloRound();duelToken=round.token;duelPoseSent=0;duelPoseReceived=-1;coopSnapshotSent=0;coopSnapshotReceived=-1;pendingSupplies.clear();
  soloKills=0;soloSector=1;soloWave=1;soloWaveKills=0;soloWaveSize=4;soloWaveSpawned=0;soloNearest='';
  soloWorld=new SoloWorld($('#solo-map'),$('#move-stick'),{
    fire:startFire,stopFire,reload,
    muzzleNDC:()=>ui.model?.muzzleNDC(),
    movement(x,y,sprint){ui.movement(x,y,sprint)},
    pickup:collectVirtualSupply,
    pose(data){if(started&&!matchOver)send({type:'virtual-pose',sequence:++duelPoseSent,pose:data},false)},
    hitPeer(damage){
      const target=[...remotes.values()][0];
      if(target&&target.health>0)send({type:'shot',id:state.id,target:target.id,weapon:state.weapon,damage},true);
    },
    hitBot(id,damage){send({type:'coop-hit',id,damage,weapon:state.weapon},true)},
    bots(snapshot,reliable){send({type:'coop-bots',sequence:++coopSnapshotSent,snapshot},reliable)},
    botShot(from,to,weapon,hit){send({type:'coop-bot-shot',from,to,weapon,hit},false)},
    progress:virtualProgress,
    distance:virtualDistance,
    wave(wave){
      ui.toast('NIVEL '+wave+' · '+soloWaveSize+(zombies?' ZOMBIS':' SOLDADOS'));
      startMusic(wave);
      if(role==='host'&&isCoop()){
        sendCoopHealth();
      }
    },
    damage(amount,targetPeer){if(isCoop()&&role==='host')coopDamage(amount,targetPeer)}
  },{seed:round.seed,rivalCharacter:round.rivalCharacter,map:zombies?round.map:'default',initialMission:zombies?'zombies':'random',duel:isDuel(),coop:isCoop(),side:role,sensitivity:sensitivitySetting/100,scopeSensitivity:scopeSensitivitySetting/100,fireSensitivity:fireSensitivitySetting/100,moveSensitivity:moveSensitivitySetting/100});
  flashlightButton.setAttribute('aria-pressed',String(soloWorld.flashlight.visible));
  soloWorld.setWeapon(state.weapon);
}
function startDuelRematch(round){
  if(isDuel()){
    leaveRound();
    prepareGame(round);
    return;
  }
  try{
    if(round.mode!==gameMode||!Number.isInteger(round.seed)||typeof round.token!=='string')throw new Error('Ronda virtual inválida');
    buildDuelWorld(round);
    $('#game').classList.add('solo-mode',isCoop()?'virtual-coop':'virtual-duel');
    resetRound(round.health,!!round.resetScores);soloWorld.start();startMusic();
  }catch(e){
    send({type:'waitroom'},true);leaveRound();role==='host'?showRoom():showWaiting();$('#connect-help').textContent=e.message||'No se pudo reiniciar el mapa';
  }
}
function startSoloRound(){
  stopSoloRound();soloKills=0;soloSector=1;soloWave=1;soloWaveKills=0;soloWaveSize=4;soloWaveSpawned=0;soloNearest='';
  state.grenades=3;
  const modePrefix=soloMission==='zombies'?'#zombie':'#solo';
  infiniteHealth=$(modePrefix+'-infinite').checked;
  infiniteAmmo=$(modePrefix+'-ammo').checked;
  soloLives=2;soloInvulnerableUntil=0;soloShieldUntil=0;soloPowerUntil=0;
  const map=nextSoloMap();let seed=newMapSeed();while(seed===lastSoloSeed)seed=newMapSeed();
  lastSoloMap=map;lastSoloSeed=seed;
  $('#game').classList.add('solo-mode');
  soloWorld=new SoloWorld($('#solo-map'),$('#move-stick'),{
    fire:startFire,stopFire,reload,
    muzzleNDC:()=>ui.model?.muzzleNDC(),
    meleeImpact,
    movement(x,y,sprint){ui.movement(x,y,sprint)},
    pickup:collectVirtualSupply,
    progress:virtualProgress,
    mission(text){const hud=$('#mission-hud');if(hud.textContent!==text)hud.textContent=text;hud.classList.toggle('hidden',!text)},
    missionInteraction(active,label,progress,x,y){
      const button=$('#mission-action'),bar=$('#mission-progress');
      button.classList.toggle('hidden',!active);bar.classList.toggle('hidden',!active);
      if(!active)return;
      if(button.textContent!==label)button.textContent=label;
      bar.style.left=x+'px';bar.style.top=y+'px';
      bar.firstElementChild.style.width=progress+'%';button.style.setProperty('--fill',progress+'%');bar.setAttribute('aria-valuenow',String(Math.floor(progress)));
    },
    distance:virtualDistance,
    allyStatus(allies,message){render();if(message)ui.toast(message)},
    truckDestroyed(casualties){ui.toast(casualties?`CAMIÓN DESTRUIDO · ${casualties} BAJAS`:'CAMIÓN DESTRUIDO')},
    droneAlert(message){ui.droneWarning(message)},
    wave(wave){ui.toast('NIVEL '+wave+' · '+soloWaveSize+(soloMission==='zombies'?' ZOMBIS':' SOLDADOS'));startMusic(wave).catch(error=>console.warn('Música de ronda:',error))},
    damage(amount){
      if(infiniteHealth||matchOver||performance.now()<soloInvulnerableUntil||soloShieldUntil>(soloWorld?.time||0))return;
      state.health=Math.max(0,state.health-amount);damageFlash();navigator.vibrate?.([45,25,45]);render();
      if(!state.health){
        soloLives--;
        if(soloLives>0){state.health=state.maxHealth;soloInvulnerableUntil=performance.now()+3500;soloWorld?.requestRespawn();stopFire();render();ui.toast('SEGUNDA VIDA · CONTINÚA')}
        else{render();showGameOver(null)}
      }
    },
    win(){ui.toast('MISIÓN COMPLETADA · Continúa la partida')}
  },{seed,sensitivity:sensitivitySetting/100,scopeSensitivity:scopeSensitivitySetting/100,fireSensitivity:fireSensitivitySetting/100,moveSensitivity:moveSensitivitySetting/100,map,initialMission:soloMission,allyHealth:soloHealth,infiniteHealth});
  flashlightButton.setAttribute('aria-pressed',String(soloWorld.flashlight.visible));
  soloWorld.setWeapon(state.weapon);
  soloWorld.start();$('#melee-btn').classList.remove('hidden');$('#grenade-btn').classList.remove('hidden');startMusic();render();ui.toast(soloMission==='zombies'?'HORDA ZOMBI 1 · Sobrevive':'HORDA 1 · Explora y sobrevive');
}
function virtualProgress(kills,sectors,wave,waveKills,waveSize,waveSpawned){
  soloKills=kills;soloSector=sectors;soloWave=wave;soloWaveKills=waveKills;soloWaveSize=waveSize;soloWaveSpawned=waveSpawned;render();
}
function virtualDistance(meters,direction){
  const text=meters==null?'':` · ${direction} ${meters}m`;
  if(text!==soloNearest){soloNearest=text;render()}
}
function stopSoloRound(){
  flashlightButton.setAttribute('aria-pressed','false');
  localReviveHeld=peerReviveHeld=false;reviveStarted=reviveDisplayStart=0;reviveActor='';
  $('#mission-action').classList.add('hidden');$('#mission-progress').classList.add('hidden');
  $('#mission-hud').classList.add('hidden');$('#mission-hud').textContent='';
  clearGamePause();
  clearTimeout(reloadTimer);reloadTimer=0;reloadCompletion=null;
  stopMusic();
  soloWorld?.stop();soloWorld=null;soloShieldUntil=0;soloPowerUntil=0;updateShieldStatus();$('#melee-btn').classList.add('hidden');$('#grenade-btn').classList.add('hidden');
  ui.movement(0,0,0);
  $('#crouch-btn').setAttribute('aria-pressed','false');
  $('#game').classList.remove('solo-mode','virtual-duel','virtual-coop');
}
const missionButton=$('#mission-action');
missionButton.addEventListener('pointerdown',event=>{
  event.preventDefault();missionButton.setPointerCapture?.(event.pointerId);if(isCoop())setReviveHeld(true);else soloWorld?.setMissionInteraction(true);
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])missionButton.addEventListener(event,()=>setReviveHeld(false));
missionButton.addEventListener('click',()=>{
  // Some mobile WebViews deliver a click without a pointer sequence.
  if(!isCoop()&&!soloWorld?.missionPressed)soloWorld?.setMissionInteraction(true);
});
addEventListener('blur',()=>{soloWorld?.setMissionInteraction(false);setReviveHeld(false)});
document.addEventListener('visibilitychange',()=>{if(document.hidden)soloWorld?.setMissionInteraction(false)});
function reload(){
  const w=WEAPONS[state.weapon];if(!started||matchOver||paused||state.health<=0||reloading||state.ammo===w.mag||state.reserve===0||(role==='solo'&&soloWorld?.isMeleeActive()))return;reloading=true;
  stopAutomaticFireSound();
  soloWorld?.setReloading(true);
  setAim(false);ui.reload(true,w.reload);
  reloadStartFeedback();
  const token=++reloadToken,bar=$('#reload-progress');bar.style.setProperty('--reload-time',`${w.reload}ms`);bar.classList.remove('active');void bar.offsetWidth;bar.classList.add('active');
  clearTimeout(reloadTimer);
  reloadCompletion=()=>{if(token!==reloadToken)return;const need=w.mag-state.ammo,take=Math.min(need,state.reserve);state.ammo+=take;state.reserve-=take;reloading=false;soloWorld?.setReloading(false);ui.reload(false);bar.classList.remove('active');reloadFeedback();updateStats()};
  scheduleReload(w.reload);
}
function sendCoopHealth(){
  if(!isCoop()||role!=='host')return;
  send({type:'coop-health',players:[{id:state.id,health:state.health},...[...remotes.values()].map(p=>({id:p.id,health:p.health}))]},true);
  render();
}
function setReviveHeld(active){
  active=!!active&&isCoop()&&!paused&&!matchOver&&state.health>0;
  if(localReviveHeld===active)return;
  localReviveHeld=active;if(!active)reviveDisplayStart=0;
  if(isCoop()&&role==='guest')send({type:'coop-revive-hold',active},true);
}
function updateCoopRevive(){
  if(!isCoop()||!started||!soloWorld||matchOver)return;
  const teammate=[...remotes.values()][0],peer=soloWorld.peerPose;
  if(!teammate||!peer){$('#mission-action').classList.add('hidden');return}
  const p=soloWorld.camera.position,localFeet=p.y-soloWorld.eyeHeight;
  const nearby=Math.hypot(p.x-peer.x,p.z-peer.z,localFeet-peer.y)<=2.5;
  const canRevive=!paused&&state.health>0&&teammate.health<=0&&nearby;
  const button=$('#mission-action');button.classList.toggle('hidden',!canRevive);
  if(!canRevive)setReviveHeld(false);
  if(canRevive){
    if(localReviveHeld&&!reviveDisplayStart)reviveDisplayStart=performance.now();
    const progress=localReviveHeld?Math.min(100,(performance.now()-reviveDisplayStart)/30):0;
    button.textContent='MANTÉN PARA REVIVIR';button.style.setProperty('--fill',progress+'%');
  }
  if(role!=='host')return;
  const actor=nearby&&!paused?(state.health>0&&teammate.health<=0&&localReviveHeld?'local':state.health<=0&&teammate.health>0&&peerReviveHeld?'peer':''):'';
  if(actor!==reviveActor){reviveActor=actor;reviveStarted=actor?performance.now():0}
  if(actor&&performance.now()-reviveStarted>=3000){
    const fallen=actor==='local'?teammate:state;
    fallen.health=Math.max(1,Math.round(state.maxHealth*.5));
    reviveActor='';reviveStarted=0;peerReviveHeld=false;setReviveHeld(false);sendCoopHealth();ui.toast('COMPAÑERO REVIVIDO');
  }
}
function coopDamage(amount,targetPeer){
  if(infiniteHealth||matchOver||paused||role!=='host')return;
  const target=targetPeer?[...remotes.values()][0]:state;
  if(!target||target.health<=0)return;
  target.health=Math.max(0,target.health-amount);
  if(target===state){damageFlash();navigator.vibrate?.([45,25,45]);if(!state.health){stopFire();ui.toast('Caído · tu compañero puede revivirte')}}
  sendCoopHealth();
  if(!state.health&&![...remotes.values()].some(p=>p.health>0)){send({type:'gameover',winner:null},true);showGameOver(null)}
}
function applyCoopHealth(players){
  if(!Array.isArray(players))return;
  const before=state.health;
  for(const player of players){
    if(!Number.isFinite(player.health))continue;
    const target=player.id===state.id?state:remotes.get(player.id);
    if(target)target.health=Math.max(0,Math.min(state.maxHealth,player.health));
  }
  if(state.health<before){damageFlash();navigator.vibrate?.([45,25,45])}
  if(before>0&&!state.health){stopFire();ui.toast('Caído · tu compañero puede revivirte')}
  if(before===0&&state.health>0)ui.toast('Has vuelto al combate');
  render();
}
function handleCoopPickup(id){
  const teammate=[...remotes.values()][0];
  const supply=[...soloWorld.chunks.values()].flatMap(c=>c.supplies).find(s=>s.id===id&&s.kind==='health');
  const pose=soloWorld.peerPose;
  const accepted=!!(teammate&&teammate.health>0&&teammate.health<state.maxHealth&&supply&&pose&&Math.hypot(pose.x-supply.object.position.x,pose.z-supply.object.position.z,pose.y-supply.y)<2);
  const gained=accepted?restoreHealth(teammate):0;
  if(accepted){soloWorld.removeSupply(id);sendCoopHealth()}
  send({type:'coop-pickup-result',id,accepted,gained},true);
}
function onMessage(m,source){
  if(!m||typeof m!=='object'||typeof m.type!=='string')return;
  if(['prepare','start','rematch'].includes(m.type)&&(!validHealth(m.health)||role!=='guest'))return;
  if(['gameover','room'].includes(m.type)&&role!=='guest')return;
  if(m.type==='waitroom'&&!source.remoteId)return;
  if(m.type==='room'&&(!Array.isArray(m.users)||m.users.length>2||m.users.some(u=>!u||typeof u.id!=='string'||typeof u.name!=='string')))return;
  if(m.type==='hello'&&(typeof m.id!=='string'||!m.id||m.id===state.id||(source.remoteId&&source.remoteId!==m.id)))return;
  if(['shot','damage','eliminated'].includes(m.type)&&(!started||matchOver||m.id!==source.remoteId||!remotes.has(m.id)))return;
  if(m.type==='damage'&&(!Number.isFinite(m.health)||m.health<0||m.health>state.maxHealth))return;
  if(m.type==='shot'){
    const weapon=Object.hasOwn(WEAPONS,m.weapon)?WEAPONS[m.weapon]:null;
    if(!weapon||!Number.isFinite(m.damage)||m.damage<0||m.damage>weapon.damage*(isVirtual()?3:1)||
      (m.target!==null&&m.target!==state.id)||(m.target===null&&m.damage!==0)||paused||remotes.get(m.id).health<=0)return;
    const now=performance.now();
    if(now-(source.lastIncomingShot??-Infinity)<weapon.rate*.55)return;
    source.lastIncomingShot=now;
  }
  if(!isVirtual()&&(m.type==='virtual-pause-request'||m.type==='virtual-pause-state')){
    if(m.type==='virtual-pause-request'&&role==='host')requestGamePause(!!m.paused);
    else if(m.type==='virtual-pause-state'&&role==='guest')applyGamePause(!!m.paused);
    return;
  }
  if(isNetworkedVirtual()&&duelMessages.has(m.type)){
    if(!started||m.duelToken!==duelToken||!source.remoteId)return;
    if(m.type==='virtual-pose'){
      if(!matchOver&&Number.isSafeInteger(m.sequence)&&m.sequence>duelPoseReceived){
        duelPoseReceived=m.sequence;soloWorld?.setPeerPose(m.pose);
      }
      return;
    }
    if(m.type==='virtual-pickup'){if(!matchOver)soloWorld?.removeSupply(m.id);return}
    if(m.type==='virtual-pause-request'){if(role==='host'&&!matchOver)requestGamePause(!!m.paused);return}
    if(m.type==='virtual-pause-state'){if(role==='guest'&&!matchOver)applyGamePause(!!m.paused);return}
    if(m.type==='coop-bots'){
      if(isCoop()&&role==='guest'&&!matchOver&&Number.isSafeInteger(m.sequence)&&m.sequence>coopSnapshotReceived){
        coopSnapshotReceived=m.sequence;soloWorld?.applyBotSnapshot(m.snapshot);
      }
      return;
    }
    if(m.type==='coop-hit'){
      if(isCoop()&&role==='host'&&!paused&&!matchOver&&remotes.get(source.remoteId)?.health>0&&WEAPONS[m.weapon]&&Number.isFinite(m.damage)&&m.damage>0&&m.damage<=WEAPONS[m.weapon].damage*3)soloWorld?.applyCoopHit(m.id,m.damage);
      return;
    }
    if(m.type==='coop-health'){if(isCoop()&&role==='guest'&&!matchOver)applyCoopHealth(m.players);return}
    if(m.type==='coop-revive-hold'){
      if(isCoop()&&role==='host'&&!matchOver&&typeof m.active==='boolean')peerReviveHeld=m.active;
      return;
    }
    if(m.type==='coop-bot-shot'){
      if(isCoop()&&role==='guest'&&!matchOver)soloWorld?.receiveBotShot(m.from,m.to,m.weapon,m.hit===true);
      return;
    }
    if(m.type==='coop-pickup-request'){
      if(isCoop()&&role==='host'&&!paused&&!matchOver)handleCoopPickup(m.id);
      return;
    }
    if(m.type==='coop-pickup-result'){
      if(isCoop()&&role==='guest'){if(m.accepted){pendingSupplies.delete(m.id);soloWorld?.removeSupply(m.id);ui.toast('Vida +'+(Number.isFinite(m.gained)?m.gained:HEALTH_PICKUP))}else pendingSupplies.set(m.id,performance.now())}
      return;
    }
    if(m.type==='virtual-weapon'){
      if(!matchOver&&WEAPONS[m.weapon]&&Number.isSafeInteger(m.revision)&&m.revision>=0)soloWorld?.setPeerWeapon(m.weapon,m.revision);
      return;
    }
    if(m.type==='shot'){
      if(m.id!==source.remoteId||!WEAPONS[m.weapon]||!Number.isFinite(m.damage)||m.damage<0||m.damage>WEAPONS[m.weapon].damage*(isVirtual()?3:1))return;
      soloWorld?.peerShot(m.weapon);
      if(isCoop())return;
    }
    if((m.type==='damage'||m.type==='eliminated')&&m.id!==source.remoteId)return;
  }
  if(m.type==='request-room'&&role==='host'&&!started)updateRoomList();
  if(m.type==='duel-choice'){
    const pending=preparation;
    if(!pending?.choosing||pending.token!==m.token||pending.rivalCharacter||
       !remotes.has(source.remoteId)||!characters.some(c=>c.id===m.skin))return;
    pending.rivalCharacter=m.skin;
    displayChoices();
    loadWhenChosen(pending);
    return;
  }
  if(m.type==='prepare'&&role==='guest')prepareGame(m);
  if(m.type==='ready'&&role==='host'&&preparation?.token===m.token&&source.remoteId&&remotes.has(source.remoteId)){
    preparation.remoteReady=true;completePreparation();
  }
  if(m.type==='prepare-error'&&preparation?.token===m.token)cancelPreparation(m.message||'El rival no pudo preparar el detector');
  if(role==='host'&&['shot','damage','eliminated'].includes(m.type))send(m,true,source);
  if(m.type==='hello'){
    const isNew=!remotes.has(m.id);
    source.remoteId=m.id;remotes.set(m.id,{id:m.id,name:String(m.name||'Jugador').slice(0,16),health:Number(m.health),score:0,host:role!=='host'});
    if(isNew)source.send(playerHello(),true);showRoom();render();
  }
  if(m.type==='room'&&role==='guest'){
    const previous=new Map(remotes);
    remotes.clear();
    m.users.filter(u=>u.id!==state.id).forEach(u=>remotes.set(u.id,{health:state.maxHealth,score:0,...previous.get(u.id),...u}));
    if(!started&&!preparation&&m.users.some(u=>u.id===state.id))showWaiting();
    render();
  }
  if(m.type==='start'&&role==='guest'&&preparation?.token===m.token&&preparation.localReady)startGame(m.health,!!m.resetScores);
  if(m.type==='rematch'&&role==='guest'&&started){
    if(isNetworkedVirtual())startDuelRematch(m);else resetRound(m.health,!!m.resetScores);
  }
  if(m.type==='waitroom'){leaveRound();role==='host'?showRoom():showWaiting()}
  if(m.type==='gameover'&&started)showGameOver(m.winner);
  if(m.type==='shot'&&started&&!matchOver&&m.target===state.id){state.health=Math.max(0,state.health-(Number(m.damage)||0));ui.hit();damageFlash();navigator.vibrate?.([60,30,60]);send({type:'damage',id:state.id,health:state.health,killer:m.id},true);render();if(state.health<=0)send({type:'eliminated',id:state.id,killer:m.id},true);if(role==='host')checkWinner()}
  if(m.type==='damage'&&remotes.has(m.id)){const p=remotes.get(m.id);p.health=m.health;render();if(role==='host')checkWinner()}
  if(m.type==='eliminated'&&remotes.has(m.id)){remotes.get(m.id).health=0;render();if(role==='host')checkWinner()}
}
function updateStats(){
  ui.stats(role==='solo'||isCoop()?{...state,score:soloWave,ammo:infiniteAmmo?Infinity:state.ammo,reserve:infiniteAmmo?Infinity:state.reserve}:state);
  const label=$('#score-label');
  updateShieldStatus();
  if(label)label.textContent=role==='solo'||isCoop()?'NIVEL':'RONDAS';
}
function render(){
  updateStats();
  const unlimited=infiniteHealth&&(role==='solo'||isCoop());
  $('#life-counter').classList.toggle('hidden',role!=='solo'&&!unlimited);
  $('#life-count').textContent=unlimited?'♥ ∞':'♥ '.repeat(Math.max(0,soloLives)).trim();
  if(isCoop())soloWorld?.setTeamAlive(state.health>0,[...remotes.values()].some(peer=>peer.health>0));
  $('#grenade-count').textContent=state.grenades+'/3';$('#grenade-btn').disabled=state.grenades===0;
  const counting=role==='solo'||isCoop(),box=$('#players');
  box.classList.toggle('zombie-count',counting);
  $('#enemy-counter').classList.toggle('hidden',!counting);
  $('#enemy-label').textContent=(role==='solo'?soloMission:gameMode)==='zombies'?'ZOMBIS':'ENEMIGOS';
  if(counting){const allies=role==='solo'?soloWorld?.allies||[]:[];$('#enemy-count').textContent=Math.max(0,soloWaveSize-soloWaveKills);box.classList.toggle('hidden',!allies.length);box.innerHTML=allies.length?`<small>ALIADOS · ${allies.length}</small>${allies.map((ally,i)=>`<div>AL ${i+1} · ${ally.infiniteHealth?"∞":Math.ceil(ally.health)} HP</div>`).join('')}`:'';return}
  box.classList.remove('hidden');
  ui.players([{name:`${state.name} · ${state.score}R`,health:state.health,color:'#61f5d2'},...[...remotes.values()].map(p=>({name:`${p.name} · ${p.score||0}R`,health:p.health??state.maxHealth,color:'#ff496a'}))])
}
function checkWinner(){
  if(role!=='host'||matchOver||isCoop())return;const all=[{id:state.id,name:state.name,health:state.health},...remotes.values()],alive=all.filter(p=>p.health>0);if(alive.length>1)return;
  const winner=alive[0]?{id:alive[0].id,name:alive[0].name}:null;send({type:'gameover',winner},true);showGameOver(winner);
}
function damageFlash(){const el=$('#damage-flash');el.classList.remove('show');void el.offsetWidth;el.classList.add('show')}
// Partidas ganadas contra cada amigo, separadas por modo. Dura mientras el juego siga abierto.
const duelTallies=new Map();
function updateTally(winner){
  const box=$('#duel-tally'),rival=[...remotes.values()][0];
  box.classList.toggle('hidden',role==='solo'||isCoop()||!rival);
  if(role==='solo'||isCoop()||!rival)return;
  const key=gameMode+':'+rival.id,tally=duelTallies.get(key)||{mine:0,theirs:0};
  if(winner?.id===state.id)tally.mine++;
  else if(winner?.id===rival.id)tally.theirs++;
  duelTallies.set(key,tally);
  box.innerHTML=`<span>Tú</span><strong>${tally.mine} - ${tally.theirs}</strong><span>${ui.escape(rival.name)}</span>`;
}
function showGameOver(winner){
  if(matchOver)return;
  matchOver=true;clearGamePause();stopFire();if(isVirtual())soloWorld?.pause();
  stopMusic();
  clearTimeout(reloadTimer);reloadTimer=0;reloadCompletion=null;
  reloadToken++;reloading=false;setAim(false);ui.reload(false);$('#reload-progress').classList.remove('active');
  if(winner){
    if(winner.id===state.id){state.score++;victoryFeedback()}
    else if(remotes.has(winner.id))remotes.get(winner.id).score=(remotes.get(winner.id).score||0)+1;
  }
  render();updateTally(winner);
  $('#winner-name').textContent=isCoop()?'EQUIPO CAÍDO':role==='solo'?(winner?'MISIÓN CUMPLIDA':'OPERADOR CAÍDO'):(winner?.name||'EMPATE');
  $('#winner-message').textContent=isCoop()?'Bajas del equipo: '+soloKills+' · Nivel '+soloWave:role==='solo'?(winner?'Misión completada':'Eliminados: '+soloKills+' · Nivel '+soloWave):(winner?winner.id===state.id?'Has ganado la ronda':'Ha ganado la ronda':'Nadie sobrevivió');
  $('#host-result-actions').classList.toggle('hidden',role!=='host'&&role!=='solo');
  $('#guest-result-wait').classList.toggle('hidden',role==='host'||role==='solo');
  $('#room-return-btn').textContent=role==='solo'?'Volver al menú':'Configurar sala';
  $('#rematch-btn').textContent=role==='solo'||isCoop()?'Otra misión':'Siguiente ronda';
  $('#game-over').classList.remove('hidden');navigator.vibrate?.([80,50,80,50,140]);
}
$('#rematch-btn').onclick=()=>{
  if(role==='solo'){
    if(!matchOver)return;
    started=false;
    void prepareSoloGame();
    return;
  }
  const health=Number($('#health-range').value);
  if(isNetworkedVirtual()){
    if(remotes.size!==1||connections.length!==1){ui.toast('El rival se desconectó');return}
    const round={type:'rematch',health,resetScores:false,...networkRoundSettings(),token:makeId()};
    send(round,true);startDuelRematch(round);return;
  }
  send({type:'rematch',health,resetScores:false},true);resetRound(health,false)
};
function leaveRound(){matchOver=true;started=false;reloadToken++;reloading=false;setAim(false);ui.reload(false);$('#reload-progress').classList.remove('active');stopFire();stopSoloRound();stopDiagnostics();clearInterval(trackingTimer);resetVision();camera.stop();ui.screen('connect')}
$('#room-return-btn').onclick=()=>{if(role==='solo'){leaveRound();role='';setGameMode('ar');ui.screen('lobby');return}send({type:'waitroom'},true);leaveRound();showRoom()};
function exitVirtualDuel(){
  leaveRound();$('#back-btn').click();
}
$('#pause-exit-btn').onclick=exitVirtualDuel;
$('#duel-result-exit').onclick=exitVirtualDuel;
function readName(){state.name=$('#player-name').value.trim().slice(0,16)||state.name||makeCallsign();$('#player-name').value=state.name;savePrefs()}
function fail(e){console.error(e);setP2P(e.message||'Error de conexión');ui.toast(e.message||'Error')}

// El botón es el único punto de entrada a la actualización del juego.
const updateButton=$('#check-update'),updateDialog=$('#update-dialog');
const updateStatus=$('#update-status'),updateBar=$('#update-progress'),updateClose=$('#update-close');
const supportsUpdates=!window.ReactNativeWebView&&!location.pathname.startsWith('/ghostline-app/')&&'serviceWorker'in navigator&&isSecureContext;
let registrationTask;
function registerGame(){
  if(!registrationTask){
    registrationTask=navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
      .catch(error=>{registrationTask=null;throw error});
  }
  return registrationTask;
}
if(supportsUpdates)addEventListener('load',async()=>{
  try{
    await registerGame();
    const registration=await navigator.serviceWorker.ready;
    registration.active?.postMessage({type:'COMPLETE_OFFLINE_CACHE'});
  }catch(error){console.warn('SW:',error)}
});
function activeWorker(registration){
  const worker=registration.installing||registration.waiting||registration.active;
  if(!worker)throw new Error('No se pudo iniciar el servicio de actualización.');
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{
      worker.removeEventListener('statechange',changed);
      reject(new Error('No se pudo preparar la actualización. Vuelve a intentarlo.'));
    },30000);
    function changed(){
      if(worker.state!=='activated'&&worker.state!=='redundant')return;
      worker.removeEventListener('statechange',changed);
      clearTimeout(timeout);
      if(worker.state==='activated')resolve(worker);
      else reject(new Error('No se pudo preparar la actualización. Vuelve a intentarlo.'));
    }
    worker.addEventListener('statechange',changed);
    changed();
  });
}
function downloadUpdate(worker){
  return new Promise((resolve,reject)=>{
    const {port1,port2}=new MessageChannel();
    let timer;
    function finish(result){
      clearTimeout(timer);
      port1.close();
      if(result.error)reject(new Error(result.error));
      else resolve(result);
    }
    function resetTimeout(){
      clearTimeout(timer);
      timer=setTimeout(()=>finish({error:'La descarga tardó demasiado. Comprueba tu conexión e inténtalo otra vez.'}),60000);
    }
    port1.onmessage=({data})=>{
      if(data.type!=='progress'){finish(data);return}
      resetTimeout();
      updateBar.hidden=false;
      updateBar.value=Math.floor(100*data.done/data.total);
      updateStatus.textContent='Descargando versión '+data.version+' · '+updateBar.value+' %';
    };
    resetTimeout();
    worker.postMessage({type:'MANUAL_UPDATE',version:document.querySelector('meta[name="game-version"]').content},[port2]);
  });
}
updateClose.onclick=()=>updateDialog.close();
updateDialog.oncancel=event=>{if(updateClose.hidden)event.preventDefault()};
updateButton.onclick=async()=>{
  if(updateDialog.open||started||preparation||ui.currentScreen!=='lobby')return;
  updateClose.hidden=updateBar.hidden=true;
  updateStatus.textContent='Buscando actualizaciones…';
  updateDialog.showModal();
  try{
    if(!supportsUpdates)throw new Error('Abre el juego por HTTPS o en localhost para actualizarlo.');
    const registration=await registerGame();
    if(!registration.installing)await registration.update();
    const worker=await activeWorker(registration);
    const result=await downloadUpdate(worker);
    if(result.type==='updated'){
      updateStatus.textContent='Versión '+result.version+' lista. Reiniciando…';
      setTimeout(()=>location.reload(),700);
      return;
    }
    updateStatus.textContent='Ya tienes la última versión disponible ('+result.version+').';
  }catch(error){
    updateStatus.textContent=error instanceof TypeError?'No se pudo conectar. Revisa tu conexión a Internet.':error.message;
    updateBar.hidden=true;
  }
  updateClose.hidden=false;
};
window.ghostlineBooted=true;
$('#startup-error')?.classList.add('hidden');
