function shadow(w,h,r){g.fillStyle='rgba(0,0,0,.3)';rr(-w/2+7,-h/2+9,w,h,r);g.fill()}
function tl(x,y,w,brk){fr(x-w/2,y-2,w,5,2,brk?'#ff2d2d':'#8b1a1a');if(brk){g.fillStyle='rgba(255,50,50,.35)';g.beginPath();g.arc(x,y+6,11,0,TAU);g.fill()}}
function dCar(c,brk){const w=64,h=104;shadow(w,h,16);fr(-w/2-4,-h/2+30,6,9,2,c);fr(w/2-2,-h/2+30,6,9,2,c);fr(-w/2,-h/2,w,h,15,c);
 fr(-w/2+3,-h/2+3,w-6,22,10,'rgba(255,255,255,.2)');fr(-w/2+6,-h/2+26,w-12,15,5,'#1b2a41');fr(-w/2+4,-h/2+39,w-8,38,8,'rgba(255,255,255,.22)');fr(-w/2+6,-h/2+77,w-12,12,5,'#1b2a41');
 dot(-21,-h/2+5,4.5,'#fff6b0');dot(21,-h/2+5,4.5,'#fff6b0');tl(-21,h/2-6,12,brk);tl(21,h/2-6,12,brk)}
function dAuto(brk){const w=50,h=76;shadow(w,h,10);fr(-5,-h/2-2,10,14,3,'#111');fr(-w/2,-h/2+14,w,h-14,10,'#ffc400');fr(-14,-h/2,28,24,10,'#ffc400');
 fr(-w/2+3,-h/2+22,w-6,46,8,'#1f6f43');fr(-w/2+6,-h/2+26,w-12,10,3,'rgba(255,255,255,.2)');dot(0,-h/2+4,4,'#fff6b0');tl(-16,h/2-6,10,brk);tl(16,h/2-6,10,brk)}
function dBike(c,brk,hc){const h=64;g.fillStyle='rgba(0,0,0,.3)';rr(-5,-h/2+8,16,h-6,7);g.fill();fr(-4.5,-h/2,9,20,4,'#15151b');fr(-4.5,h/2-22,9,22,4,'#15151b');
 fr(-7,-h/2+14,14,34,6,c);fr(-15,-h/2+16,30,4,2,'#222');dot(0,-h/2+3,3.5,'#fff6b0');tl(0,h/2-5,8,brk);
 g.strokeStyle='#2a3a5e';g.lineWidth=4;g.lineCap='round';g.beginPath();g.moveTo(-8,2);g.lineTo(-13,-h/2+18);g.moveTo(8,2);g.lineTo(13,-h/2+18);g.stroke();
 fr(-11,-4,22,22,9,'#2a3a5e');dot(0,0,9.5,hc||'#ffd23f');fr(-6,-8,12,5,2,'rgba(0,0,0,.45)')}
function dAmb(brk,s){const w=62,h=128;shadow(w,h,12);fr(-w/2,-h/2,w,h,12,'#fff');fr(-w/2,-h/2+50,w,10,0,'#e63946');fr(-w/2+6,-h/2+16,w-12,14,5,'#1b2a41');
 fr(-w/2+4,-h/2+66,w-8,50,6,'#eef1f5');fr(-6,-h/2+76,12,30,2,'#e63946');fr(-15,-h/2+85,30,12,2,'#e63946');
 const ph=Math.floor(s*7)%2;fr(-w/2+6,-h/2+36,22,8,3,ph?'#ff2d2d':'#772020');fr(w/2-28,-h/2+36,22,8,3,ph?'#2d6bff':'#223d80');
 g.globalAlpha=.55;const gx=ph?-17:17;const gr=g.createRadialGradient(gx,-h/2+40,2,gx,-h/2+40,60);gr.addColorStop(0,ph?'#ff3030':'#3070ff');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(-90,-h/2-30,180,140);g.globalAlpha=1;
 dot(-20,-h/2+5,4,'#fff6b0');dot(20,-h/2+5,4,'#fff6b0');tl(-22,h/2-6,12,brk);tl(22,h/2-6,12,brk)}
function drawV(o,s){g.save();g.translate(o.x,o.y);if(o.down)g.rotate(Math.PI);if(o.ang)g.rotate(o.ang);
 if(o.type=='car')dCar(o.col,o.brk);else if(o.type=='auto')dAuto(o.brk);else if(o.type=='bike')dBike(o.col,o.brk,o.hc);else dAmb(o.brk,s);g.restore()}
function hlen(o){return o.type=='car'?52:o.type=='auto'?38:o.type=='bike'?32:64}
function honkArc(o,s){const ph=(s*2.2+(o.k||0)*1.3)%2;if(ph>.7)return;const a=1-ph/.7;g.strokeStyle='rgba(255,220,60,'+a+')';g.lineWidth=3;g.lineCap='round';
 for(let r=14;r<=38;r+=12){g.beginPath();g.arc(o.x,o.y-hlen(o)-6,r*(.6+ph),-2.3,-.84);g.stroke()}}
function face(x,y,r,m){g.save();g.translate(x,y);g.fillStyle=m=='angry'?'#ff8f7a':'#ffd36b';g.beginPath();g.arc(0,0,r,0,TAU);g.fill();
 g.lineWidth=Math.max(1.3,r*.11);g.strokeStyle='#222';g.fillStyle='#222';g.lineCap='round';const ex=r*.38,ey=-r*.15;
 const eyes=()=>{dot(-ex,ey,r*.12,'#222');dot(ex,ey,r*.12,'#222')};
 if(m=='happy'){g.beginPath();g.arc(-ex,ey,r*.15,Math.PI,TAU);g.stroke();g.beginPath();g.arc(ex,ey,r*.15,Math.PI,TAU);g.stroke();g.beginPath();g.arc(0,r*.05,r*.5,.15,Math.PI-.15);g.stroke()}
 else if(m=='angry'){eyes();g.beginPath();g.moveTo(-ex-r*.28,ey-r*.38);g.lineTo(-ex+r*.2,ey-r*.1);g.moveTo(ex+r*.28,ey-r*.38);g.lineTo(ex-r*.2,ey-r*.1);g.stroke();g.beginPath();g.arc(0,r*.7,r*.34,Math.PI+.3,TAU-.3);g.stroke()}
 else if(m=='shock'){dot(-ex,ey,r*.2,'#fff');dot(ex,ey,r*.2,'#fff');g.lineWidth=1.2;g.beginPath();g.arc(-ex,ey,r*.2,0,TAU);g.arc(ex,ey,r*.2,0,TAU);g.stroke();eyes();g.beginPath();g.ellipse(0,r*.5,r*.15,r*.22,0,0,TAU);g.fill()}
 else{eyes();g.beginPath();g.moveTo(-ex-r*.2,ey-r*.1);g.lineTo(-ex+r*.2,ey-r*.35);g.moveTo(ex+r*.2,ey-r*.1);g.lineTo(ex-r*.2,ey-r*.35);g.stroke();g.beginPath();g.moveTo(-r*.3,r*.5);g.quadraticCurveTo(-r*.15,r*.38,0,r*.5);g.quadraticCurveTo(r*.15,r*.62,r*.3,r*.5);g.stroke();
  g.fillStyle='#4aa8ff';g.beginPath();g.moveTo(r*.85,-r*.5);g.quadraticCurveTo(r*1.1,-r*.1,r*.85,r*.05);g.quadraticCurveTo(r*.6,-r*.1,r*.85,-r*.5);g.fill()}
 g.restore()}
function bubble(x,y,r,m,sd,pop){const sc=ez(cl(pop,0,1));if(sc<=0)return;g.save();g.translate(x,y);g.scale(sc,sc);g.fillStyle='#fff';g.strokeStyle='#222';g.lineWidth=Math.max(1.5,r*.1);
 g.beginPath();g.arc(0,0,r*1.18,0,TAU);g.fill();g.stroke();g.beginPath();g.moveTo(sd*r*.9,-r*.1);g.lineTo(sd*r*1.9,r*.35);g.lineTo(sd*r*.8,r*.55);g.closePath();g.fill();g.stroke();
 g.beginPath();g.arc(0,0,r*1.12,0,TAU);g.fill();face(0,0,r,m);g.restore()}
