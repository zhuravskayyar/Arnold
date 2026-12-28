import {generateScene,names,providerOptions} from '../sitcom/engine.mjs';
const [provider='nvidia',topic,model]=process.argv.slice(2);
if(provider==='--models'){console.log(providerOptions);process.exit(0)}
try{const result=await generateScene({provider,topic,model});console.log(`${result.model} · ${result.elapsedMs} ms\n${result.scene.topic}\n`);for(const l of result.scene.lines)console.log(`${names[l.role]}: ${l.text}`)}catch(e){console.error('Generation failed:',e.message);process.exitCode=1;}
