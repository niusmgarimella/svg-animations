/* ---------- controls ---------- */
let t=0,prev=0,playing=false,last=performance.now(),drag=false;
const $=id=>document.getElementById(id),pp=$('pp'),seek=$('seek'),tm=$('tm'),snd=$('snd');
const fmt=x=>'0:'+(Math.floor(x)<10?'0':'')+Math.floor(x);
function cancelSpeech(){if('speechSynthesis' in window)speechSynthesis.cancel()}
function unlock(){initAudio();if(AC&&AC.state=='suspended'&&playing)AC.resume();$('hint').style.display='none'}
addEventListener('pointerdown',unlock);addEventListener('keydown',unlock);
function play(){playing=true;unlock();if(t>=DURATION){t=0;prev=0}last=performance.now();if(AC)AC.resume();if('speechSynthesis' in window)speechSynthesis.resume();pp.textContent='⏸ Pause'}
function pause(){playing=false;if(AC)AC.suspend();if('speechSynthesis' in window)speechSynthesis.pause();pp.textContent='▶ Play'}
pp.onclick=()=>playing?pause():play();
$('rp').onclick=()=>{unlock();cancelSpeech();t=0;prev=0;playing=true;last=performance.now();if(AC)AC.resume();pp.textContent='⏸ Pause'};
snd.onclick=()=>{unlock();muted=!muted;if(master)master.gain.value=muted?0:.9;if(muted)cancelSpeech();snd.textContent=muted?'🔇 Sound off':'🔊 Sound on'};
seek.oninput=()=>{drag=true;cancelSpeech();t=seek.value/100;prev=t;render(t);upd()};seek.onchange=()=>{drag=false};
addEventListener('keydown',e=>{if(e.code=='Space'&&e.target.tagName!='BUTTON'){e.preventDefault();playing?pause():play()}});
function upd(){if(!drag)seek.value=Math.round(t*100);tm.textContent=fmt(t)+' / '+fmt(DURATION)}
function loop(now){const dt=Math.min(.1,(now-last)/1000);last=now;
 if(playing){prev=t;t=Math.min(DURATION,t+dt);fire(prev,t);if(t>=DURATION){playing=false;pp.textContent='▶ Play'}}
 render(t);upd();audioTick(t);requestAnimationFrame(loop)}
if('speechSynthesis' in window)speechSynthesis.getVoices();requestAnimationFrame(loop);
