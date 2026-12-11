
// @include streets
function sign(y,pulse){
 const x=372;g.fillStyle='rgba(0,0,0,.3)';g.fillRect(x+4,y-18,6,50);fr(x,y-21,112,44,7,'rgba(0,0,0,.35)');
 if(pulse>0){g.strokeStyle='rgba(120,200,255,'+(.4+.4*Math.sin(pulse*8))+')';g.lineWidth=5;rr(x-4,y-27,120,50,10);g.stroke()}
 fr(x-3,y-25,112,44,7,'#0b4fb3');rr(x+1,y-21,104,36,5);g.strokeStyle='#fff';g.lineWidth=2;g.stroke();
 g.fillStyle='#fff';g.beginPath();g.moveTo(x+18,y-17);g.lineTo(x+30,y-3);g.lineTo(x+23,y-3);g.lineTo(x+23,y+11);g.lineTo(x+13,y+11);g.lineTo(x+13,y-3);g.lineTo(x+6,y-3);g.fill();
 g.font='900 17px '+FONT;g.textAlign='left';g.textBaseline='middle';g.fillText('ONE WAY',x+36,y-1);
}

// @include vehicles
/* ---------- traffic model ---------- */
const O=[];
function junction(){
 g.fillStyle='#8a8f98';g.fillRect(-900,0,2400,1800);buildings(-500,1900);
 g.fillStyle='#414650';g.fillRect(165,0,210,1900);g.fillRect(-900,205,2400,190);
 g.strokeStyle='#eee';g.lineWidth=3;g.setLineDash([18,16]);g.beginPath();g.moveTo(270,400);g.lineTo(270,1900);g.stroke();g.setLineDash([]);
 g.fillStyle='#eee';g.fillRect(275,402,96,5);
 for(let y=520;y<1900;y+=240){g.strokeStyle='#e8e8e8';g.lineWidth=5;g.beginPath();g.moveTo(320,y+35);g.lineTo(320,y-25);g.lineTo(307,y-10);g.moveTo(320,y-25);g.lineTo(333,y-10);g.stroke();g.strokeStyle='#53d98a';g.beginPath();g.moveTo(215,y+35);g.lineTo(215,y);g.quadraticCurveTo(215,y-20,195,y-20);g.lineTo(183,y-20);g.lineTo(194,y-30);g.moveTo(183,y-20);g.lineTo(194,y-10);g.stroke()}
 fr(382,400,30,76,8,'#20232b');dot(397,416,9,'#ff3636');dot(397,438,9,'#555');dot(397,460,9,'#555');fr(28,420,125,44,7,'#137744');g.fillStyle='#fff';g.font='900 17px system-ui';g.textAlign='center';g.fillText('FREE LEFT',90,447);
}
function turn(y){if(y>=345)return {x:215,y,ang:0};if(y>=275){let a=(345-y)/70*Math.PI/2;return{x:145+70*Math.cos(a),y:345-70*Math.sin(a),ang:-a}}return{x:145-(275-y),y:275,ang:-Math.PI/2}}
function frameVehicles(good,s){let L=[];let bike={id:'W',type:'bike',col:'#ff7b00',hc:'#ffd23f',x:good?320:215,y:Math.max(good?585:448,900-105*Math.max(0,s-3)),brk:s>7,k:0};if(s>=3)L.push(bike);
 for(let i=0;i<7;i++){let y=650+i*150-85*s;let stop=525+i*120;if(!good&&s>=5)y=Math.max(stop,650+i*150-85*s);let q=turn(y);L.push({...q,id:'l'+i,type:i==3?'amb':i%3==1?'auto':i%3==2?'bike':'car',col:['#3a86ff','#2ec4b6','#8338ec'][i%3],brk:!good&&s>=5&&y===stop,k:i+1})}
 for(let i=0;i<5;i++)L.push({x:320,y:Math.max(465+i*120+(good&&i>0?75:0),760+i*180-100*s),type:i%2?'auto':'car',col:'#3a86ff',brk:true,k:-1});return L}
function moodOf(o,s,good){return good?null:o.id=='W'&&s>15?'worry':o.k>0&&o.brk&&s>10?'angry':null}
/* ---------- audio ---------- */
// @include classic-audio
// @include sound-effects
const EV=[];[11.4,12.6,13.2,13.9,14.6,15.4,16.1,16.7,17.3,18,18.6,19.3].forEach(t=>EV.push([t,fx.honk]));[9,9.9,10.8,11.9,12.9].forEach(t=>EV.push([t,fx.screech]));
EV.push([10.2,fx.thud],[20,fx.rewind],[22.1,fx.ding],[25,fx.boom]);for(let t=25.5;t<30;t+=.5){EV.push([t,fx.kick]);EV.push([t+.25,fx.hat])}
// @include narration
VO.forEach(v=>EV.push([v[0],()=>speak(v[2])]));
function fire(a,b){if(!ok())return;for(const e of EV)if(e[0]>a&&e[0]<=b)e[1]()}
function audioTick(t){if(!ok())return;const T=AC.currentTime;ambG.gain.setTargetAtTime(t>=24.8?.05:.3,T,.2);sirG.gain.setTargetAtTime(t>=12&&t<20?.07:0,T,.1)}

/* ---------- HUD & overlays ---------- */
// @include typography
// @include classic-end-card
/* ---------- render ---------- */
function render(t){
 g.setTransform(2,0,0,2,0,0);let good=false,s=t;
 if(t>=20&&t<22)s=20-15.5*ez((t-20)/2);else if(t>=22){good=true;s=4.5+(t-22)}
 const u=good?0:sm(10,14.5,s),z=1-.35*u,cy=480+180*u,sh=(!good&&s>10.2)?6*Math.exp(-(s-10.2)*7):0,shx=Math.sin(t*90)*sh,shy=Math.cos(t*77)*sh;
 g.fillStyle='#6d7380';g.fillRect(0,0,W,H);
 g.save();g.translate(W/2+shx,H/2+shy);g.scale(z,z);g.translate(-270,-cy);
 junction();const L=frameVehicles(good,s);let stuck=0,amb=null;
 L.forEach(o=>{drawV(o,s);if(o.k>0&&o.brk)stuck++;if(o.type=='amb')amb=o});
 L.forEach(o=>{if(!good&&o.k>0&&o.brk&&s>10){honkArc(o,s);if(s>13)bubble(o.x-65,o.y,19,o.type=='amb'?'worry':'angry',1,1)}});
 const rider=L.find(o=>o.id=='W');if(rider&&s>5){g.strokeStyle=good?'#38e878':'#ff3333';g.lineWidth=5;g.beginPath();g.arc(rider.x,rider.y,42+4*Math.sin(t*8),0,TAU);g.stroke();fr(rider.x-65,rider.y-83,130,26,8,good?'#137744':'#b71929');g.fillStyle='#fff';g.font='900 14px system-ui';g.textAlign='center';g.fillText(good?'CORRECT LANE':'BLOCKING LEFT',rider.x,rider.y-65)}
 g.restore();
 /* HUD */
 g.setTransform(2,0,0,2,0,0);
 if(t<24.6){let sc=SC[0];SC.forEach(x=>{if(t>=x[0])sc=x});if(t>=20&&t<22)sc=[0,'◀◀ REWINDING','#7aa7ff'];chip(sc[1],sc[2],16)}
 if(t>.2&&t<2.4){g.save();g.globalAlpha=sm(.2,.6,t)*(1-sm(1.9,2.4,t));fr(24,64,W-48,64,12,'rgba(0,0,0,.6)');g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';fit(STORY.text.intro,W-72,26);g.fillText(STORY.text.intro,W/2,96);g.font='700 12px system-ui,sans-serif';g.fillStyle='#bbb';g.fillText('A ROAD SAFETY SHORT',W/2,78);g.restore()}
 if(!good&&t>=10&&t<20&&s>=10){g.save();g.globalAlpha=sm(10,10.5,s);const tx='VEHICLES STUCK: '+stuck;g.font='800 15px system-ui,sans-serif';const w=g.measureText(tx).width+24;fr(W-w-16,16,w,30,15,'#c1121f');g.fillStyle='#fff';g.textAlign='right';g.textBaseline='middle';g.fillText(tx,W-28,32);
  if(amb&&s>=12.6){const d=Math.max(0,Math.floor(s-12.6)),tx2='🚑 AMBULANCE DELAYED 00:'+(d<10?'0':'')+d;g.font='800 14px system-ui,sans-serif';const w2=g.measureText(tx2).width+24;g.globalAlpha=sm(12.6,13,s)*(Math.sin(t*8)>-.3?1:.6);fr(W-w2-16,54,w2,28,14,'#fff');g.fillStyle='#c1121f';g.fillText(tx2,W-28,69)}g.restore()}
// @include rewind-overlay
 if(t>=22&&t<22.45){g.fillStyle='rgba(255,255,255,'+(1-(t-22)/.45)+')';g.fillRect(0,0,W,H)}
 if(t>=22.5&&t<24.6){g.save();g.globalAlpha=sm(22.5,23,t)*(1-sm(24,24.6,t));fr(W/2-150,64,300,40,20,'rgba(18,122,58,.92)');g.fillStyle='#fff';g.font='800 17px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('✓ SAME JUNCTION. BETTER DECISION.',W/2,84);g.restore()}
 [5,10,15].forEach(b=>{const q=(t-b)/.4;if(q>0&&q<1){g.save();g.fillStyle='rgba(255,255,255,'+.45*(1-q)+')';const x=q*(W+260)-130;g.beginPath();g.moveTo(x,0);g.lineTo(x+110,0);g.lineTo(x+40,H);g.lineTo(x-70,H);g.fill();g.restore()}});
 if(t>10.2&&t<10.45){g.fillStyle='rgba(255,60,60,'+.35*(1-(t-10.2)/.25)+')';g.fillRect(0,0,W,H)}
 g.setTransform(2,0,0,2,0,0);ending(t);subtitle(t)}

// @include classic-player
