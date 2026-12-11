function wrap(tx,mw){const w=tx.split(' ');const L=[];let l='';for(const x of w){const q=l?l+' '+x:x;if(g.measureText(q).width>mw&&l){L.push(l);l=x}else l=q}L.push(l);return L}
function subtitle(t){for(const v of VO){if(t>=v[0]&&t<=v[1]){const a=sm(v[0],v[0]+.2,t)*(1-sm(v[1]-.15,v[1],t));g.save();g.globalAlpha=a;g.font='800 25px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';const L=wrap(v[2],430),lh=32,bh=L.length*lh+18,y0=H-52-bh;
 fr(34,y0,W-68,bh,14,'rgba(0,0,0,.66)');g.fillStyle='#fff';L.forEach((l,i)=>g.fillText(l,W/2,y0+9+lh*(i+.5)));g.restore()}}}
const SC=STORY.scenes;
function chip(tx,c,y){g.font='800 15px system-ui,sans-serif';const w=g.measureText(tx).width+30;fr(16,y,w,30,15,'rgba(0,0,0,.65)');dot(32,y+15,5,c);g.fillStyle='#fff';g.textAlign='left';g.textBaseline='middle';g.fillText(tx,44,y+16)}
function fit(tx,mw,size){g.font='900 '+size+'px '+FONT;while(g.measureText(tx).width>mw&&size>12){size-=2;g.font='900 '+size+'px '+FONT}return size}
function pop(t,t0){const u=cl((t-t0)/.55,0,1);const c1=1.70158,c3=c1+1;return u<=0?0:1+c3*Math.pow(u-1,3)+c1*Math.pow(u-1,2)}
function big(tx,y,size,col,t,t0,glow){const p=pop(t,t0);if(p<=0)return;g.save();g.translate(W/2,y);g.scale(p,p);g.globalAlpha=cl(p,0,1);g.textAlign='center';g.textBaseline='middle';fit(tx,470,size);if(glow){g.shadowColor=col;g.shadowBlur=26}g.fillStyle=col;g.fillText(tx,0,0);g.restore()}
