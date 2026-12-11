import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {embeddedSvgSources, loadAssetRegistry, svgProperties} from './engine/asset-registry.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const shortScenes=[0,5,10,15,20,25,30];
const portrait=[1080,1920];
const templates={
 'wrong-way':{canvasLabel:'One Wrong Turn animation',
  description:'A 30-second vertical 2D animated road-safety short about wrong-side driving. A top-down Indian street shows one motorcycle going the wrong way on a one-way road, causing a traffic jam that traps an ambulance, then a rewind shows the right choice. Has voiceover, subtitles, sound effects, and play, pause, replay and scrub controls for screen recording.'},
 'free-left':{canvasLabel:'Free Left animation',
  description:'A 30-second road safety animation about blocking a permitted free left lane. Has voiceover, subtitles, sound effects, and play, pause, replay and scrub controls for screen recording.'},
 'friendship':{canvasLabel:'Friendship road safety animation'},
 'roadside-pickup':{
  slots:{
   leadCar:'directional',pickupBay:'fixed',trafficCar:'directional',motorcycle:'directional',rickshaw:'directional',
   sceneTree:'environment',pickupSign:'traffic',friend:'characters',friendWave:'characters',
   friendStepLeft:'characters',friendStepRight:'characters',alertFace:'expressions'
  }
 },
 'red-light-violation':{
  slots:{
   leadCar:'directional',whiteCar:'directional',motorcycle:'directional',rickshaw:'directional',
   walkPerson:'characters',walkLeft:'characters',walkRight:'characters',
   neutral:'expressions',frustrated:'expressions',angry:'expressions',shocked:'expressions',
   worried:'expressions',relaxed:'expressions',
   house:'environment',apartment:'environment',shop:'environment',treeLarge:'environment',
   treeSmall:'environment',streetLight:'environment',red:'traffic',yellow:'traffic',green:'traffic'
  }
 },
 'reduce-pollution':{
  shell:'reduce-pollution',size:[1920,1080],boundaries:[0,10,20,30,40,55,60],assetLabel:'pollution',
  slots:{
   leadCar:'directional',trafficCar:'directional',motorcycle:'directional',bus:'directional',bicycle:'directional',
   house:'environment',office:'environment',shop:'environment',tree:'environment',bush:'environment',
   bin:'environment',bench:'environment',stop:'environment',plastic:'objects',cloth:'objects',
   man:'characters',walkLeft:'characters',walkRight:'characters',customer:'characters',refuse:'characters',
   customerLeft:'characters',customerRight:'characters',vendor:'characters',child:'characters',
   childLeft:'characters',childRight:'characters',citizen:'characters',citizenLeft:'characters',citizenRight:'characters',
   worried:'expressions',happy:'expressions'
  }
 },
 'save-money':{
  shell:'save-money',boundaries:[0,8,16,28,40,50,60],assetLabel:'savings',takeaways:true,
  slots:{
   ravi:'characters',raviLeft:'characters',raviRight:'characters',
   arjun:'characters',arjunLeft:'characters',arjunRight:'characters',
   cashier:'characters',happy:'expressions',sad:'expressions',shocked:'expressions',
   tree:'environment',bench:'environment',phone:'objects'
  }
 },
 'machiavelli-appearance-vs-reality':{
  boundaries:[0,8,16,28,40,50,57,60],assetLabel:'appearance',labelFinal:true,
  extraText:['suitImpressions','riderImpressions'],
  slots:{
   leadCar:'directional',trafficCar:'directional',bicycle:'directional',
   suited:'characters',suitedLeft:'characters',suitedRight:'characters',
   rider:'characters',riderLeft:'characters',riderRight:'characters',riderReach:'characters',
   elder:'characters',elderLeft:'characters',elderRight:'characters',neighbor:'characters',observer:'characters',
   shop:'environment',office:'environment',tree:'environment',bench:'environment',
   happy:'expressions',worried:'expressions',bag:'objects',watch:'objects',crossing:'traffic'
  }
 }
};
const vehicleTypes={leadCar:['car'],trafficCar:['car','suv','police-car'],
 motorcycle:['motorcycle','scooter','bicycle'],rickshaw:['auto-rickshaw'],whiteCar:['car'],
 bus:['city-bus'],bicycle:['bicycle']};
const headings=['up','right','down','left'];
const pngSignature=Buffer.from([137,80,78,71,13,10,26,10]);
export function validate(s){
 const str=x=>typeof x==='string'&&x.trim().length>0&&x.length<=250;
 if(!s||typeof s.template!=='string'||!Object.hasOwn(templates,s.template)||!str(s.title))throw Error('Invalid template or title');
 if(!['en-IN','en-US','en-GB','te-IN'].includes(s.voice?.lang)||!['male','female'].includes(s.voice?.gender))throw Error('Invalid voice');
 const {boundaries=shortScenes,slots={},assetLabel,takeaways,labelFinal,extraText=[]}=templates[s.template];
 const sceneCount=boundaries.length-1;
 const labelCount=labelFinal?sceneCount:sceneCount-1;
 const inScene=(v,i)=>Array.isArray(v)&&v.length===3&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&
  v[0]>=boundaries[i]&&v[1]<=boundaries[i+1]&&v[1]>v[0]&&str(v[2]);
 if(!Array.isArray(s.narration)||s.narration.length!==sceneCount||!s.narration.every(inScene))
  throw Error(boundaries!==shortScenes?`Expected ${sceneCount} narration entries within their scenes`:'Six narration entries required, one per five-second interval');
 if(!Array.isArray(s.scenes)||s.scenes.length!==labelCount||!s.scenes.every((v,i)=>Array.isArray(v)&&v[0]===boundaries[i]&&str(v[1])&&/^#[0-9a-f]{6}$/i.test(v[2])))throw Error('Invalid scenes');
 if(boundaries!==shortScenes&&(!Array.isArray(s.subtitles)||s.subtitles.length!==labelCount||
  !s.subtitles.every((v,i)=>inScene(v,i)&&v[0]===boundaries[i]&&v[1]===boundaries[i+1])))
  throw Error(`Subtitles must cover the first ${labelCount} scenes`);
 for(const k of ['headline','warning','banner','hashtags','intro','tagline',...extraText])if(!str(s.text?.[k]))throw Error('Missing text: '+k);
 if(s.assets!==undefined){
  if(!s.assets||typeof s.assets!=='object'||Array.isArray(s.assets))throw Error('Assets must map template slots to manifest IDs');
  for(const [slot,id] of Object.entries(s.assets)){
   const selection=typeof id==='string'?{id}:id;
   if(!Object.hasOwn(slots,slot)||!selection||typeof selection.id!=='string'||
    !/^[a-z0-9-]+$/.test(selection.id)||Object.keys(selection).some(key=>!['id','config'].includes(key))){
    throw Error('Invalid asset assignment: '+slot);
   }
  }
 }
 if(assetLabel&&!Object.keys(slots).every(slot=>Object.hasOwn(s.assets??{},slot)))
  throw Error('Missing required '+assetLabel+' artwork');
 if(takeaways&&(!Array.isArray(s.takeaways)||s.takeaways.length!==5||!s.takeaways.every(str)))
  throw Error('Five savings takeaways required');
 return s;
}
function embedAssets(story){
 const assignments=Object.entries(story.assets??{});
 if(!assignments.length)return '';
 const directory=fs.realpathSync(path.join(root,'assets'));
 const registry=loadAssetRegistry();
 const loaded=new Map(), svgAssets=[];
 for(const [slot,selection] of assignments){
  const {id,config}=typeof selection==='string'?{id:selection}:selection;
  const asset=registry.get(id);
  if(!asset)throw Error('Unknown asset: '+id);
  const requirement=templates[story.template].slots[slot];
  if(asset.format==='svg'){
   if(requirement!==asset.category)throw Error('Invalid SVG category for '+slot+': '+id);
   svgProperties(asset,config);
   if(!loaded.has(id)){
    svgAssets.push(asset);
    const {implementation,...data}=asset;
    loaded.set(id,data);
   }
   continue;
  }
  if(config!==undefined)throw Error('PNG configuration is unsupported: '+id);
  const allowed=requirement==='fixed'?['fixed']:requirement==='directional'?headings:[];
  if(!allowed.includes(asset.orientation))throw Error('Invalid orientation for '+slot+': '+id);
  if(asset.category==='vehicles'&&!vehicleTypes[slot]?.includes(asset.type))throw Error('Invalid vehicle type for '+slot+': '+id);
  if(asset.category==='legacy'&&['trafficCar','motorcycle','rickshaw','bus','bicycle'].includes(slot))throw Error('Vehicle asset required for '+slot);
  if(!loaded.has(id)){
   const {file:relativeFile,width,height,orientation,renderWidth,renderHeight,anchor,lights}=asset;
   if(typeof relativeFile!=='string'||!relativeFile.toLowerCase().endsWith('.png')||
    path.isAbsolute(relativeFile)||relativeFile.includes('\\')||relativeFile.split('/').includes('..')){
    throw Error('Invalid PNG path for asset: '+id);
   }
   const file=fs.realpathSync(path.join(directory,relativeFile));
   const relative=path.relative(directory,file);
   if(relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('PNG path escapes assets directory: '+id);
   const bytes=fs.readFileSync(file);
   if(bytes.length<33||!bytes.subarray(0,8).equals(pngSignature)||
    bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR')throw Error('Invalid PNG: '+id);
   if(!Number.isInteger(width)||width<=0||!Number.isInteger(height)||height<=0||
    bytes.readUInt32BE(16)!==width||bytes.readUInt32BE(20)!==height)
     throw Error('PNG dimensions do not match manifest: '+id);
   const model=asset.category==='vehicles'?{width,height,renderWidth,renderHeight,anchor,lights}:undefined;
   loaded.set(id,{format:'png',width,height,orientation,renderWidth,renderHeight,anchor,
    src:'data:image/png;base64,'+bytes.toString('base64'),model});
  }
 }
 return {data:{slots:story.assets,images:Object.fromEntries(loaded)},svgAssets};
}
const escapeHTML=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function generate(file,out){
 const s=validate(JSON.parse(fs.readFileSync(file,'utf8')));
 const engine=path.join(root,'engine');
 const {shell='friendship',size=portrait,boundaries=shortScenes,canvasLabel=s.title,description}=templates[s.template];
 const [width,height]=size;
 const duration=boundaries.at(-1);
 const totalTime=Math.floor(duration/60)+':'+String(duration%60).padStart(2,'0');
 const escapeAttribute=value=>escapeHTML(value).replaceAll('"','&quot;');
 const shellValues={
  title:escapeHTML(s.title),width,height,totalTime,seekMax:duration*100,
  canvasLabel:escapeAttribute(canvasLabel),
  description:description?'<meta name="claude:search" content="'+escapeAttribute(description)+'">':''
 };
 const head=fs.readFileSync(path.join(engine,shell+'.html'),'utf8')
  .replace(/{{(\w+)}}/g,(_,key)=>shellValues[key]);
 const js=fs.readFileSync(path.join(engine,s.template+'.js'),'utf8')
  .replace(/^\/\/ @include ([a-z-]+)\n/gm,(_,name)=>fs.readFileSync(path.join(engine,'shared',name+'.js'),'utf8'));
 const assets=embedAssets(s);
 const vehicleRenderer=assets&&Object.values(assets.data.images).some(asset=>asset.model)
  ? fs.readFileSync(path.join(engine,'shared','vehicle-sprites.js'),'utf8') : '';
 const animation=assets
  ? embeddedSvgSources(assets.svgAssets)+vehicleRenderer+
    fs.readFileSync(path.join(engine,'asset-renderer.js'),'utf8')+
    fs.readFileSync(path.join(engine,'asset-loader.js'),'utf8')+
    'startWithEmbeddedAssets('+JSON.stringify(assets.data).replaceAll('<','\\u003c')+
    ', function (drawEmbeddedPng, drawEmbeddedVehicle, drawEmbeddedAsset) {\n'+js+'\n});'
  : js;
 const data=JSON.stringify(s).replaceAll('<','\\u003c');
 fs.mkdirSync(path.dirname(out),{recursive:true});
 const timing='const DURATION = '+duration+';\n'+
  (boundaries===shortScenes?'':'const FINAL_START = '+boundaries.at(-2)+';\n');
 fs.writeFileSync(out,head+'<script>\nconst STORY='+data+';\n'+timing+animation+'\n</script></body></html>');
 return out;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{const arg=process.argv[2];if(!arg)throw Error('Usage: node generate.mjs stories/friendship.json [output.html]');const file=path.resolve(arg);const name=path.basename(file,'.json');const out=path.resolve(process.argv[3]||path.join(root,'exports',(name==='reduce-pollution'?'Reduce-Pollution':name)+'.html'));console.log(generate(file,out));}catch(e){console.error(e.message);process.exitCode=1;}}
