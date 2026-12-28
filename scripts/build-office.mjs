import {readFile,readdir,mkdir,writeFile,rm,cp} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const dst=resolve(root,'dist');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary','.ahq':'application/octet-stream'};
const assets={};
for(const name of (await readdir(resolve(root,'web'))).sort()){
 const ext=name.slice(name.lastIndexOf('.'));if(!types[ext])continue;
 if(!/^[a-zA-Z0-9._-]+$/.test(name))throw Error('unsafe asset name');
 const b=ext==='.png'||ext==='.webp'||ext==='.glb'||ext==='.ahq';
 assets['/'+name]=[types[ext],await readFile(resolve(root,'web',name),b?'base64':'utf8'),b];
}
for(const name of ['index.html','base.css','data.js','shell.js','roles.js','office-layout.js','office.js','office.css','office-room-pixel.webp','camera.js','camera.css','assign.js','assign.css','office-shell.css','office-fun.js','office-fun.css','dialogue.js','dialogue.css','monitor.js','monitor.css','monitor-home.html','monitor-home.js','arnold-r02.glb','arnold-r02-atlas.png','arnold-actor.js','arnold-model.js','arnold-three.js','incubator.html','inc-ui.css','inc-runtime.js','inc-ground.js','inc-upper.js','inc-yard.js','inc-people.js','inc-rigged.js','inc-pixel-style.js','inc-dialogue-state.js','inc-behavior.js',...['Oskar','Nestor','Lin','Samir','Daniel','Maya','Ivo'].map(n=>'inc-model-'+n+'.ahq'),'inc-render-ground.webp','inc-render-upper.webp','inc-render-yard.webp',...['arnold','mira','taras','leia','noks','bit','sova'].map(id=>'sprite-'+id+'.png')])if(!assets['/'+name])throw Error('missing '+name);
const stripLocalImports=s=>s.replace(/^import .* from '\.\/(?:rp|voice|rp-gate|rp-series)\.js';\r?\n/gm,'');
const inline=s=>s.replaceAll('export function ','function ').replaceAll('export async function ','async function ').replaceAll('export class ','class ');
const api=stripLocalImports(await readFile(resolve(root,'worker/api.js'),'utf8'));
const rp=inline(stripLocalImports(await readFile(resolve(root,'worker/rp.js'),'utf8')).replace('const ROLES =','const RP_ROLES =').replace('ROLES.has','RP_ROLES.has'));
const voice=inline(stripLocalImports(await readFile(resolve(root,'worker/voice.js'),'utf8')));
const rpGate=inline(await readFile(resolve(root,'worker/rp-gate.js'),'utf8')).replaceAll('export const ','const ');
if(!api.includes('export async function api'))throw Error('API export missing');
const rpSeries=inline(await readFile(resolve(root,'worker/rp-series.js'),'utf8')).replaceAll('export const ','const ');
const worker=rpSeries+'\n'+rpGate+'\n'+voice+'\n'+rp+'\n'+api+'\nconst WEB_ASSETS='+JSON.stringify(assets)+';\n'+`
export default {
 async fetch(request,env,ctx){
  const u=new URL(request.url);
  if(u.pathname.startsWith('/api/')) return (await api(request,env)) || new Response('Not found',{status:404});
  const path=u.pathname==='/'?'/incubator.html':u.pathname;
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
  const entry=Object.hasOwn(WEB_ASSETS,path)?WEB_ASSETS[path]:null;
  if(!entry)return new Response('Not found',{status:404});
  const body=request.method==='HEAD'?null:entry[2]?Uint8Array.from(atob(entry[1]),c=>c.charCodeAt(0)):entry[1];
  return new Response(body,{headers:{'content-type':entry[0],'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin'}});
 }
};
`;
await rm(dst,{recursive:true,force:true});await mkdir(resolve(dst,'server'),{recursive:true});await mkdir(resolve(dst,'.openai'),{recursive:true});
await writeFile(resolve(dst,'server/index.js'),worker);try{await cp(resolve(root,'.openai/hosting.json'),resolve(dst,'.openai/hosting.json'));}catch(e){if(e.code!=='ENOENT')throw e;}
await cp(resolve(root,'drizzle'),resolve(dst,'drizzle'),{recursive:true});
console.log('Worker built with',Object.keys(assets).length,'assets and D1 schema');
