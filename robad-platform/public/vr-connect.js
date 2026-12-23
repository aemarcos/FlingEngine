'use strict';
const statusBox=document.getElementById('vrStatus');
const loginButton=document.getElementById('vrLoginButton');
const startButton=document.getElementById('vrStartButton');
const stopButton=document.getElementById('vrStopButton');
let token=localStorage.getItem('aemarcos_token')||'';
let xrSession=null,xrReferenceSpace=null,vrSocket=null,initialHeadOrientation=null,lastSendAt=0,isEnding=false;
function status(message){if(statusBox)statusBox.textContent=String(message||'');}
function clamp(value,min,max){return Math.max(min,Math.min(max,value));}
function multiplyQuaternion(a,b){return{
x:a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,
y:a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,
z:a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w,
w:a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z
};}
function relativeQuaternion(current,reference){return multiplyQuaternion({x:-reference.x,y:-reference.y,z:-reference.z,w:reference.w},current);}
function quaternionToEuler(q){
const sinr=2*(q.w*q.x+q.y*q.z),cosr=1-2*(q.x*q.x+q.y*q.y);
const sinp=2*(q.w*q.y-q.z*q.x),siny=2*(q.w*q.z+q.x*q.y),cosy=1-2*(q.y*q.y+q.z*q.z);
return{x:clamp(Math.atan2(sinr,cosr),-Math.PI,Math.PI),y:clamp(Math.asin(clamp(sinp,-1,1)),-Math.PI,Math.PI),z:clamp(Math.atan2(siny,cosy),-Math.PI,Math.PI)};
}
async function validateToken(){
if(!token)return false;
try{
const response=await fetch('/api/me',{headers:{Authorization:'Bearer '+token},credentials:'same-origin',cache:'no-store'});
if(!response.ok)throw new Error('La sesión ha caducado.');
const data=await response.json();status('Sesión Robad activa: '+(data.user?.username||'usuario')+'.');startButton.disabled=false;return true;
}catch(error){token='';localStorage.removeItem('aemarcos_token');status(error.message||'Inicia sesión con tu cuenta Robad.');startButton.disabled=true;return false;}
}
loginButton.addEventListener('click',async()=>{
loginButton.disabled=true;
try{
const response=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({username:document.getElementById('vrUsername').value.trim(),password:document.getElementById('vrPassword').value})});
const data=await response.json().catch(()=>({}));if(!response.ok||!data.token)throw new Error(data.error||'No se pudo iniciar sesión.');
token=data.token;localStorage.setItem('aemarcos_token',token);document.getElementById('vrPassword').value='';await validateToken();
}catch(error){status(error.message);}finally{loginButton.disabled=false;}
});
function connectCompanionSocket(){
const gameId=document.getElementById('vrGameId').value.trim()||'classic-baseplate';
if(!window.io||!token)throw new Error('Falta la sesión de Robad o Socket.IO.');
if(vrSocket)vrSocket.disconnect();
vrSocket=window.io(window.location.origin,{autoConnect:true,reconnection:true,reconnectionAttempts:Infinity,reconnectionDelay:900,timeout:7000,auth:{token,gameId,vrCompanion:true}});
vrSocket.on('connect',()=>status('Visor conectado al servidor. Abre el mismo juego en Robad.'));
vrSocket.on('connect_error',error=>status('No se pudo enlazar con Robad: '+error.message));
vrSocket.on('vr:status',data=>status(data?.message||'Seguimiento conectado.'));
vrSocket.on('vr:error',data=>status(data?.message||'RobService rechazó la conexión VR.'));
}
function getSourcePose(frame,source){
if(source.hand&&typeof source.hand.get==='function'){
const wrist=source.hand.get('wrist');
if(wrist){const wristPose=frame.getJointPose?frame.getJointPose(wrist,xrReferenceSpace):null;if(wristPose)return wristPose;}
}
const space=source.gripSpace||source.targetRaySpace;return space?frame.getPose(space,xrReferenceSpace):null;
}
function armFromHand(hand,head,side){
const sign=side==='left'?-1:1,shoulderX=head.x+sign*.19,shoulderY=head.y-.34,shoulderZ=head.z+.02;
const dx=hand.x-shoulderX,dy=hand.y-shoulderY,dz=hand.z-shoulderZ,horizontal=Math.max(.08,Math.hypot(dx,dz));
return{upper:{x:clamp(-Math.atan2(dy,horizontal),-1.9,1.9),y:clamp(Math.atan2(dx,-dz),-1.55,1.55),z:0},lower:{x:clamp(.18+Math.max(0,-dy)*.55+Math.max(0,.42-horizontal)*.7,0,1.45),y:0,z:sign*.035}};
}
function sendFrame(time,frame){
if(!xrSession||!frame||isEnding)return;
const viewerPose=frame.getViewerPose(xrReferenceSpace);
if(viewerPose){
const transform=viewerPose.transform,headPosition=transform.position,orientation=transform.orientation;
if(!initialHeadOrientation)initialHeadOrientation={x:orientation.x,y:orientation.y,z:orientation.z,w:orientation.w};
const head=quaternionToEuler(relativeQuaternion(orientation,initialHeadOrientation));
let leftPose=null,rightPose=null;
for(const source of Array.from(xrSession.inputSources||[])){const pose=getSourcePose(frame,source);if(!pose)continue;if(source.handedness==='left')leftPose=pose;if(source.handedness==='right')rightPose=pose;}
if(leftPose&&rightPose&&vrSocket?.connected){
const left=armFromHand(leftPose.transform.position,headPosition,'left'),right=armFromHand(rightPose.transform.position,headPosition,'right');
const joints={head,torso:{x:head.x*.22,y:head.y*.2,z:head.z*.2},leftArm:left.upper,leftLowerArm:left.lower,leftHand:quaternionToEuler(relativeQuaternion(leftPose.transform.orientation,orientation)),rightArm:right.upper,rightLowerArm:right.lower,rightHand:quaternionToEuler(relativeQuaternion(rightPose.transform.orientation,orientation))};
if(time-lastSendAt>=50){lastSendAt=time;vrSocket.emit('vr:skeleton',{joints});}
}
}
xrSession.requestAnimationFrame(sendFrame);
}
async function stopTracking(){
isEnding=true;
if(xrSession){const session=xrSession;xrSession=null;try{await session.end();}catch{}}
if(vrSocket){vrSocket.disconnect();vrSocket=null;}
xrReferenceSpace=null;initialHeadOrientation=null;stopButton.disabled=true;startButton.disabled=!token;isEnding=false;
status('Seguimiento detenido. Tu avatar vuelve a las animaciones normales de Robad.');
}
startButton.addEventListener('click',async()=>{
if(!token){status('Primero inicia sesión en tu cuenta Robad.');return;}
if(!window.isSecureContext||!navigator.xr){status('WebXR no está disponible aquí. Abre esta página en el navegador del visor mediante HTTPS.');return;}
startButton.disabled=true;
try{
xrSession=await navigator.xr.requestSession('immersive-vr',{requiredFeatures:['local-floor'],optionalFeatures:['hand-tracking']});
isEnding=false;xrSession.addEventListener('end',()=>{if(!isEnding)stopTracking();},{once:true});
xrReferenceSpace=await xrSession.requestReferenceSpace('local-floor');connectCompanionSocket();stopButton.disabled=false;
status('VR activo. Mantén visibles ambos mandos o manos y entra al mismo GamesID en Robad.');
xrSession.requestAnimationFrame(sendFrame);
}catch(error){xrSession=null;startButton.disabled=!token;stopButton.disabled=true;status('No se pudo iniciar WebXR: '+(error.message||'el visor no admitió esta sesión.'));}
});
stopButton.addEventListener('click',stopTracking);
window.addEventListener('pagehide',()=>{isEnding=true;try{xrSession?.end();}catch{}try{vrSocket?.disconnect();}catch{}});
if(!window.isSecureContext)status('Necesitas HTTPS para iniciar una sesión VR inmersiva.');
else if(!navigator.xr)status('WebXR no está disponible. Abre esta página en el navegador del visor.');
validateToken();
