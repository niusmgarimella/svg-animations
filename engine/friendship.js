
// @include streets
function sign(y,pulse){
 const x=372;g.fillStyle='rgba(0,0,0,.3)';g.fillRect(x+4,y-18,6,50);fr(x,y-21,112,44,7,'rgba(0,0,0,.35)');
 if(pulse>0){g.strokeStyle='rgba(120,200,255,'+(.4+.4*Math.sin(pulse*8))+')';g.lineWidth=5;rr(x-4,y-27,120,50,10);g.stroke()}
 fr(x-3,y-25,112,44,7,'#0b4fb3');rr(x+1,y-21,104,36,5);g.strokeStyle='#fff';g.lineWidth=2;g.stroke();
 g.fillStyle='#fff';g.beginPath();g.moveTo(x+18,y-17);g.lineTo(x+30,y-3);g.lineTo(x+23,y-3);g.lineTo(x+23,y+11);g.lineTo(x+13,y+11);g.lineTo(x+13,y-3);g.lineTo(x+6,y-3);g.fill();
 g.font='900 17px '+FONT;g.textAlign='left';g.textBaseline='middle';g.fillText('ONE WAY',x+36,y-1);
}

/* ---------- vehicles ---------- */
// @include vehicles

/* ---------- traffic model ---------- */
const O=[['car','#2ec4b6'],['auto'],['car','#3a86ff'],['amb'],['bike','#7b2cbf'],['car','#f4a261'],['auto'],['car','#e63946'],['bike','#ff006e']];
function frameVehicles(good,s){
 const base=480-24*s, L=[];
 L.push({id:'F1',type:'bike',col:'#ff7b00',hc:'#ffd23f',x:224,y:base,k:-2,sp:24});
 L.push({id:'F2',type:'bike',col:'#3689df',hc:'#fff',x:good?224+92*(1-sm(4.5,5.5,s)):316,y:base+(good?100*sm(4.5,5.5,s):0),k:-3,sp:24});
 O.forEach((a,i)=>{const gap=105+i*135, initial=780+i*235, free=initial-95*s, queued=base+gap;
 const y=good?Math.max(-900,initial-95*s-300*sm(5.5,8,s)):queued+bk(free-queued,55);
 const delayed=!good&&free-queued<25;
 L.push({id:'q'+i,type:a[0],col:a[1],x:good?302:270,y,k:i,sp:delayed?24:95,brk:delayed,s});});
 return L.sort((a,b)=>a.y-b.y);
}
function moodOf(o,s,good){if(o.id.startsWith('F'))return good||s<10?'happy':s>=15?'worry':null;if(good)return s>5.6&&o.k===0?'happy':null;if(o.type==='amb')return s>=15?'worry':null;return s>10&&o.brk?'angry':null;}

/* ---------- audio ---------- */
// @include classic-audio
// @include sound-effects
const EV=[];[11.4,12.6,13.2,13.9,14.6,15.4,16.1,16.7,17.3,18,18.6,19.3].forEach(t=>EV.push([t,fx.honk]));[].forEach(t=>EV.push([t,fx.screech]));
EV.push([20,fx.rewind],[22.1,fx.ding],[25,fx.boom]);for(let t=25.5;t<30;t+=.5){EV.push([t,fx.kick]);EV.push([t+.25,fx.hat])}
// @include narration
VO.forEach(v=>EV.push([v[0],()=>speak(v[2])]));
function fire(a,b){if(!ok())return;for(const e of EV)if(e[0]>a&&e[0]<=b)e[1]()}
function audioTick(t){if(!ok())return;const T=AC.currentTime;ambG.gain.setTargetAtTime(t>=24.8?.05:.3,T,.2);sirG.gain.setTargetAtTime(t>=15&&t<20?.07:0,T,.1)}

/* ---------- HUD & overlays ---------- */
// @include typography
// @include classic-end-card
/* ---------- render ---------- */
function render(t){
 g.setTransform(2,0,0,2,0,0);let good=false,s=t;
 if(t>=20&&t<22)s=20-15.5*ez((t-20)/2);else if(t>=22){good=true;s=4.5+(t-22)}
 const u=good?0:sm(10,14.5,s),z=1-.45*u,cy=380+320*u-12*s,sh=0,shx=Math.sin(t*90)*sh,shy=Math.cos(t*77)*sh;
 g.fillStyle='#6d7380';g.fillRect(0,0,W,H);
 g.save();g.translate(W/2+shx,H/2+shy);g.scale(z,z);g.translate(-270,-cy);
 const top=cy-H/2/z-160,bot=cy+H/2/z+160;
 g.fillStyle='#6d7380';g.fillRect(-900,top,2400,bot-top);buildings(top,bot);road(top,bot);
 
 const L=frameVehicles(good,s);let stuck=0,amb=null;
 L.forEach(o=>{if(o.y>top-100&&o.y<bot+100)drawV(o,s);if(!good&&s>9.5&&o.brk&&o.k>=0&&o.y>-50)stuck++;if(o.type=='amb')amb=o});
 L.forEach(o=>{if(good||o.y<top||o.y>bot)return;if(s>=13&&o.k>=0&&o.brk&&o.type!='amb'&&s>=13+o.k*.3)honkArc(o)});
 const r=21/Math.sqrt(z);
 L.forEach(o=>{const m=moodOf(o,s,good);if(!m||o.y<top||o.y>bot)return;const sd=(o.k||0)%2?1:-1,t0=m=='happy'?0:(o.id=='A'?10:o.id=='W'?9.6:13.5+(o.k||0)*.25);
  bubble(o.x+(o.id==='F1'?-65:o.id==='F2'?65:sd*88),o.y-4,r,m,o.id=='W'?1:-sd,(s-t0)*3)});
 const friends=L.filter(o=>o.id.startsWith('F'));
 if(s>=5){g.save();g.strokeStyle=good?'#39e87c':'#ff4242';g.lineWidth=4;g.setLineDash([8,5]);if(good){friends.forEach(o=>{rr(o.x-23,o.y-39,46,78,14);g.stroke()})}else{rr(199,friends[0].y-42,142,84,15);g.stroke();g.setLineDash([]);g.beginPath();g.moveTo(199,friends[0].y+52);g.lineTo(341,friends[0].y+52);g.stroke()}g.restore()}
 g.restore();
 /* HUD */
 g.setTransform(2,0,0,2,0,0);
 if(t<24.6){let sc=SC[0];SC.forEach(x=>{if(t>=x[0])sc=x});if(t>=20&&t<22)sc=[0,'◀◀ REWINDING','#7aa7ff'];chip(sc[1],sc[2],16)}
 if(t>.2&&t<2.4){g.save();g.globalAlpha=sm(.2,.6,t)*(1-sm(1.9,2.4,t));fr(24,64,W-48,64,12,'rgba(0,0,0,.6)');g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';fit(STORY.text.intro,W-72,26);g.fillText(STORY.text.intro,W/2,96);g.font='700 12px system-ui,sans-serif';g.fillStyle='#bbb';g.fillText('A ROAD SAFETY SHORT',W/2,78);g.restore()}
 if(!good&&t>=10&&t<20&&s>=10){g.save();g.globalAlpha=sm(10,10.5,s);const tx='VEHICLES STUCK: '+stuck;g.font='800 15px system-ui,sans-serif';const w=g.measureText(tx).width+24;fr(W-w-16,16,w,30,15,'#c1121f');g.fillStyle='#fff';g.textAlign='right';g.textBaseline='middle';g.fillText(tx,W-28,32);
  if(amb&&amb.brk&&s>=15){const d=Math.max(0,Math.floor(s-15)),tx2='🚑 AMBULANCE DELAYED 00:'+(d<10?'0':'')+d;g.font='800 14px system-ui,sans-serif';const w2=g.measureText(tx2).width+24;g.globalAlpha=sm(15,15.4,s)*(Math.sin(t*8)>-.3?1:.6);fr(W-w2-16,54,w2,28,14,'#fff');g.fillStyle='#c1121f';g.fillText(tx2,W-28,69)}g.restore()}
// @include rewind-overlay
 if(t>=22&&t<22.45){g.fillStyle='rgba(255,255,255,'+(1-(t-22)/.45)+')';g.fillRect(0,0,W,H)}
 if(t>=22.5&&t<24.6){g.save();g.globalAlpha=sm(22.5,23,t)*(1-sm(24,24.6,t));fr(W/2-150,64,300,40,20,'rgba(18,122,58,.92)');g.fillStyle='#fff';g.font='800 17px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('✓ SAME FRIENDSHIP. BETTER BEHAVIOUR.',W/2,84);g.restore()}
 [5,10,15].forEach(b=>{const q=(t-b)/.4;if(q>0&&q<1){g.save();g.fillStyle='rgba(255,255,255,'+.45*(1-q)+')';const x=q*(W+260)-130;g.beginPath();g.moveTo(x,0);g.lineTo(x+110,0);g.lineTo(x+40,H);g.lineTo(x-70,H);g.fill();g.restore()}});
 if(false){g.fillStyle='rgba(255,60,60,'+.35*(1-(t-10.2)/.25)+')';g.fillRect(0,0,W,H)}
 g.setTransform(2,0,0,2,0,0);ending(t);subtitle(t)}

// @include classic-player
