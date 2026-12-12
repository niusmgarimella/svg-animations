const cv=document.getElementById('c'),g=cv.getContext('2d');
const W=typeof WORLD_WIDTH==='number'?WORLD_WIDTH:540,H=typeof WORLD_HEIGHT==='number'?WORLD_HEIGHT:960,TAU=Math.PI*2;
const cl=(x,a,b)=>Math.max(a,Math.min(b,x)),sm=(a,b,x)=>{x=cl((x-a)/(b-a),0,1);return x*x*(3-2*x)};
const ez=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
const R=i=>{const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x)};
const bk=(p,D)=>p>D?p:D*Math.exp((p-D)/D);
const FONT='Impact,"Arial Black",system-ui,sans-serif';
function rr(x,y,w,h,r,ctx=g){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function fr(x,y,w,h,r,c,ctx=g){rr(x,y,w,h,r,ctx);ctx.fillStyle=c;ctx.fill()}
function dot(x,y,r,c){g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=c;g.fill()}
const PAL=['#f2c9a0','#e8a2a2','#a6c8e0','#c9d9a3','#f0e1a1','#d4b5e3','#9fd3c7','#f4b183'];

/* ---------- world ---------- */
function buildings(top,bot){
 const cols=[[20,130],[-140,150],[-330,170],[-540,200]];
 for(let sd=0;sd<2;sd++)for(let c=0;c<4;c++)for(let r=Math.floor(top/210)-1;r*210<bot;r++){
  const i=r*7+c*3+sd*11,h=150+R(i)*45,y=r*210+R(i+1)*14;let x=cols[c][0],w=cols[c][1];if(sd)x=540-x-w;
  const col=PAL[Math.floor(R(i+2)*8)];
  fr(x+10,y+14,w,h,4,'rgba(0,0,0,.35)');fr(x+6,y+9,w,h,4,col);fr(x+6,y+9,w,h,4,'rgba(0,0,0,.3)');
  fr(x,y,w,h,4,col);rr(x+6,y+6,w-12,h-12,3);g.strokeStyle='rgba(0,0,0,.22)';g.lineWidth=2;g.stroke();
  if(R(i+3)>.45){dot(x+w*.3,y+h*.3,15,'#4d5a6e');dot(x+w*.3-3,y+h*.3-3,8,'#7d8da3')}
  fr(x+w*.6,y+h*.55,26,18,3,'#d9dde3');fr(x+w*.6+4,y+h*.55+3,18,5,1,'#9aa3b0');
  if(R(i+5)>.5)fr(x+14,y+h-34,50,18,3,'#5fae5f');
 }
 g.fillStyle='#8a8f98';g.fillRect(150,top,40,bot-top);g.fillRect(350,top,40,bot-top);
}
function road(top,bot){
 g.fillStyle='#3a3e49';g.fillRect(190,top,160,bot-top);
 g.fillStyle='#e8e8e8';g.fillRect(190,top,3,bot-top);g.fillRect(347,top,3,bot-top);
 g.strokeStyle='rgba(255,255,255,.32)';g.lineWidth=4;g.lineCap='round';
 for(let y=Math.floor(top/300)*300;y<bot;y+=300){g.beginPath();g.moveTo(256,y+16);g.lineTo(270,y);g.lineTo(284,y+16);g.stroke();g.beginPath();g.moveTo(256,y+36);g.lineTo(270,y+20);g.lineTo(284,y+36);g.stroke()}
 for(let sd=0;sd<2;sd++)for(let r=Math.floor(top/92)-1;r*92<bot;r++){
  const i=r*5+sd*17+3,ty=Math.floor(R(i)*3),x=sd?333:207,y=r*92+R(i+1)*20;if(R(i+4)<.2)continue;
  if(ty==0){fr(x-3,y-20,6,40,3,'#222');fr(x-8,y-8,16,24,6,PAL[Math.floor(R(i+2)*8)]);fr(x-12,y-16,24,4,2,'#222')}
  else if(ty==1){fr(x-13,y-22,26,44,3,'#8d5a2b');g.globalAlpha=.9;dot(x,y,15,PAL[Math.floor(R(i+2)*8)]);g.globalAlpha=1;dot(x,y,3,'#333')}
  else{fr(x-2,y-24,4,48,2,'#222');fr(x-9,y-14,18,3,1,'#555');fr(x-4,y+2,8,10,3,'#c33')}
 }
}
