// Activación por dispositivo: el usuario envía un código y el administrador lo aprueba.
const API_URL='https://script.google.com/macros/s/AKfycbxS4nH3fKUsGphjsH6mJJIKBpXIcQ6i58J1gaK4OXkjAyVyy3VYJeAOmhfFRKR7MOIO/exec';
const CODE_KEY='ghostline:device-code',ACTIVE_KEY='ghostline:device-activated';
const LICENSE_KEY='ghostline:signed-license',SECRET_KEY='ghostline:installation-secret';
const PUBLIC_KEY='MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA1JCtU0v6wFmidfFX7dGHF9OOYXcoTenA6uPHlFayHoy/6o+3p/Fh0NxhLZ8fy6dPEU7LEQcG648iP9xDYpWuriqd9lX0bCcjYssLdD1q+x6GcjjNkRWK7S2YBbRaqNV0UuQMGTP9MbHDhe9GaMLB6rFH5Tvik+L1Dwxfy/d8iE8u7TzL88xj2RiHKECp86OO/kWCwAYzeeJ21yfsaMiyZ5+vQWI4Iqw7FxGLVd9i938XzEG6bFpXaOzBDCDE8Ne2G1TJ74wsqIVHlS7hen/Jp45J4ORqf2g9BBu4Z+cNS+d2tuCSjLh54+nN/V8uVbgXB7OU4daB1ocOZC/6gJpsEQIDAQAB';
const $=id=>document.getElementById(id);
const gate=$('activation'),button=$('send-code'),status=$('activation-status');
const CONSENT_KEY='ghostline:license-consent',POLICY_VERSION='2026-12-30';
let session=null;
let timer=0;
let authorized=false,checking=false;

// Expo Go conserva la identidad de instalación aunque cambie el dominio del túnel.
const nativeBridge=window.ReactNativeWebView;
if(nativeBridge){
  await new Promise(resolve=>{
    const timeout=setTimeout(()=>{delete window.ghostlineRestoreInstallation;resolve()},5000);
    window.ghostlineRestoreInstallation=values=>{
      clearTimeout(timeout);
      delete window.ghostlineRestoreInstallation;
      for(const key of [CODE_KEY,SECRET_KEY,LICENSE_KEY]){
        if(typeof values?.[key]==='string')try{localStorage.setItem(key,values[key])}catch{}
      }
      resolve();
    };
    nativeBridge.postMessage(JSON.stringify({type:'ghostline-restore'}));
  });
}
const read=key=>{try{return localStorage.getItem(key)}catch{return null}};
const write=(key,value)=>{
  try{localStorage.setItem(key,value)}catch{}
  if(nativeBridge&&[CODE_KEY,SECRET_KEY,LICENSE_KEY].includes(key))nativeBridge.postMessage(JSON.stringify({type:'ghostline-save',key,value}));
};
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const fromBase64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
let secret=read(SECRET_KEY);
if(!/^[a-f0-9]{64}$/.test(secret||'')){
  secret=hex(crypto.getRandomValues(new Uint8Array(32)));
  write(SECRET_KEY,secret);
}

let code=read(CODE_KEY);
if(!/^\d{6}$/.test(code||'')){
  code=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
  write(CODE_KEY,code);
}
if(nativeBridge){write(SECRET_KEY,secret);write(CODE_KEY,code);const license=read(LICENSE_KEY);if(license!==null)write(LICENSE_KEY,license)}

function lock(locked){
  gate.hidden=!locked;
  for(const element of document.querySelectorAll('main,section.screen'))element.inert=locked;
}
async function api(action,current){
  if(!current||current!==session)throw new Error('Falta autorización');
  const response=await fetch(API_URL,{method:'POST',body:new URLSearchParams({action,code,secret}),cache:'no-store',signal:current.signal});
  if(!response.ok)throw new Error('No se pudo conectar con el servidor');
  const data=await response.json();
  if(!data.ok)throw new Error(data.error||'Error del servidor');
  return data;
}
async function validLicense(license){
  try{
    if(!crypto.subtle||typeof license?.payload!=='string'||typeof license.signature!=='string')return false;
    const encoder=new TextEncoder(),payload=JSON.parse(license.payload);
    const identity=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(secret))));
    if(payload.version!==1||payload.product!=='ghostline-colombia'||payload.code!==code||payload.installation!==identity)return false;
    const key=await crypto.subtle.importKey('spki',fromBase64(PUBLIC_KEY),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,fromBase64(license.signature),encoder.encode(license.payload));
  }catch{return false}
}
const progress=$('activation-progress');
const REQUEST_KEY='ghostline:activation-requested';
function showRequestState(pending){
  progress.hidden=!pending;
  button.textContent=pending?'Volver a solicitar':'Solicitar activación';
}
function setAuthorized(value){
  if(value){
    write(REQUEST_KEY,'');
    showRequestState(false);
  }
  authorized=value;lock(!value);
  if(!value)write(LICENSE_KEY,'');
}
async function check(){
  if(!session||checking)return;
  const current=session;
  if(!crypto.subtle){status.textContent='Para verificar tu licencia, abre el juego mediante HTTPS o localhost.';return}
  checking=true;
  try{
    const response=await api('check',current);
    const valid=response.approved&&await validLicense(response.license);
    if(current!==session)return;
    if(valid){
      clearInterval(timer);write(LICENSE_KEY,JSON.stringify(response.license));write(ACTIVE_KEY,'false');setAuthorized(true);
    }else if(response.approved===false){
      const wasAuthorized=authorized;setAuthorized(false);
      status.textContent=wasAuthorized?'Tu acceso fue desactivado. Contacta con el equipo de COLOMBIA WARFARE.':progress.hidden?'':'Si ya enviaste el mensaje, no necesitas volver a solicitar.';
    }else if(!authorized)status.textContent=response.license?'La firma de la licencia no coincide. Contacta con el equipo de COLOMBIA WARFARE.':'El servidor todavía no entrega licencias firmadas. Actualiza la implementación de Apps Script.';
  }catch(error){if(current===session&&!authorized)status.textContent=error.message||'Sin conexión. Volveremos a intentarlo.'}
  finally{if(current===session)checking=false}
}
const standalone=matchMedia('(display-mode: standalone)');
// Solo cuenta el modo de arranque, no una pestaña ampliada durante la sesión.
const launchedFullscreen=matchMedia('(display-mode: fullscreen)').matches&&
  !document.fullscreenElement&&!document.webkitFullscreenElement;
function inInstalledApp(){
  return launchedFullscreen||standalone.matches||navigator.standalone===true;
}
function updateRegistration(){
  const installed=inInstalledApp();
  $('app-registration').hidden=!installed;
  $('install-notice').hidden=installed;
}
standalone.addEventListener?.('change',updateRegistration);
addEventListener('pageshow',updateRegistration);
updateRegistration();

button.onclick=async()=>{
  if(!session||!inInstalledApp()||button.disabled||authorized)return;
  const current=session;
  const message='Hola, quiero comprar el juego Ghostline Colombia. Mi código de activación es '+code+'.';
  button.disabled=true;
  button.textContent='Solicitando activación…';
  progress.hidden=false;
  status.textContent='Registrando solicitud…';
  try{
    // Abrir el chat durante el toque para conservar el gesto del usuario.
    window.open('https://wa.me/573122284474?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
    await api('register',current);
    if(current!==session||authorized)return;
    write(REQUEST_KEY,code);
    showRequestState(true);
    status.textContent='Envía el mensaje en WhatsApp para completar la solicitud.';
    await check();
  }catch(error){
    if(current!==session||authorized)return;
    progress.hidden=true;
    button.textContent='Volver a solicitar';
    status.textContent='No se pudo registrar la solicitud. Revisa tu conexión y vuelve a intentarlo.';
  }finally{
    if(current===session)button.disabled=false;
  }
};

lock(true);

async function verify(){
  if(!$('lobby').classList.contains('active'))return;
  await check();
}
async function initialize(current){
  let license=null;
  try{license=JSON.parse(read(LICENSE_KEY)||'null')}catch{}
  const valid=await validLicense(license);
  if(current!==session)return;
  if(valid)setAuthorized(true);
  await verify();
  if(current===session&&!authorized&&!timer)timer=setInterval(check,15000);
}
function showChoice(){
  $('privacy-choice').hidden=!!session;
  $('license-actions').hidden=!session;
  $('privacy-revoke').hidden=!session;
  gate.querySelector('.activation-card').scrollTop=0;
}
function startSession(){
  if(session)return;
  session=new AbortController();
  showRequestState(read(REQUEST_KEY)===code);
  showChoice();
  initialize(session);
}
function stopSession(){
  session?.abort();
  session=null;
  clearInterval(timer);timer=0;
  checking=authorized=false;
  showRequestState(false);
  button.disabled=false;
  status.textContent='';
  lock(true);
  showChoice();
  $('privacy-status').textContent='Consultas detenidas. Para eliminar registros anteriores, contacta con el responsable desde la política.';
}
function hasConsent(){
  try{
    const record=JSON.parse(read(CONSENT_KEY));
    return record?.version===POLICY_VERSION&&record.code===code&&!!record.acceptedAt;
  }catch{return false}
}
$('privacy-accept').onclick=()=>{
  write(CONSENT_KEY,JSON.stringify({version:POLICY_VERSION,code,acceptedAt:new Date().toISOString()}));
  startSession();
};
$('privacy-decline').onclick=()=>{
  write(CONSENT_KEY,'');
  stopSession();
};
$('privacy-revoke').onclick=()=>{
  write(CONSENT_KEY,'');
  stopSession();
  $('privacy-dialog').close();
};
addEventListener('storage',event=>{
  if((event.key===CONSENT_KEY||event.key===null)&&!hasConsent())stopSession();
});
if(hasConsent())startSession();
else showChoice();
setInterval(verify,60000);
addEventListener('online',verify);
