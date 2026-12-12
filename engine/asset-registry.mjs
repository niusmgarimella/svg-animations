import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as characters from '../assets/svg/characters.js';
import * as expressions from '../assets/svg/expressions.js';
import * as environment from '../assets/svg/environment.js';
import * as traffic from '../assets/svg/traffic.js';
import * as objects from '../assets/svg/objects.js';

const directory=fileURLToPath(new URL('../assets/',import.meta.url));
const modules={characters,expressions,environment,traffic,objects};
export {svgMarkup, svgProperties} from '../assets/svg/components.js';

export function loadAssetRegistry() {
  const manifest=JSON.parse(fs.readFileSync(path.join(directory,'manifest.json'),'utf8'));
  const vehicles=JSON.parse(fs.readFileSync(path.join(directory,manifest.vehicleManifest),'utf8'));
  const entries=new Map();
  for(const [id,asset] of Object.entries(manifest.png)){
    entries.set(id,{...asset,format:'png',properties:{}});
  }
  for(const [id,asset] of Object.entries(vehicles)){
    entries.set(id,{...asset,category:'vehicles',format:'png',properties:{},
      file:path.join(path.dirname(manifest.vehicleManifest),asset.file)});
  }
  for(const [id,asset] of Object.entries(manifest.svg)){
    const implementation=modules[asset.category]?.[asset.template];
    if(typeof implementation!=='function')throw Error('Unknown SVG template for '+id);
    const properties=Object.fromEntries(asset.properties.map(key=>{
      if(!Object.hasOwn(manifest.properties,key))throw Error('Unknown SVG property for '+id+': '+key);
      return [key,manifest.properties[key]];
    }));
    entries.set(id,{...asset,format:'svg',properties,template:asset.category+'/'+asset.template,implementation});
  }
  for(const asset of entries.values()){
    if(typeof asset.actorViews!=='string')continue;
    const profile=manifest.actorViews?.[asset.actorViews];
    if(!Object.hasOwn(manifest.actorViews??{},asset.actorViews))
      throw Error('Unknown actor view profile for '+asset.id+': '+asset.actorViews);
    asset.actorViews=profile;
  }
  return entries;
}

export function embeddedSvgSources(assets, includeHelpers=false) {
  const selected=new Map();
  for(const asset of assets)selected.set(asset.template,asset.implementation);
  if(!selected.size&&!includeHelpers)return '';
  const helper=fs.readFileSync(path.join(directory,'svg','components.js'),'utf8').replace(/^export /gm,'');
  const templates=Array.from(selected,([key,implementation])=>
    JSON.stringify(key)+':'+implementation.toString());
  return helper+'\nconst SVG_TEMPLATES={'+templates.join(',\n')+'};\n';
}
