import {timingSafeEqual} from 'node:crypto';
import {generateScene} from '../sitcom/engine.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method==='GET')return res.status(200).json({ready:!!process.env.SITCOM_ACCESS_TOKEN&&!!(process.env.NVIDIA_API_KEYS||process.env.OPENROUTER_API_KEYS),textOnly:true});
 if(req.method!=='POST')return res.status(405).json({error:'method_not_allowed'});
 // No public, anonymous route that can spend the owner's API quota.
 const wanted=process.env.SITCOM_ACCESS_TOKEN;
 if(!wanted)return res.status(503).json({error:'access_not_configured'});
 const received=req.headers.authorization||'';const a=Buffer.from(received),b=Buffer.from('Bearer '+wanted);
 if(a.length!==b.length||!timingSafeEqual(a,b))return res.status(401).json({error:'unauthorized'});
 try{const body=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!body||JSON.stringify(body).length>6000)return res.status(400).json({error:'invalid_input'});return res.status(200).json(await generateScene(body));}
 catch(e){const safe=/^(?:invalid_|model_not_|provider_not_|upstream_)[a-z0-9_]+$/.test(e.message)?e.message:'generation_failed';return res.status(safe.startsWith('upstream_')?502:400).json({error:safe});}
}
