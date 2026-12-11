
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
[['car','#3a86ff',120,110],['auto',0,290,125],['bike','#ff7b00',450,140],['car','#2ec4b6',600,155],['auto',0,800,180]].forEach((a,i)=>O.push({id:'a'+i,type:a[0],col:a[1],y0:a[2],v:a[3],only:'bad',x:a[0]=='bike'?270:265,k:-1,hc:'#fff'}));
O.push({id:'A',type:'car',col:'#e63946',y0:900,v:60,ys:330,x:263,k:0});
[['auto'],['amb'],['bike','#7b2cbf'],['car','#3a86ff'],['auto'],['bike','#ff006e'],['car','#2ec4b6'],['auto'],['car','#f4a261']].forEach((a,i)=>{const k=i+1;O.push({id:'q'+k,type:a[0],col:a[1],y0:900+220*k,v:60,ys:330+125*k,x:a[0]=='bike'?272:265+(R(k)*8-4),k,hc:'#e63946'})});
O.push({id:'g1',type:'auto',y0:0,g:380,only:'good',x:265,k:-1},{id:'g2',type:'car',col:'#8338ec',g:190,only:'good',x:265,k:-1},{id:'gb',type:'bike',col:'#ff7b00',y0:1010,v:60,only:'good',x:270,k:-2,hc:'#ffd23f'});
function vy(o,s,good){if(good){if(o.g!=null)return o.g-110*(s-4.5);return s<=4.5?o.y0-o.v*s:o.y0-o.v*4.5-110*(s-4.5)}
 const f=o.y0-o.v*s;return o.ys!=null?o.ys+bk(f-o.ys,60):f}
function bikeY(s){return 245-bk(245-(-160+81*(s-5)),50)}
function frameVehicles(good,s){const L=[];
 for(const o of O){if(o.only=='bad'&&good)continue;if(o.only=='good'&&!good)continue;
  const y=vy(o,s,good),sp=(vy(o,s-.05,good)-y)/.05,fr=good?60:(o.v||110);
  L.push({...o,y,sp,brk:sp<fr*.55&&!(good)||false,s})}
 if(!good&&s>=4.6){const y=bikeY(s),sp=(bikeY(s-.05)-y)/.05;L.push({id:'W',type:'bike',col:'#ff7b00',hc:'#ffd23f',x:270+28*sm(8,10,s),y,down:1,sp:-sp,brk:Math.abs(sp)<40,k:-3,s})}
 L.sort((a,b)=>a.y-b.y);return L}
function moodOf(o,s,good){
 if(good){if(s>5.6&&(o.id=='A'||o.id=='gb'))return'happy';return null}
 if(o.id=='A')return s<10?null:s<13?'shock':'angry';
 if(o.id=='W')return s<9.6?null:s<16?'shock':'worry';
 if(o.type=='amb')return s>=13?'worry':null;
 if(o.k>0&&Math.abs(o.sp)<8&&s>13.5+o.k*.25)return'angry';return null}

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
 const u=good?0:sm(10,14.5,s),z=1-.45*u,cy=480+320*u,sh=(!good&&s>10.2)?6*Math.exp(-(s-10.2)*7):0,shx=Math.sin(t*90)*sh,shy=Math.cos(t*77)*sh;
 g.fillStyle='#6d7380';g.fillRect(0,0,W,H);
 g.save();g.translate(W/2+shx,H/2+shy);g.scale(z,z);g.translate(-270,-cy);
 const top=cy-H/2/z-160,bot=cy+H/2/z+160;
 g.fillStyle='#6d7380';g.fillRect(-900,top,2400,bot-top);buildings(top,bot);road(top,bot);
 [150,680,1250,1800].forEach(y=>{if(y>top-40&&y<bot+40)sign(y,(y==680&&t<5)?t:0)});
 const L=frameVehicles(good,s);let stuck=0,amb=null;
 L.forEach(o=>{if(o.y>top-100&&o.y<bot+100)drawV(o,s);if(!good&&s>9.5&&Math.abs(o.sp)<10&&o.id!='W'&&o.y>-50)stuck++;if(o.type=='amb')amb=o});
 L.forEach(o=>{if(good||o.y<top||o.y>bot)return;if(s>=13&&o.k>=0&&Math.abs(o.sp)<8&&o.type!='amb'&&s>=13+o.k*.3)honkArc(o)});
 const r=21/Math.sqrt(z);
 L.forEach(o=>{const m=moodOf(o,s,good);if(!m||o.y<top||o.y>bot)return;const sd=(o.k||0)%2?1:-1,t0=m=='happy'?5.6:(o.id=='A'?10:o.id=='W'?9.6:13.5+(o.k||0)*.25);
  bubble(o.x+(o.id=='W'?-1:sd)*-0+(o.id=='W'?-74:sd*88),o.y-4,r,m,o.id=='W'?1:-sd,(s-t0)*3)});
 const W_=L.find(o=>o.id=='W');
 if(!good&&W_&&s<20){const pl=.6+.4*Math.sin(t*10),bob=Math.sin(t*8)*9,ay=W_.y-130+bob;g.save();g.globalAlpha=sm(4.8,5.4,s)*pl;g.translate(W_.x,ay);g.fillStyle='#ff2020';g.shadowColor='#ff0000';g.shadowBlur=18;
  g.beginPath();g.moveTo(-26,-28);g.lineTo(26,-28);g.lineTo(26,2);g.lineTo(46,2);g.lineTo(0,50);g.lineTo(-46,2);g.lineTo(-26,2);g.closePath();g.fill();g.shadowBlur=0;fr(-62,58,124,26,13,'#b00000');g.fillStyle='#fff';g.font='900 15px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('WRONG WAY',0,72);g.restore()}
 const GB=L.find(o=>o.id=='gb');
 if(good&&GB&&t>22.3){const pl=.7+.3*Math.sin(t*10),bob=-Math.abs(Math.sin(t*6))*12,ay=GB.y-100+bob;g.save();g.globalAlpha=sm(22.3,22.8,t)*pl;g.translate(GB.x,ay);g.fillStyle='#2bd96b';g.shadowColor='#00ff80';g.shadowBlur=18;
  g.beginPath();g.moveTo(-26,28);g.lineTo(26,28);g.lineTo(26,-2);g.lineTo(46,-2);g.lineTo(0,-50);g.lineTo(-46,-2);g.lineTo(-26,-2);g.closePath();g.fill();g.shadowBlur=0;fr(-56,-86,112,26,13,'#127a3a');g.fillStyle='#fff';g.font='900 15px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('RIGHT WAY',0,-72);g.restore()}
 g.restore();
 /* HUD */
 g.setTransform(2,0,0,2,0,0);
 if(t<24.6){let sc=SC[0];SC.forEach(x=>{if(t>=x[0])sc=x});if(t>=20&&t<22)sc=[0,'◀◀ REWINDING','#7aa7ff'];chip(sc[1],sc[2],16)}
 if(t>.2&&t<2.4){g.save();g.globalAlpha=sm(.2,.6,t)*(1-sm(1.9,2.4,t));fr(24,64,W-48,64,12,'rgba(0,0,0,.6)');g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';fit(STORY.text.intro,W-72,26);g.fillText(STORY.text.intro,W/2,96);g.font='700 12px system-ui,sans-serif';g.fillStyle='#bbb';g.fillText('A ROAD SAFETY SHORT',W/2,78);g.restore()}
 if(!good&&t>=10&&t<20&&s>=10){g.save();g.globalAlpha=sm(10,10.5,s);const tx='VEHICLES STUCK: '+stuck;g.font='800 15px system-ui,sans-serif';const w=g.measureText(tx).width+24;fr(W-w-16,16,w,30,15,'#c1121f');g.fillStyle='#fff';g.textAlign='right';g.textBaseline='middle';g.fillText(tx,W-28,32);
  if(amb&&s>=12.6){const d=Math.max(0,Math.floor(s-12.6)),tx2='🚑 AMBULANCE DELAYED 00:'+(d<10?'0':'')+d;g.font='800 14px system-ui,sans-serif';const w2=g.measureText(tx2).width+24;g.globalAlpha=sm(12.6,13,s)*(Math.sin(t*8)>-.3?1:.6);fr(W-w2-16,54,w2,28,14,'#fff');g.fillStyle='#c1121f';g.fillText(tx2,W-28,69)}g.restore()}
// @include rewind-overlay
 if(t>=22&&t<22.45){g.fillStyle='rgba(255,255,255,'+(1-(t-22)/.45)+')';g.fillRect(0,0,W,H)}
 if(t>=22.5&&t<24.6){g.save();g.globalAlpha=sm(22.5,23,t)*(1-sm(24,24.6,t));fr(W/2-150,64,300,40,20,'rgba(18,122,58,.92)');g.fillStyle='#fff';g.font='800 17px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('✓ SAME STREET. RIGHT DIRECTION.',W/2,84);g.restore()}
 [5,10,15].forEach(b=>{const q=(t-b)/.4;if(q>0&&q<1){g.save();g.fillStyle='rgba(255,255,255,'+.45*(1-q)+')';const x=q*(W+260)-130;g.beginPath();g.moveTo(x,0);g.lineTo(x+110,0);g.lineTo(x+40,H);g.lineTo(x-70,H);g.fill();g.restore()}});
 if(t>10.2&&t<10.45){g.fillStyle='rgba(255,60,60,'+.35*(1-(t-10.2)/.25)+')';g.fillRect(0,0,W,H)}
 g.setTransform(2,0,0,2,0,0);ending(t);subtitle(t)}

// @include classic-player
