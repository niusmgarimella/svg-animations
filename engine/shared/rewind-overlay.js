 if(t>=20&&t<22){g.fillStyle='rgba(70,110,255,.2)';g.fillRect(0,0,W,H);g.fillStyle='rgba(255,255,255,.07)';for(let y=0;y<H;y+=6)g.fillRect(0,y,W,2);
  for(let i=0;i<4;i++){const y=((t*900*(1+i*.3)+i*230)%H);g.fillStyle='rgba(180,210,255,.16)';g.fillRect(0,y,W,14+R(i+Math.floor(t*12))*22)}
  const v=g.createRadialGradient(W/2,H/2,200,W/2,H/2,600);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,40,.55)');g.fillStyle=v;g.fillRect(0,0,W,H);
  if(Math.sin(t*10)>-.4){g.fillStyle='#fff';g.font='900 54px '+FONT;g.textAlign='center';g.textBaseline='middle';g.shadowColor='#6a9bff';g.shadowBlur=20;g.fillText('◀◀ REWIND',W/2,150);g.shadowBlur=0;g.font='700 18px system-ui,sans-serif';g.fillText('0:'+(s<10?'0':'')+Math.floor(s).toString(),W/2,190)}}
