let AC=null,master,ambG,sirG,muted=false,nb;
function initAudio(){if(AC)return;try{AC=new(window.AudioContext||window.webkitAudioContext)()}catch(e){return}
 master=AC.createGain();master.gain.value=muted?0:.9;master.connect(AC.destination);
 nb=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate);const d=nb.getChannelData(0);let l=0;for(let i=0;i<d.length;i++){l=(l+.02*(Math.random()*2-1))/1.02;d[i]=l*3.5}
 const n=AC.createBufferSource();n.buffer=nb;n.loop=true;const lp=AC.createBiquadFilter();lp.type='lowpass';lp.frequency.value=500;ambG=AC.createGain();ambG.gain.value=.3;n.connect(lp).connect(ambG).connect(master);n.start();
 const e=AC.createOscillator();e.type='sawtooth';e.frequency.value=52;const ef=AC.createBiquadFilter();ef.type='lowpass';ef.frequency.value=180;const eg=AC.createGain();eg.gain.value=.05;e.connect(ef).connect(eg).connect(master);e.start();
 const so=AC.createOscillator();so.type='triangle';so.frequency.value=900;const lf=AC.createOscillator();lf.frequency.value=1.1;const ld=AC.createGain();ld.gain.value=280;lf.connect(ld).connect(so.frequency);sirG=AC.createGain();sirG.gain.value=0;so.connect(sirG).connect(master);so.start();lf.start()}
