'use strict';
const statusBox=document.getElementById('xboxLaunchStatus');
const launchButton=document.getElementById('xboxLaunchButton');
let wasPressed=false,launched=false;
function launchRobad(){if(launched)return;launched=true;window.location.assign('/?platform=xbox');}
launchButton.addEventListener('click',launchRobad);
function poll(){
  const pads=Array.from(navigator.getGamepads?navigator.getGamepads():[]);
  const pad=pads.find(item=>item&&item.connected&&(item.mapping==='standard'||/xbox/i.test(item.id||'')));
  if(pad){
    statusBox.textContent='Mando conectado: '+(pad.id||'controlador')+'. Pulsa A para iniciar Robad.';
    statusBox.classList.add('active');
    const pressed=Boolean(pad.buttons?.[0]?.pressed);
    if(pressed&&!wasPressed)launchRobad();
    wasPressed=pressed;
  }else{
    statusBox.textContent='Mando no detectado. Conecta uno o utiliza el botón INICIAR ROBAD.';
    statusBox.classList.remove('active');wasPressed=false;
  }
  if(!launched)requestAnimationFrame(poll);
}
window.addEventListener('gamepadconnected',()=>{statusBox.textContent='Mando conectado. Pulsa A para iniciar Robad.';statusBox.classList.add('active');});
window.addEventListener('gamepaddisconnected',()=>{wasPressed=false;statusBox.textContent='Mando desconectado. Puedes continuar con el botón de la pantalla.';statusBox.classList.remove('active');});
requestAnimationFrame(poll);
