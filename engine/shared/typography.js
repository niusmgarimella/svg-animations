function wrap(tx,mw,ctx=g){const w=tx.split(' ');const L=[];let l='';for(const x of w){const q=l?l+' '+x:x;if(ctx.measureText(q).width>mw&&l){L.push(l);l=x}else l=q}L.push(l);return L}

export function drawCaptionBox(ctx, x, y, width, height, radius, color) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

export function drawCaptions(ctx, time, captions, width, height) {
  const smooth = value => {
    const unit = Math.max(0, Math.min(1, value));
    return unit * unit * (3 - 2 * unit);
  };
  for (const [start, end, text] of captions) {
    if (time < start || time > end) continue;
    ctx.save();
    try {
      ctx.globalAlpha = smooth((time - start) / .2) * (1 - smooth((time - end + .15) / .15));
      ctx.font = '800 25px system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = wrap(text, 430, ctx), lineHeight = 32;
      const boxHeight = lines.length * lineHeight + 18, y = height - 52 - boxHeight;
      drawCaptionBox(ctx, 34, y, width - 68, boxHeight, 14, 'rgba(0,0,0,.66)');
      ctx.fillStyle = '#fff';
      lines.forEach((line, index) => ctx.fillText(line, width / 2, y + 9 + lineHeight * (index + .5)));
    } finally {
      ctx.restore();
    }
  }
}

function subtitle(t, captions = VO) { drawCaptions(g, t, captions, W, H); }
const SC=typeof STORY === 'undefined' ? undefined : STORY.scenes;
function chip(tx,c,y){g.font='800 15px system-ui,sans-serif';const w=g.measureText(tx).width+30;fr(16,y,w,30,15,'rgba(0,0,0,.65)');dot(32,y+15,5,c);g.fillStyle='#fff';g.textAlign='left';g.textBaseline='middle';g.fillText(tx,44,y+16)}
function fit(tx,mw,size){g.font='900 '+size+'px '+FONT;while(g.measureText(tx).width>mw&&size>12){size-=2;g.font='900 '+size+'px '+FONT}return size}
function pop(t,t0){const u=cl((t-t0)/.55,0,1);const c1=1.70158,c3=c1+1;return u<=0?0:1+c3*Math.pow(u-1,3)+c1*Math.pow(u-1,2)}
function big(tx,y,size,col,t,t0,glow){const p=pop(t,t0);if(p<=0)return;g.save();g.translate(W/2,y);g.scale(p,p);g.globalAlpha=cl(p,0,1);g.textAlign='center';g.textBaseline='middle';fit(tx,470,size);if(glow){g.shadowColor=col;g.shadowBlur=26}g.fillStyle=col;g.fillText(tx,0,0);g.restore()}
