import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const directory = fileURLToPath(new URL('../assets/vehicles/', import.meta.url));
const chromeOnMac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const chrome = process.env.CHROME_BIN || (existsSync(chromeOnMac) ? chromeOnMac : 'chromium');

const ink = '#253146', glass = '#344760', tire = '#222735';
const rect = (x, y, w, h, r, fill) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const ellipse = (x, y, rx, ry, fill) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
const shape = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const line = (d, stroke, width = 1) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const pair = draw => draw(-1) + draw(1);
const label = (text, y, fill = ink, size = 7) =>
  `<text x="0" y="${y}" text-anchor="middle" font-family="sans-serif" font-size="${size}" font-weight="bold" fill="${fill}">${text}</text>`;
const cabin = (w, y, depth) => shape(
  `M ${-w/2} ${y+5} Q 0 ${y-4} ${w/2} ${y+5} L ${w*.38} ${y+depth} Q 0 ${y+depth-4} ${-w*.38} ${y+depth} Z`, glass);
const lamps = (points, color, width = 7) =>
  points.map(([x, y]) => rect(x-width/2, y-1.9, width, 3.8, 1.6, color)).join('');
const lightPair = (x, y) => [[-x,y],[x,y]];

function car({w, h, color, trim, kind}, lights) {
  const l = h / 2, b = w / 2 - 3;
  return pair(side => rect(side*(b-1)-2.5,-l+17,5,15,1,tire) +
      rect(side*(b-1)-2.5,l-32,5,15,1,tire) +
      rect(side*(b+1)-2,-l*.37,4,7,2,trim)) +
    rect(-b,-l,w-6,h,kind==='suv'?10:17,trim) +
    rect(-b+3,-l+2,w-12,h-4,kind==='suv'?9:15,color) +
    rect(-b+10,-l+5,w-26,19,7,'#ffffff28') +
    pair(side => line(`M ${side*(b-5)} -15 V 31`,'#18233d65',1.5)) +
    cabin(w-14,-l+24,19) +
    rect(-b+9,-l+44,w-24,h-73,6,'#ffffff25') +
    cabin(w-21,l-30,15) +
    (kind==='suv'?pair(side=>line(`M ${side*(b-7)} -3 V 29`,ink,2)): '') +
    (kind==='police-car'?label('POLICE',-l+18,'#ffffff')+rect(-16,4,32,6,3,'#667d95'):'') +
    lamps(lights.headlights,'#b6ccd3') + lamps(lights.brake,'#783743') +
    lamps(lights.indicators,'#ad7954',4);
}

function twoWheeler({w,h,color,trim,kind}, lights) {
  const l=h/2, bicycle=kind==='bicycle', scooter=kind==='scooter';
  return rect(-3.6,-l,7.2,h,3,tire) +
    (bicycle
      ? line(`M 0 ${-l+4} L -5 2 L 0 ${l-5} L 5 2 Z`,trim,2.8)
      : rect(scooter?-8:-6,-l+3,scooter?16:12,h-7,scooter?6:4,trim) +
        rect(scooter?-9:-6,-l+6,scooter?18:12,16,5,color) +
        rect(-5,1,10,l-7,4,ink)) +
    line(`M ${-w/2+2} ${-l+13} H ${w/2-2}`,ink,3) +
    pair(side => line(`M ${side*6} 6 Q ${side*12} -3 ${side*(w/2-3)} ${-l+14}`,color,4.5) +
      ellipse(side*(w/2-2.5),-l+14,2,2.4,'#c58a6b')) +
    rect(-7,0,14,16,7,color) +
    (bicycle ? ellipse(0,-1,5.4,6.5,'#634338') :
      ellipse(0,-2,7,8,'#27374a') + ellipse(0,-3,5.7,6.3,'#e6b739') +
      rect(-4.6,-8,9.2,3.3,1.4,glass)) +
    lamps(lights.headlights,'#b6ccd3',4) + lamps(lights.brake,'#783743',4) +
    lamps(lights.indicators,'#ad7954',3);
}

function rickshaw({w,h}, lights) {
  const l=h/2;
  return rect(-4,-l,8,16,3,tire) +
    pair(side => rect(side*(w/2-3)-2.5,15,5,15,2,tire)) +
    shape(`M -12 ${-l+6} Q 0 ${-l+1} 12 ${-l+6} L 23 -6 V 30 Q 23 ${l} 16 ${l} H -16 Q -23 ${l} -23 30 V -6 Z`,'#237b55') +
    shape('M -12 -32 Q 0 -37 12 -32 L 22 -8 H -22 Z','#f5b826') +
    cabin(33,-22,12) + rect(-20,-6,40,37,9,'#184d48') +
    rect(-17,-3,34,31,7,'#276c61') +
    rect(-13,1,26,4,2,'#599485') +
    lamps(lights.headlights,'#b6ccd3') + lamps(lights.brake,'#783743') +
    lamps(lights.indicators,'#ad7954',4);
}

function commercial({w,h,color,trim,kind}, lights) {
  const l=h/2, b=w/2-3, bus=kind.endsWith('bus'), clinic=kind==='ambulance';
  const tires=pair(side => rect(side*b-2.4,-l+27,4.8,24,2,tire) +
    rect(side*b-2.4,l-52,4.8,26,2,tire));
  const body=rect(-b,-l,b*2,h,bus?12:10,trim) +
    rect(-b+3,-l+3,2*b-6,h-6,bus?10:8,color) +
    rect(-b+8,-l+6,2*b-16,13,5,'#ffffff28') +
    cabin(w-16,-l+17,19);
  let roof;
  if (bus) {
    roof=pair(side => Array.from({length:7},(_,i)=>
      rect(side*(b-6)-2,-l+45+i*((h-75)/7),4,(h-75)/7-3,1.5,glass)).join('')) +
      rect(-b+12,-l+44,w-30,h-71,8,'#ffffff25') +
      rect(-13,-l+64,26,24,3,'#e9edf3') +
      pair(side=>line(`M ${side*5} ${-l+70} v 12`,'#7b889b',2)) +
      label(kind==='school-bus'?'SCHOOL BUS':'CITY BUS',l-32);
  } else if (clinic) {
    roof=rect(-b+7,-l+41,w-20,h-51,6,'#e8edf5') +
      rect(-b+4,-l+41,2*b-8,6,2,'#d64c52') +
      rect(-4,-2,8,27,1,'#2978b1') + rect(-13,7,26,8,1,'#2978b1') +
      rect(-14,-l+35,28,7,3,'#677e97');
  } else if (kind==='fire-engine') {
    roof=rect(-b+4,-l+46,2*b-8,h-59,5,'#a82e40') +
      rect(-21,-l+51,42,h-72,4,'#d64d53') +
      pair(side => line(`M ${side*14} ${-l+57} V ${l-20}`,'#bdccd7',3)) +
      Array.from({length:9},(_,i)=>line(`M -14 ${-l+65+i*(h-91)/9} H 14`,'#dae5eb',2.5)).join('') +
      rect(-17,-l+40,34,7,3,'#677e97');
  } else {
    roof=rect(-b+2,-l+49,2*b-4,h-55,4,'#374d77') +
      rect(-b+6,-l+54,2*b-12,h-65,4,'#466190') +
      Array.from({length:6},(_,i)=>line(`M ${-b+10+i*8} ${-l+60} V ${l-16}`,'#627ca3',1.8)).join('');
  }
  return tires + body + roof + lamps(lights.headlights,'#b6ccd3') +
    lamps(lights.brake,'#783743') + lamps(lights.indicators,'#ad7954',4);
}

const cars = [
  ['blue','#3989ed','#2467b4'],['red','#eb5153','#b83342'],['white','#edf1f5','#afbfce'],
  ['yellow','#ffd448','#d4a121'],['green','#63bf63','#3a8b54'],['black','#424752','#242933']
].map(([name,color,trim])=>[`car-${name}`,'car',256,512,64,104,color,trim,car]);
const motorcycles = [
  ['blue','#397ce3','#24568f'],['red','#d94b52','#a83246'],['orange','#f19b39','#ac582d'],
  ['black','#565e71','#252c3b']
].map(([name,color,trim])=>[`motorcycle-${name}`,'motorcycle',128,256,30,64,color,trim,twoWheeler]);
const specs = [
  ...cars, ['suv','suv',256,512,68,116,'#a7b993','#637958',car],
  ...motorcycles,
  ['scooter','scooter',128,256,29,59,'#55b7b4','#2b777c',twoWheeler],
  ['bicycle','bicycle',128,256,25,59,'#df763d','#48845c',twoWheeler],
  ['auto-rickshaw','auto-rickshaw',256,384,49,76,'#f5b826','#237b55',rickshaw],
  ['city-bus','city-bus',256,768,76,257,'#42a477','#267356',commercial],
  ['school-bus','school-bus',256,768,71,220,'#ffd449','#c68b28',commercial],
  ['ambulance','ambulance',256,512,66,142,'#f4f7fb','#bacbd9',commercial],
  ['police-car','police-car',256,512,64,104,'#397cc0','#1b5191',car],
  ['fire-engine','fire-engine',256,768,76,223,'#eb5153','#bd3545',commercial],
  ['truck','truck',256,768,74,247,'#e2e8f4','#a6b6ce',commercial]
];

const manifest={};
const vectors=specs.map(([id,kind,width,height,w,h,color,trim,draw])=>{
  const l=h/2, two=draw===twoWheeler, auto=draw===rickshaw;
  const lights={
    brake:two?[[0,l-5]]:lightPair(w*.28,l-5),
    headlights:two||auto?[[0,-l+7]]:lightPair(w*.28,-l+7),
    indicators:kind==='bicycle'?[]:two
      ? lightPair(w*.31,-l+13).concat(lightPair(4,l-7))
      : lightPair(auto?11:w*.39,-l+10).concat(lightPair(w*.39,l-7)),
    emergency:kind==='police-car'?lightPair(10,7):kind==='ambulance'?lightPair(9,-l+38):
      kind==='fire-engine'?lightPair(10,-l+44):[]
  };
  const scale=Math.min((width-10)/w,(height-10)/h);
  const renderWidth=width/scale, renderHeight=height/scale;
  manifest[id]={id,file:id+'.png',type:kind,width,height,renderWidth,renderHeight,
    orientation:'up',anchor:{x:width/2,y:height/2},lights,
    collision:{x:-w/2,y:-l,width:w,height:h}};
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${-renderWidth/2} ${-renderHeight/2} ${renderWidth} ${renderHeight}">${draw({w,h,kind,color,trim},lights)}</svg>`;
  return {id,width,height,svg};
});

const temp=mkdtempSync(path.join(tmpdir(),'vehicle-raster-'));
try {
  const page=path.join(temp,'render.html');
  writeFileSync(page,`<!doctype html><meta charset="utf-8"><pre id="output"></pre><script>
const vehicles=${JSON.stringify(vectors).replaceAll('<','\\u003c')};
(async () => {
  const results = [];
  for (const {id,width,height,svg} of vehicles) {
    const url=URL.createObjectURL(new Blob([svg], {type:'image/svg+xml'}));
    const image=new Image();
    image.src=url;
    await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=width; canvas.height=height;
    canvas.getContext('2d').drawImage(image,0,0);
    results.push([id,canvas.toDataURL('image/png').split(',')[1]]);
    URL.revokeObjectURL(url);
  }
  document.querySelector('#output').textContent=JSON.stringify(results);
})().catch(error => { document.querySelector('#output').textContent=String(error); });
</script>`);
  const results=await rasterize(page, path.join(temp,'profile'));
  if(results.length!==specs.length)throw Error('Incomplete vehicle artwork');
  mkdirSync(directory,{recursive:true});
  for(const [id,encoded] of results)writeFileSync(path.join(directory,manifest[id].file),Buffer.from(encoded,'base64'));
  writeFileSync(path.join(directory,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  writeFileSync(path.join(directory,'..','vehicle-preview.html'), preview(manifest));
  console.log(`Generated ${results.length} transparent vehicle PNGs in assets/vehicles/`);
} finally {
  rmSync(temp,{recursive:true,force:true});
}

function rasterize(page, profile) {
  return new Promise((resolve, reject) => {
    const browser = spawn(chrome, [
      '--headless','--disable-gpu','--disable-background-networking','--no-first-run',
      '--no-default-browser-check','--user-data-dir='+profile,'--virtual-time-budget=15000',
      '--dump-dom',pathToFileURL(page).href
    ], {stdio:['ignore','pipe','ignore']});
    let html = '', results;
    const timeout = setTimeout(() => {
      browser.kill('SIGKILL');
      reject(Error('Chrome rasterization timed out'));
    }, 30000);
    browser.stdout.setEncoding('utf8');
    browser.stdout.on('data', chunk => {
      html += chunk;
      const output = html.match(/<pre id="output">([^<]*)<\/pre>/)?.[1];
      if (!output || results) return;
      try {
        results = JSON.parse(output);
        browser.kill();
      } catch {
        browser.kill();
        reject(Error('Chrome did not produce valid PNG output'));
      }
    });
    browser.on('error', error => { clearTimeout(timeout); reject(error); });
    browser.on('close', () => {
      clearTimeout(timeout);
      if (results) resolve(results);
      else reject(Error('Chrome exited before producing the vehicle artwork'));
    });
  });
}

function preview(assets) {
  const cards = Object.values(assets).map(asset => {
    const label = asset.id==='suv'?'SUV':asset.id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
    return `<article><h2>${label}</h2><div class="stage">
<img src="vehicles/${asset.file}" alt="${label}, overhead view" width="${asset.width}" height="${asset.height}"
 style="width:${asset.renderWidth}px;height:${asset.renderHeight}px"></div>
<p>${asset.width} × ${asset.height} PNG · ${asset.renderWidth.toFixed(1)} × ${asset.renderHeight.toFixed(1)} world units</p></article>`;
  }).join('\n');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Road Safety Vehicle Library</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#eef1f5;color:#202c3b;font:16px system-ui,sans-serif}
main{width:min(1120px,100%);margin:auto;padding:24px}
h1{margin:0 0 12px;font-size:clamp(24px,4vw,40px)}
label{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:20px 0}
input{width:min(230px,100%);accent-color:#286abd}output{font-variant-numeric:tabular-nums}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:16px}
article{background:#fff;border:1px solid #d4dce6;border-radius:12px;padding:14px}
h2{font-size:17px;margin:0 0 12px}p{font-size:12px;margin:12px 0 0}
.stage{height:290px;display:grid;place-items:center;overflow:hidden;border-radius:8px;
 background:conic-gradient(#dce3ed 25%,#f4f6fa 0 50%,#dce3ed 0 75%,#f4f6fa 0) 0 0/16px 16px}
img{display:block;object-fit:contain;transform:rotate(var(--rotation,0deg)) scale(.9)}
@media(max-width:340px){img{transform:rotate(var(--rotation,0deg)) scale(.65)}}
</style>
<main><h1>Road Safety Vehicle Library</h1>
<label>Rotation <input id="rotation" type="range" min="0" max="360" step="5" value="0"><output>0°</output></label>
<section aria-label="Vehicle sprites">${cards}</section></main>
<script>
const rotation=document.querySelector('input'), angle=document.querySelector('output');
rotation.addEventListener('input',()=>{
 document.documentElement.style.setProperty('--rotation',rotation.value+'deg');
 angle.value=rotation.value+'°';
});
</script></html>\n`;
}
