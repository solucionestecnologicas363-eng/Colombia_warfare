import {cameraWidth} from './performance.js';

let permissionSequence=0;

async function requestNativePermission(){
  if(!window.ReactNativeWebView)return;
  await new Promise((resolve,reject)=>{
    const id=++permissionSequence;
    const timeout=setTimeout(()=>{delete window.ghostlineCameraPermission;reject(new Error('La solicitud de permiso tardó demasiado.'))},30000);
    window.ghostlineCameraPermission=(responseId,granted)=>{
      if(responseId!==id)return;
      clearTimeout(timeout);
      delete window.ghostlineCameraPermission;
      if(granted)resolve();
      else reject(new Error('Activa el permiso de cámara de Expo Go en los ajustes del teléfono.'));
    };
    window.ReactNativeWebView.postMessage(JSON.stringify({type:'ghostline-camera-permission',id}));
  });
}

function openStream(video){
  return new Promise((resolve,reject)=>{
    let expired=false;
    const timer=setTimeout(()=>{expired=true;reject(new Error('La cámara no respondió.'))},12000);
    navigator.mediaDevices.getUserMedia({audio:false,video}).then(stream=>{
      clearTimeout(timer);
      if(expired){stream.getTracks().forEach(track=>track.stop());return}
      resolve(stream);
    },error=>{clearTimeout(timer);reject(error)});
  });
}

async function waitForFrame(video){
  video.muted=true;
  video.autoplay=true;
  video.playsInline=true;
  video.setAttribute('webkit-playsinline','');
  // Some Android WebViews resolve play() before the first decoded frame.
  const play=video.play();
  if(play)play.catch(()=>{});
  const started=performance.now();
  while(video.readyState<2||!video.videoWidth||!video.videoHeight||video.paused){
    if(performance.now()-started>8000)throw new Error('La cámara se abrió pero no entregó imagen. Intenta de nuevo.');
    await new Promise(resolve=>setTimeout(resolve,100));
  }
}

export class Camera{
  constructor(video,preview=document.querySelector('#camera-preview')){this.video=video;this.stream=null;this.generation=0;this.preview=preview;this.previewFrame=0;this.videoFrame=false}
  get description(){
    const track=this.stream?.getVideoTracks()[0];
    if(!track)return '';
    return (track.label||'Cámara activa')+' · '+this.video.videoWidth+' × '+this.video.videoHeight;
  }
  async start(deviceId='',fallback=true){
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('Se requiere HTTPS y acceso a la cámara.');
    this.stop();
    const generation=this.generation;
    await requestNativePermission();
    if(generation!==this.generation)throw new Error('Carga de cámara cancelada');
    const native=Boolean(window.ReactNativeWebView);
    // Keep 30 fps for aiming. Reserve extra spatial detail for higher settings.
    const width=cameraWidth();
    const settings={width:{ideal:width},height:{ideal:width*9/16},frameRate:{ideal:30,max:30}};
    const options=[{...settings,facingMode:{ideal:'environment'}},{facingMode:{ideal:'environment'},width:{ideal:640},height:{ideal:480}},true];
    if(deviceId){
      const exact={deviceId:{exact:deviceId}};
      if(!fallback)options.length=0;
      options.unshift({...settings,...exact},exact);
    }
    let lastError;
    for(const constraints of options){
      try{
        const stream=await openStream(constraints);
        if(generation!==this.generation){stream.getTracks().forEach(track=>track.stop());throw new Error('Carga de cámara cancelada')}
        this.stream=stream;
        this.video.srcObject=stream;
        await waitForFrame(this.video);
        if(generation!==this.generation)throw new Error('Carga de cámara cancelada');
        if(native)this.startPreview(generation);
        return;
      }catch(error){
        lastError=error;
        if(generation!==this.generation)throw error;
        this.stream?.getTracks().forEach(track=>track.stop());this.stream=null;this.video.srcObject=null;
        if(['NotAllowedError','SecurityError'].includes(error.name))break;
      }
    }
    throw new Error(lastError?.name==='NotAllowedError'?'Permiso de cámara denegado. Actívalo en los ajustes de Expo Go.':lastError?.message||'No se pudo abrir la cámara.');
  }
  startPreview(generation){
    if(!this.preview)return;
    const ctx=this.preview.getContext('2d',{alpha:false});
    if(!ctx)return;
    let last=0,lastMediaTime=-1,previewLimit=960,drawAverage=0,slowFrames=0,fastFrames=0;
    const game=document.querySelector('#game');
    this.videoFrame=typeof this.video.requestVideoFrameCallback==='function';
    const schedule=()=>{this.previewFrame=this.videoFrame?this.video.requestVideoFrameCallback(draw):requestAnimationFrame(draw)};
    const draw=time=>{
      if(generation!==this.generation||!this.stream)return;
      if(time-last>=30&&this.video.readyState>=2&&this.video.currentTime!==lastMediaTime&&game?.classList.contains('active')&&!game.classList.contains('virtual-paused')){
        last=time;
        lastMediaTime=this.video.currentTime;
        const scale=Math.min(1,previewLimit/Math.max(this.video.videoWidth,this.video.videoHeight));
        const width=Math.round(this.video.videoWidth*scale),height=Math.round(this.video.videoHeight*scale);
        if(width&&height){
          if(this.preview.width!==width||this.preview.height!==height){this.preview.width=width;this.preview.height=height}
          try{
            const start=performance.now();
            ctx.drawImage(this.video,0,0,width,height);
            if(!this.preview.classList.contains('active'))this.preview.classList.add('active');
            drawAverage+=(performance.now()-start-drawAverage)*.15;
            if(drawAverage>7){slowFrames++;fastFrames=0;if(slowFrames>=24){previewLimit=Math.max(720,previewLimit-120);slowFrames=0}}
            else if(drawAverage<3){fastFrames++;slowFrames=0;if(fastFrames>=150){previewLimit=Math.min(960,previewLimit+120);fastFrames=0}}
            else{slowFrames=0;fastFrames=0}
          }catch{}
        }
      }
      schedule();
    };
    schedule();
  }
  stop(){this.generation++;if(this.videoFrame)this.video.cancelVideoFrameCallback?.(this.previewFrame);else cancelAnimationFrame(this.previewFrame);this.preview?.classList.remove('active');this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;this.video.srcObject=null}
}
