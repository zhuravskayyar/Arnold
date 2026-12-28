import * as T from './arnold-three.js';
// Hand-shaped, repeatable 32-bit pixel materials. The surface details belong in
// UV textures on the actual 3D furniture, rather than a fullscreen noise filter.
const N=64, cache=new Map();const fract=x=>x-Math.floor(x), hash=(x,y,i)=>fract(Math.sin(x*127.1+y*311.7+i*47.3)*43758.5453);
function tex(kind){if(cache.has(kind))return cache.get(kind);const a=new Uint8Array(N*N*4);for(let y=0;y<N;y++)for(let x=0;x<N;x++){let k=(x+y*N)*4,v=235;const rnd=hash(x,y,3)-.5;switch(kind){case 'wood':{const warp=Math.sin(x*.19+Math.sin(y*.19)*1.5)*.8+Math.sin(x*.043+y*.11)*2;const grain=Math.sin((y+warp)*1.55);const streak=hash(x>>3,y,7);v=232+7*grain+(streak-.5)*16+(rnd*5);if(grain<-.9&&streak<.4)v-=10;break}case 'cloth':v=232+((x%4===0)=== (y%4===0)?-6:5)+rnd*10;break;case 'plaster':v=240+rnd*7+(hash(x>>3,y>>3,4)-.5)*8;break;case 'stone':v=229+(hash(x>>3,y>>3,5)-.5)*18+rnd*8;break;case 'leaf':v=228+(hash(x>>2,y>>2,9)-.5)*27+rnd*8;break;case 'soil':v=214+(hash(x>>2,y>>2,9)-.5)*35+rnd*10;break;}v=Math.max(174,Math.min(255,Math.round(v/4)*4));a[k]=a[k+1]=a[k+2]=v;a[k+3]=255;}const map=new T.DataTexture(a,N,N,T.RGBAFormat);map.colorSpace=T.SRGBColorSpace;map.magFilter=T.NearestFilter;map.minFilter=T.NearestMipmapLinearFilter;map.generateMipmaps=true;map.wrapS=map.wrapT=T.RepeatWrapping;map.needsUpdate=true;map.name='pixel-'+kind;cache.set(kind,map);return map;}
const woods=new Set(['986842','af8358','614a37','654130','514136','d19c63','c3a17d','c9aa87','c2a180','c6a484','bf9e7a','c7a784','9a7049','9f7650','b49372','c0a078','a97d54','9f7550','7f5a3b']);
const fabrics=new Set(['52667c','343b47','cbb892','a69b7a','4c5c6e','e4cfa8','6d8070','c09588','795453','e79170','a5513e','3e5264','54766e','839d8c','67877b','416e63']);const plasters=new Set(['f2e5ce','e9dfca','fef5dc','ffefcf','d9ccb4','f2eee2']);
// Finely scaled world-space grain on merged vertex-coloured geometry. Shared
// materials stay batched; this adds texture without hundreds of new draw calls.
function pixelMaterialShader(m){if(m.userData.hqPixelSurface)return false;m.userData.hqPixelSurface=true;const prior=m.onBeforeCompile;m.onBeforeCompile=function(shader,renderer){prior?.call(this,shader,renderer);shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 hqSurface;').replace('#include <begin_vertex>',`#include <begin_vertex>
vec4 hqP=vec4(transformed,1.0);
#ifdef USE_INSTANCING
hqP=instanceMatrix*hqP;
#endif
hqSurface=(modelMatrix*hqP).xyz;`);shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 hqSurface;
float hqHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
`).replace('#include <color_fragment>',`#include <color_fragment>
vec3 sc=pow(clamp(diffuseColor.rgb,vec3(.001),vec3(1.)),vec3(.4545));
vec3 grid=floor(hqSurface*34.); float px=hqHash(grid);
float warm=smoothstep(.03,.13,sc.r-sc.b)*smoothstep(.10,.24,sc.r)*(1.-smoothstep(.73,.92,sc.r));
float plant=smoothstep(.035,.12,sc.g-sc.r)*smoothstep(.02,.12,sc.g-sc.b);
float cloth=(1.-warm)*(1.-plant)*(1.-smoothstep(.57,.84,max(sc.r,max(sc.g,sc.b))));
float warp=sin(grid.x*.10+grid.y*.11)*1.7;float wood=.055*sin((grid.z+warp+grid.y*.31)*1.31)+.03*(hqHash(vec3(floor(grid.x*.14),grid.z,grid.y))-.5);
float weave=(mod(grid.x+grid.z+grid.y,4.)<1.?-.045:.018);
float fleck=(px-.5)*.045;
float shade=1.+warm*wood+cloth*weave+plant*(hqHash(floor(grid*.33))-.5)*.12+fleck;
diffuseColor.rgb*=clamp(shade,.85,1.12);`);};m.customProgramCacheKey=()=> 'HQ13_PIXEL_SURFACE';m.needsUpdate=true;return true;}
export function applyPixelMaterials(root){let n=0;const mats=new Set();root.traverse(o=>{if(!o.isMesh)return;const m=o.material;if(!m?.isMeshStandardMaterial||m.map||m.transparent)return;mats.add(m)});for(const m of mats){if(m.vertexColors){n+=+pixelMaterialShader(m);continue;}const hex=m.color.getHexString(T.SRGBColorSpace);const c=new T.Color('#'+hex),hsl={};c.getHSL(hsl);let kind=null;if(woods.has(hex))kind='wood';else if(fabrics.has(hex))kind='cloth';else if(plasters.has(hex))kind='plaster';else if(hsl.h>.17&&hsl.h<.38&&hsl.s>.16&&hsl.l<.58)kind='leaf';else if(hsl.h>.02&&hsl.h<.14&&hsl.s>.15&&hsl.l<.56)kind='wood';else if(hsl.s<.17&&hsl.l>.24&&hsl.l<.75)kind='stone';if(kind){m.map=tex(kind);m.roughness=Math.max(m.roughness,.85);m.needsUpdate=true;n++;}}return n;}
export function makePixelAtmosphere(scene){scene.background=new T.Color('#c9c8b3');const hemi=new T.HemisphereLight('#ffe3b7','#8fa8a1',1.18);const key=new T.DirectionalLight('#ffd29a',1.85);key.position.set(-11,20,17);const fill=new T.DirectionalLight('#bfdfdd',.28);fill.position.set(13,10,-10);scene.add(hemi,key,fill);return {hemi,key,fill};}
