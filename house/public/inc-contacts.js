// Authored palms belong to physical prop meshes. No prop point is synthesized
// from a bounding box: missing anchors mean no hand contact animation.
import {Vector3,Quaternion} from './arnold-three.js';
const aliases={type:['type','work'],work:['work','type','check'],check:['check','work','inspect'],door:['door','reach'],reach:['reach','door'],wash:['wash','shower'],shower:['shower','wash'],inspect:['inspect','check','tools','reach'],tools:['tools','repair','inspect'],repair:['repair','tools','check'],phone:['phone','reach'],read:['read','reach'],console:['console','check'],look:['look','inspect'],kneel:['kneel','read','reach'],sit:['sit','reach']};
const finite=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
function position(node,point){
 if(point?.isObject3D)return point.getWorldPosition(new Vector3()).toArray();
 if(!finite(point))return null;
 return node.localToWorld(new Vector3(...point)).toArray();
}
function normal(node,point,n){
 if(!finite(n))return null;
 const frame=point?.isObject3D?point:node;
 return new Vector3(...n).applyQuaternion(frame.getWorldQuaternion(new Quaternion())).normalize().toArray();
}
export function resolveContacts(item,pose,blend=1,seatId=null){
 const obj=item?.object,all=obj?.userData?.hqSeatContacts?.[seatId]||obj?.userData?.hqContacts;
 if(!obj?.isObject3D||!all)return null;
 const a=(aliases[pose]||[pose]).map(k=>all[k]).find(x=>x&&typeof x==='object');if(!a)return null;
 obj.updateWorldMatrix(true,true);
 const v={blend:Math.max(0,Math.min(1,blend))};
 for(const k of ['left','right']){
  const p=position(obj,a[k]);if(!p)continue;v[k]=p;
  const n=normal(obj,a[k],a[k+'Normal']);if(n)v[k+'Normal']=n;
  if(Number.isFinite(a[k+'Weight']))v[k+'Weight']=Math.max(0,Math.min(1,a[k+'Weight']));
 }
 return v.left||v.right?v:null;
}
export function contactCenter(c){
 if(!c)return null;const p=[c.left,c.right].filter(finite);
 return p.length?p.reduce((a,b)=>a.map((x,i)=>x+b[i]/p.length),[0,0,0]):null;
}
