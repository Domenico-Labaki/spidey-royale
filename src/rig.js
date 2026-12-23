import * as T from 'three'
import defs from './bones.json' with {type:'json'}
import {textile} from './suit.js'
import {webMask,catGear} from './masks.js'
import {equipVenom} from './venom.js'
import {equipGoblin} from './goblin.js'
import {clamp} from './island.js'
const {sin,cos,PI}=Math,V=T.Vector3,Q=T.Quaternion
const data=await (await fetch(import.meta.env.BASE_URL+'suit.bin')).arrayBuffer()
const [count,indices]=new Uint32Array(data,0,2)
const pool=new Map()
function outfit(k){
 if(pool.has(k))return pool.get(k)
 const shape=k===1?1:k===2?2:0
 const pos=new Float32Array(new Int16Array(data,8+6*count*shape,count*3)).map(v=>v/10000)
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(pos,3))
 const index=new Uint16Array(data,8+26*count,indices)
 if(k===1||k===4)g.setIndex(new T.BufferAttribute(index,1))
 else{
  const tris=[]
  for(let i=0;i<indices;i+=3){
   const a=index[i],b=index[i+1],c=index[i+2]
   if((pos[a*3+1]+pos[b*3+1]+pos[c*3+1])/3<1.756)tris.push(a,b,c)
  }
  g.setIndex(tris)
 }
 g.setAttribute('skinIndex',new T.Uint8BufferAttribute(new Uint8Array(data,8+18*count,count*4),4))
 const weights=new Float32Array(new Uint8Array(data,8+22*count,count*4))
 for(let i=0;i<weights.length;i+=4){
  const sum=weights[i]+weights[i+1]+weights[i+2]+weights[i+3]||1
  for(let j=0;j<4;j++)weights[i+j]/=sum
 }
 g.setAttribute('skinWeight',new T.BufferAttribute(weights,4));g.computeVertexNormals()
 const entry={geo:g,material:textile(k),shape}
 pool.set(k,entry);return entry
}
function lamp(hand){
 const q=new T.Group();hand.add(q)
 const grip=new T.Mesh(new T.CylinderGeometry(.016,.021,.48,9),new T.MeshStandardMaterial({color:0x744526}))
 grip.rotation.x=.63;q.add(grip)
 for(let j=0;j<4;j++){
  const m=new T.Mesh(new T.OctahedronGeometry(.078-j*.009),new T.MeshBasicMaterial({color:[0xff5a14,0xffbd32,0xffe069,0xff8626][j]}))
  m.position.set(.034*sin(j*2),.28+j*.018,.156+.03*cos(j));q.add(m)
 }
 q.position.set(.046,-.087,.077);q.visible=false;return q
}
export function rig(k,bandit=false,detail=false){
 if(bandit)k=4
 const {geo,material,shape}=outfit(k),root=new T.Group(),body=new T.Group()
 root.add(body)
 const bones={},pivots={}
 for(const [name,_,...poses] of defs){bones[name]=new T.Bone();bones[name].name=name;pivots[name]=new V(...poses[shape])}
 for(const [name,parent] of defs){
  const bone=bones[name];bone.position.copy(pivots[name])
  if(parent){bones[parent].add(bone);bone.position.sub(pivots[parent])}
  else body.add(bone)
 }
 const skin=new T.SkinnedMesh(geo,material);skin.frustumCulled=false
 body.add(skin);root.updateMatrixWorld(true)
 const skeleton=new T.Skeleton(Object.values(bones));skin.bind(skeleton)
 const {pelvis,spine_01,spine_02,spine_03,neck_01,head}=bones
 let update=null
 if(k===0)webMask(head,detail)
 if(k===1)update=catGear(bones,detail)
 if(k===2)update=equipVenom(bones,body,detail)
 if(k===3)update=equipGoblin(bones,body,detail)
 if(k===2)body.scale.set(1.24,1.08,1.17)
 if(k===1)body.scale.set(.97,.973,.98)
 const flame=bandit?null:lamp(bones.hand_r)
 const sides=[-1,1].map(s=>{
  const key=s===1?'l':'r'
  const [arm,fore,fist,leg,shin,foot]=['upperarm','lowerarm','hand','thigh','calf','foot'].map(n=>bones[n+'_'+key])
  const shoulder=fore.position.clone().normalize(),elbow=fist.position.clone().normalize()
  const armQ=new Q().setFromUnitVectors(shoulder,new V(0,-1,0))
  const foreQ=new Q().setFromUnitVectors(elbow.clone().applyQuaternion(armQ),new V(0,-1,0))
  const legQ=new Q().setFromUnitVectors(shin.position.clone().normalize(),new V(0,-1,0))
  const calfQ=new Q().setFromUnitVectors(foot.position.clone().normalize().applyQuaternion(legQ),new V(0,-1,0))
  const fingers=[]
  for(const digit of ['index','middle','ring','pinky'])for(let n=1;n<=3;n++)fingers.push(bones[digit+'_0'+n+'_'+key])
  return {s,arm,fore,fist,leg,shin,foot,armQ,foreQ,legQ,calfQ,fingers}
 })
 const rot=new Q(),angles=new T.Euler()
 const rotate=(bone,x,y,z)=>{bone.quaternion.premultiply(rot.setFromEuler(angles.set(x,y,z,'ZXY')))}
 const baseHeight=pelvis.position.y
 function pose(p,t,menu=false){
  const speed=clamp(Math.hypot(p.vx,p.vz)/15,0,1),run=!menu&&(p.ground||p.wall)?speed:0
  const air=!menu&&!p.ground&&!p.wall,grip=!!p.rope,board=k===3&&(menu||air||p.gliding)
  const wave=sin(t*13.7),breath=sin(2.2*t+k),a=p.action||0,phase=clamp(1-(p.anim||0)/(a===7?.62:.33),0,1)
  const hit=sin(phase**.66*PI)
  pelvis.position.y=baseHeight+.008*breath+run*(.043*Math.abs(wave)-.05)-(board?.132:menu?k===0?.12:k===2?.108:.052:air?.16:.025)
  pelvis.rotation.set(air&&!board?(grip?-.45:.51):0,menu?-.34:a===3?phase*PI*2:0,a===8?phase*PI*2:0)
  spine_01.rotation.set(menu?[.18,.015,.224,.15,0][k]:run*.22,menu?.04:0,0)
  spine_02.rotation.set((p.hit?-.32:.032)+breath*.012,menu?.08:wave*run*.22+(a===1||a===4?1:-1)*hit*.48,menu?-.078:0)
  spine_03.rotation.set(menu&&k===2?.12:.012,menu?.203:0,0)
  neck_01.rotation.x=air?-.18:menu?-.1:0
  head.rotation.set((menu?[.17,.24,-.05,.18,0][k]:-run*.15)+breath*.025,menu?.12+.084*sin(.61*t):0,menu?.064:0)
  for(const {s,arm,fore,fist,leg,shin,foot,armQ,foreQ,legQ,calfQ,fingers} of sides){
   const l=s<0
   let ax=.18+s*wave*run,az=s*.14,twist=s*.16,bend=-.39-.9*run
   let lx=-.2-s*wave*run*.99,knee=.33+run*Math.max(0,s*wave)*1.24,stance=s*.115
   if(air){
    ax=l?.63:-.53;az=s*1.1;bend=-.29;lx=l?-1.32:.36;knee=l?1.42:1.01;stance=s*.32
   }
   if(grip&&!l){ax=-2.81;az=.235;bend=-.11}
   if(board){lx=-.77;knee=1.1;stance=s*.35;ax=.13;az=s*1.12;bend=-.24}
   if(menu){
    ax=l?.39:-.23;az=s*(.25+.025*breath);bend=l?-.54:-.3
    lx=l?-.44:.18;knee=l?.7:.16;stance=s*.268
    if(k===0){ax=l?.72:-.87;bend=l?-.81:-.87;az=s*(l?.53:.56);lx=l?-1.12:.09;knee=l?1.33:.34;stance=s*.24}
    if(k===1){ax=l?-.08:.43;bend=l?-.49:-1.43;az=s*(l?.23:.51);twist=l?-.18:-.52;stance=s*.105}
    if(k===2){ax=l?-.16:-.5;az=s*.53;bend=-.94;lx=l?-.83:-.21;knee=l?1.06:.71;stance=s*.265}
    if(k===3){ax=l?.31:-.65;bend=l?-.48:-1.38;az=s*(l?.61:.31);lx=-.74;knee=1.1;stance=s*.32}
   }
   if(a===1||a===2||a===6){if(l===(a===2)){ax=-1.55*hit;az=s*.06;bend=-.14}else bend=-1.53}
   if(a===4&&!l){ax=-2.51*hit;bend=-.48}
   if(a===3&&l){lx=-1.83*hit;knee=.09}
   if(a===5){ax=-2.5+2.3*hit;bend=-.36}
   if(a===7){az=s*1.95;bend=-.31;ax=-.2}
   arm.quaternion.copy(armQ);rotate(arm,ax,twist,az)
   fore.quaternion.copy(armQ).multiply(foreQ);rotate(fore,bend,s*.04,0);fore.quaternion.premultiply(armQ.clone().invert())
   leg.quaternion.copy(legQ);rotate(leg,lx,0,stance)
   shin.quaternion.copy(calfQ);rotate(shin,knee,0,0)
   foot.rotation.set(air?.38:-(lx+knee)*.73,s*.13,-stance*.56)
   fist.rotation.set(l&&menu?-.13:.026,-s*.09,-s*.04)
   fingers.forEach((f,i)=>{const closed=a>0||k===0&&!grip||k===3&&!l;f.rotation.set(.1,-s*(closed?.27:.08),-s*(closed?.91:.16))})
  }
  update?.(p,t,menu)
  if(flame){flame.visible=!!p.flame;flame.children.slice(1).forEach((f,i)=>{f.scale.y=1.45+sin(t*17+i)*.63;f.rotation.y=t*3})}
 }
 function dispose(){
  skeleton.dispose()
  const geos=new Set(),mats=new Set()
  root.traverse(m=>{if(m.isMesh&&m!==skin){geos.add(m.geometry);mats.add(m.material)}})
  geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose())
 }
 return {root,pose,hand:bones.hand_l,dispose}
}
