import fs from 'node:fs';
import {embeddedSvgSources,loadAssetRegistry} from '../engine/asset-registry.mjs';

const registry=[...loadAssetRegistry().values()].filter(asset=>asset.category!=='legacy');
const selected=Object.fromEntries(registry.map(asset=>{
  const {implementation,file,...data}=asset;
  return [asset.id,{...data,src:file?.split('\\').join('/')}];
}));
const reference = file => fs.readFileSync(new URL('../engine/'+file,import.meta.url),'utf8');
const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Road Safety Asset Library</title>
<style>
:root{font-family:system-ui,sans-serif;color:#24344a;background:#eef2f6;color-scheme:light}
*{box-sizing:border-box}body{margin:0}main{max-width:1220px;margin:auto;padding:clamp(16px,4vw,48px)}
h1{font-size:clamp(27px,5vw,46px);margin:0 0 16px;letter-spacing:-.035em}
h2{font-size:20px;margin:26px 0 12px}h3{margin:0;font-size:19px}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 24px}
nav a{color:#245c91;padding:6px 10px;border:1px solid #c3d1df;border-radius:7px;text-decoration:none;background:#fff}
.inspector{display:grid;grid-template-columns:minmax(175px,260px) 1fr;gap:18px;padding:16px;background:white;border:1px solid #d1dae4;border-radius:12px}
.checker{background:conic-gradient(#e0e7f0 25%,#f5f7fa 0 50%,#e0e7f0 0 75%,#f5f7fa 0) 0 0/16px 16px}
.inspector canvas{width:100%;aspect-ratio:1;display:block;border-radius:8px}
.details p{margin:6px 0 14px;color:#4e6480;font-size:13px}
.controls{display:flex;flex-wrap:wrap;gap:12px}
label{display:grid;gap:4px;align-content:start;font-size:13px;font-weight:650}
input,select{max-width:100%;accent-color:#2363a0;font:inherit}
input[type=number],select{padding:5px;border:1px solid #becddd;border-radius:5px;background:#fff}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));gap:10px}
.card{text-align:left;display:grid;gap:6px;padding:9px;background:#fff;border:1px solid #cdd9e5;border-radius:9px;color:inherit;cursor:pointer;font:inherit}
.card[aria-pressed=true]{outline:2px solid #2c6dab;outline-offset:1px}
.card:focus-visible,nav a:focus-visible{outline:2px solid #5288c7;outline-offset:2px}
.card canvas{width:min(100%,156px);height:auto;aspect-ratio:1;justify-self:center;border-radius:5px}
.card span{font-size:13px;font-weight:700}.card small{font-size:11px;color:#4f6278}
@media(max-width:560px){.inspector{grid-template-columns:1fr}.inspector canvas{max-width:240px}}
</style></head><body><main><h1>Road Safety Asset Library</h1>
<nav aria-label="Asset categories"></nav>
<aside class="inspector" aria-label="Asset inspector">
<canvas id="preview" class="checker" width="520" height="520" aria-label="Selected asset preview"></canvas>
<div class="details"><h3 id="name"></h3><p id="meta"></p>
<div class="controls">
<label>Rotation <output id="angle">0°</output><input id="rotation" type="range" min="-180" max="180" step="5" value="0"></label>
<label>Scale <output id="factor">1×</output><input id="scale" type="range" min=".25" max="1.5" step=".05" value="1"></label>
</div><div class="controls" id="properties"></div><p id="status" role="status"></p></div></aside>
<div id="gallery"></div></main>
<script>
${embeddedSvgSources(registry.filter(asset=>asset.format==='svg'))}
${reference('asset-renderer.js')}
${reference('asset-loader.js')}
const ASSETS=${JSON.stringify(selected).replaceAll('<','\\u003c')};
const groups={vehicles:'Vehicles',environment:'Environment',traffic:'Traffic infrastructure',
 characters:'Characters',expressions:'Expressions',objects:'Special objects'};
const names={buildingWidth:'Building width',buildingHeight:'Building height',clothing:'Clothing colour',
 skin:'Skin tone',hair:'Hair colour',color:'Primary colour',trim:'Trim colour',size:'Tree size',limit:'Speed limit',
 state:'Signal state',pose:'Walking pose',gesture:'Hand gesture',mood:'Expression'};
const $=id=>document.getElementById(id);
const title=id=>id.split('-').map(part=>part[0].toUpperCase()+part.slice(1)).join(' ');
for(const asset of Object.values(ASSETS)){
 if(!Object.hasOwn(groups,asset.category))groups[asset.category]=title(asset.category);
}
const prepare=createAssetCache(ASSETS,SVG_TEMPLATES);
const gallery=$('gallery'), preview=$('preview'), buttons=new Map(), inspector=document.querySelector('.inspector');
let active='car-blue', config={}, revision=0;
function measure(value){return Number(value.toFixed(1));}
function paint(canvas,sprite,rotation=0,scale=1){
 const ctx=canvas.getContext('2d');
 ctx.clearRect(0,0,canvas.width,canvas.height);
 const fit=Math.min(canvas.width,canvas.height)*.66/Math.hypot(sprite.renderWidth,sprite.renderHeight);
 drawAssetSprite(ctx,sprite,{x:canvas.width/2,y:canvas.height/2,rotation,scale:fit*scale});
}
async function refresh(){
 const ticket=++revision;
 const angle=Number($('rotation').value), scale=Number($('scale').value);
 $('angle').value=angle+'°';$('factor').value=scale+'×';
 try {
  const sprite=await prepare(active,config);
  if(ticket===revision){paint(preview,sprite,angle*Math.PI/180,scale);$('status').textContent='';}
 } catch {if(ticket===revision)$('status').textContent='This asset could not be displayed.';}
}
function choose(id,scroll){
 active=id;config={};
 const asset=ASSETS[id];
 $('name').textContent=asset.name??title(id);
 $('meta').textContent=id+' · '+asset.format.toUpperCase()+' · '+measure(asset.renderWidth)+' × '+measure(asset.renderHeight)+' world units';
 for(const [key,button] of buttons)button.setAttribute('aria-pressed',key===id);
 $('properties').replaceChildren();
 for(const [key,rule] of Object.entries(asset.properties)){
  const label=document.createElement('label');
  label.textContent=names[key]??title(key);
  const input=document.createElement(rule.type==='choice'?'select':'input');
  if(rule.type==='choice'){
   for(const choice of rule.values)input.add(new Option(title(choice),choice));
  }else{
   input.type=rule.type==='color'?'color':'number';
   if(input.type==='number'){input.min=rule.min;input.max=rule.max;input.step=rule.type==='decimal'?.01:1;}
  }
  input.value=asset.defaults[key];
  input.addEventListener('change',()=>{
   if(!input.checkValidity()||!input.value)return;
   config[key]=input.type==='number'?Number(input.value):input.value;
   refresh();
  });
  label.append(input);$('properties').append(label);
 }
 if(scroll)inspector.scrollIntoView({block:'nearest'});
 refresh();
}
for(const [category,label] of Object.entries(groups)){
 const link=document.createElement('a');link.href='#'+category;link.textContent=label;document.querySelector('nav').append(link);
 const section=document.createElement('section'), heading=document.createElement('h2'), cards=document.createElement('div');
 heading.id=category;heading.textContent=label;cards.className='cards';section.append(heading,cards);gallery.append(section);
 for(const [id,asset] of Object.entries(ASSETS)){
  if(asset.category!==category)continue;
  const button=document.createElement('button'), canvas=document.createElement('canvas');
  const name=document.createElement('span'), meta=document.createElement('small');
  button.className='card';button.type='button';button.setAttribute('aria-pressed','false');
  canvas.className='checker';canvas.width=256;canvas.height=256;canvas.setAttribute('aria-hidden','true');
  name.textContent=asset.name??title(id);meta.textContent=id+' · '+measure(asset.renderWidth)+' × '+measure(asset.renderHeight);
  button.append(canvas,name,meta);buttons.set(id,button);cards.append(button);
  button.addEventListener('click',()=>choose(id,true));
  prepare(id).then(sprite=>paint(canvas,sprite),()=>{meta.textContent='Image unavailable';});
 }
}
for(const id of ['rotation','scale'])$(id).addEventListener('input',refresh);
choose(active,false);
</script></body></html>\n`;
fs.writeFileSync(new URL('../assets/asset-preview.html',import.meta.url),html);
console.log('Generated assets/asset-preview.html for '+registry.length+' assets');
