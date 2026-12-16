import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {embeddedSvgSources, loadAssetRegistry, readAssetFile, svgProperties} from './engine/asset-registry.mjs';
import {builderReadSvg} from './assets/static-artwork.js';
import {compileAnimationStory} from './engine/core/animation-engine.js';
import {bundleIndependentMotion} from './scripts/bundle-independent-motion.mjs';

export const interactionSources = [
 'interactions/interaction-registry.js','interactions/interaction-anchors.js','interactions/interaction-constraints.js',
 'interactions/interaction-handlers.js','extensions/interaction-engine.js'
];
import {createRunningTrackProfile} from './engine/running-track.js';
const root=path.dirname(fileURLToPath(import.meta.url));
const shortScenes=[0,5,10,15,20,25,30];
const portrait=[1080,1920];
const templates={
 'scene-engine':{script:'scene-player.js'},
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
const str=x=>typeof x==='string'&&x.trim().length>0&&x.length<=250;
const validVoice=voice=>['en-IN','en-US','en-GB','te-IN'].includes(voice?.lang)&&['male','female'].includes(voice?.gender);
const sceneProfiles={'running-track':'running-track.js'};
const sceneProfileFactories={'running-track':createRunningTrackProfile};
const sceneRegistry=(story,registry)=>registry??(
 Object.keys(story.assets??{}).length||story.actors?.length?loadAssetRegistry():undefined
);

export function validate(s,registry){
 if(s?.template==='scene-engine'){
  compileAnimationStory(s,{registry:sceneRegistry(s,registry),profiles:sceneProfileFactories});
  return s;
 }
 if(!s||typeof s.template!=='string'||!Object.hasOwn(templates,s.template)||!str(s.title))throw Error('Invalid template or title');
 if(!validVoice(s.voice))throw Error('Invalid voice');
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
function embedAssets(story,registry,requirements,directory){
 const embeddedSlots=requirements?.slots??{...story.assets};
 const assignments=[...Object.entries(embeddedSlots),...(requirements?.ids??[]).map(id=>['',id])];
 const decodeIds=new Set(Object.values(embeddedSlots).map(selection=>typeof selection==='string'?selection:selection.id));
 if(!assignments.length)return '';
 registry??=loadAssetRegistry(directory);
 const slots=templates[story.template]?.slots;
 const loaded=new Map(), svgAssets=[];
 for(const [slot,selection] of assignments){
  const {id,config}=typeof selection==='string'?{id:selection}:selection;
  const asset=registry.get(id);
  if(!asset)throw Error('Unknown asset: '+id);
  const requirement=slots?.[slot];
  if(asset.format==='svg'){
   if(slots){
    if(requirement!==asset.category)throw Error('Invalid SVG category for '+slot+': '+id);
    svgProperties(asset,config);
   }
   if(!loaded.has(id)){
    const {implementation,file,...data}=asset;
    if(decodeIds.has(id)){
     if(implementation)svgAssets.push(asset);
     else{
      const svg=builderReadSvg(new TextDecoder('utf-8',{fatal:true}).decode(readAssetFile(directory,asset)));
      if(svg.width!==asset.width||svg.height!==asset.height)throw Error('SVG dimensions do not match manifest: '+id);
      data.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg.markup);
     }
    }
    loaded.set(id,data);
   }
   continue;
  }
  if(slots){
   if(config!==undefined)throw Error('PNG configuration is unsupported: '+id);
   const allowed=requirement==='fixed'?['fixed']:requirement==='directional'?headings:[];
   if(!allowed.includes(asset.orientation))throw Error('Invalid orientation for '+slot+': '+id);
   if(asset.category==='vehicles'&&!vehicleTypes[slot]?.includes(asset.type))throw Error('Invalid vehicle type for '+slot+': '+id);
   if(asset.category==='legacy'&&['trafficCar','motorcycle','rickshaw','bus','bicycle'].includes(slot))throw Error('Vehicle asset required for '+slot);
  }
  if(!loaded.has(id)){
   if(!decodeIds.has(id)){
    const {id,format,category,properties,actorViews,orientation,width,height,renderWidth,renderHeight,anchor,interactionAnchors}=asset;
    loaded.set(id,{id,format,category,properties,actorViews,orientation,width,height,renderWidth,renderHeight,anchor,interactionAnchors});
    continue;
   }
   const {width,height,orientation,renderWidth,renderHeight,anchor,lights}=asset;
   const bytes=readAssetFile(directory,asset);
   if(bytes.length<33||!bytes.subarray(0,8).equals(pngSignature)||
    bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR')throw Error('Invalid PNG: '+id);
   if(!Number.isInteger(width)||width<=0||!Number.isInteger(height)||height<=0||
    bytes.readUInt32BE(16)!==width||bytes.readUInt32BE(20)!==height)
     throw Error('PNG dimensions do not match manifest: '+id);
   const model=asset.category==='vehicles'?{width,height,renderWidth,renderHeight,anchor,lights}:undefined;
   const actorMetadata=requirements?{id,category:asset.category,properties:asset.properties,actorViews:asset.actorViews,
    interactionAnchors:asset.interactionAnchors}:{};
   loaded.set(id,{...actorMetadata,format:'png',width,height,orientation,renderWidth,renderHeight,anchor,
    src:'data:image/png;base64,'+bytes.toString('base64'),model});
  }
 }
 return {data:{slots:embeddedSlots,images:Object.fromEntries(loaded)},svgAssets};
}
const escapeHTML=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function storyOutputInfo(story, compiled){
 const {size=portrait,boundaries=shortScenes}=templates[story.template];
 if(story.template==='scene-engine'){
  const {width,height}=story.resolution;
  return {width,height,duration:compiled?.scene.duration??story.timeline?.duration??story.scenes.at(-1).end};
 }
 return {width:size[0],height:size[1],duration:boundaries.at(-1)};
}
function buildStoryHtml(s,{assetDirectory=path.join(root,'assets'),capture=false}={}){
 const generic=s?.template==='scene-engine';
 const registry=generic&&(Object.keys(s.assets??{}).length||s.actors?.length)?loadAssetRegistry(assetDirectory):undefined;
 const compiled=generic?compileAnimationStory(s,{registry,profiles:sceneProfileFactories}):undefined;
 const {actors,motion,timeline,camera,interaction,requirements}=compiled??{};
 if(!generic)validate(s);
 const engine=path.join(root,'engine');
 const {shell='friendship',script=s.template+'.js',boundaries=shortScenes,canvasLabel=s.title,description}=templates[s.template];
 const {width,height,duration}=storyOutputInfo(s,compiled);
 const totalTime=Math.floor(duration/60)+':'+String(Math.floor(duration%60)).padStart(2,'0');
 const escapeAttribute=value=>escapeHTML(value).replaceAll('"','&quot;');
 const shellValues={
  title:escapeHTML(s.title),width,height,totalTime,seekMax:Math.ceil(duration*100),
  frameRatio:generic?height+'/'+width:'16/9',canvasRatio:generic?width+'/'+height:'9/16',
  frameHint:generic?'Click Play to start.':'Click Play to start animation and audio. 9:16 frame, ready for screen recording.',
  canvasLabel:escapeAttribute(canvasLabel),
  speedControl:timeline||generic&&s.playback?'<label>Speed <select id="speed" aria-label="Playback speed"></select></label>':'',
  advancedControls:generic&&s.playback?'<div class="row"><button class="s" id="stop">Stop</button>'+
   '<button class="s" id="previous-frame">Previous frame</button><button class="s" id="next-frame">Next frame</button>'+
   '<label>Volume <input id="volume" type="range" min="0" max="1" step="0.05" value="1"></label>'+
   '<label><input id="repeat-playback" type="checkbox"> Loop</label></div>':'',
  description:description?'<meta name="claude:search" content="'+escapeAttribute(description)+'">':''
 };
 const head=capture?`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; img-src data:">
</head><body>`:fs.readFileSync(path.join(engine,shell+'.html'),'utf8')
  .replace(/{{(\w+)}}/g,(_,key)=>shellValues[key]);
 const sharedSource=name=>fs.readFileSync(path.join(engine,'shared',name+'.js'),'utf8').replace(/^export /gm,'');
 const inline=file=>fs.readFileSync(path.join(engine,file),'utf8')
  .replace(/^import .*\n/gm,'').replace(/^export /gm,'');
 const profile=generic&&s.profile?inline(sceneProfiles[s.profile]):'';
 const source=fs.readFileSync(path.join(engine,script),'utf8');
 const hasSound=timeline?.hasActions('sound');
 const audio=!capture&&(hasSound||timeline?.hasActions('music'))?sharedSource('timeline-audio').split('// Road templates supply')[0]+
  (hasSound?sharedSource('sound-effects'):''):'';
 const js=audio+'\n'+profile+'\n'+(capture?inline('video/capture-host.js'):source)
  .replace(/^\/\/ @include ([a-z-]+)\n/gm,(_,name)=>sharedSource(name));
 const assets=embedAssets(s,registry,requirements,assetDirectory);
 const vehicleRenderer=!generic&&assets&&Object.values(assets.data.images).some(asset=>asset.model)
  ? inline('shared/vehicle-sprites.js') : '';
 const artwork=assets?embeddedSvgSources(assets.svgAssets,Object.values(assets.data.images).some(asset=>asset.format==='svg'))+
  vehicleRenderer+inline('asset-renderer.js')+inline('asset-loader.js'):'';
 const artworkData=JSON.stringify(assets?.data??{images:{},slots:{}}).replaceAll('<','\\u003c');
 const animation=generic?artwork+'const ANIMATION_ARTWORK='+artworkData+';\n'+js:
  assets?artwork+'startWithEmbeddedAssets('+artworkData+
   ', function (drawEmbeddedPng, drawEmbeddedVehicle, drawEmbeddedAsset, embeddedImages) {\n'+js+'\n});':js;
 const data=JSON.stringify(s).replaceAll('<','\\u003c');
 const narrationAudio=generic&&!capture&&s.narrationAudio?
  'const EMBEDDED_NARRATION = "data:audio/wav;base64,'+
    fs.readFileSync(path.join(root,'assets','audio',s.narrationAudio)).toString('base64')+'";\n':'';
 const animationCore=generic?sharedSource('typography')+inline('core/animation-engine.js'):'';
 const sceneCore=generic?inline('core/scene-engine.js'):'';
 const actorCore=actors?inline('core/actor-engine.js'):'';
 const rigCore=generic&&s.actors?.some(actor=>actor.rig!==undefined)?
  ['character-presets','character-appearance-presets','character-rig','character-poses','character-renderer']
   .map(name=>inline('characters/'+name+'.js')).join('\n')+
   (s.actors.some(actor=>actor.rig?.renderer==='stick')?inline('characters/renderers/stick.js'):'')+
   (s.actors.some(actor=>actor.rig&&[undefined,'rounded'].includes(actor.rig.renderer))?
    inline('characters/renderers/rounded.js'):''):'';
 const motionCore=camera||timeline||motion?sharedSource('braking')+
  bundleIndependentMotion()+inline('core/motion-engine.js'):'';
 const cameraCore=camera?inline('core/camera-engine.js'):'';
 const interactionCore=interaction?interactionSources.map(inline).join('\n'):'';
 const timelineSource=source.includes('// @include player-controls')
  ?fs.readFileSync(path.join(engine,'core','timeline-engine.js'),'utf8').replace(/^import .*\n/gm,'').replace(/^export /gm,''):'';
 const timelineCore=timeline?timelineSource:timelineSource.split('// The exporter shares the clock')[0];
 const timing='const DURATION = '+duration+';\n'+
  (boundaries===shortScenes?'':'const FINAL_START = '+boundaries.at(-2)+';\n');
 const html=head+'<script>\nconst STORY='+data+';\n'+timing+narrationAudio+rigCore+sceneCore+actorCore+motionCore+timelineCore+cameraCore+interactionCore+animationCore+animation+'\n</script></body></html>';
 const sceneBoundaries=capture?(timeline?.scenes??s.scenes).map(({id,start,end})=>({id,start,end})):undefined;
 return {html,width,height,duration,...(sceneBoundaries&&{sceneBoundaries})};
}

export function buildVideoCaptureHost(story,{assetDirectory}={}){
 if(story?.template!=='scene-engine')throw Error('Video export requires a Scene Engine story (template: scene-engine).');
 return buildStoryHtml(story,{assetDirectory,capture:true});
}

export function describeVideoStory(story,{assetDirectory=path.join(root,'assets')}={}){
 if(story?.template!=='scene-engine')throw Error('Video export requires a Scene Engine story (template: scene-engine).');
 const registry=(Object.keys(story.assets??{}).length||story.actors?.length)?loadAssetRegistry(assetDirectory):undefined;
 const compiled=compileAnimationStory(story,{registry,profiles:sceneProfileFactories});
 const sceneBoundaries=(compiled.timeline?.scenes??story.scenes).map(({id,start,end})=>({id,start,end}));
 return {...storyOutputInfo(story,compiled),sceneBoundaries};
}

export function generate(file,out,{assetDirectory}={}){
 const {html}=buildStoryHtml(JSON.parse(fs.readFileSync(file,'utf8')),{assetDirectory});
 fs.mkdirSync(path.dirname(out),{recursive:true});
 fs.writeFileSync(out,html);
 return out;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{const arg=process.argv[2];if(!arg)throw Error('Usage: node generate.mjs stories/friendship.json [output.html]');const file=path.resolve(arg);const name=path.basename(file,'.json');const out=path.resolve(process.argv[3]||path.join(root,'exports',(name==='reduce-pollution'?'Reduce-Pollution':name)+'.html'));console.log(generate(file,out));}catch(e){console.error(e.message);process.exitCode=1;}}
