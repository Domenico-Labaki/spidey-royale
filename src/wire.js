import {dist} from './sim.js'
const q=(n,a=20)=>Math.round(n*a)
export function encode(arena,id,last=new Map()){
 const buf=new ArrayBuffer(1536),v=new DataView(buf);let n=0
 const byte=x=>v.setUint8(n++,x),short=x=>{v.setInt16(n,x,true);n+=2}
 short(arena.tick);short(q(arena.ring.x));short(q(arena.ring.z));short(q(arena.ring.r))
 const me=arena.actors[id],full=arena.tick%60===0
 for(const a of arena.actors){
  const prev=last.get(a.id)
  if(prev&&!full&&a.id!==id&&prev.hp===a.hp&&prev.owner===a.owner){
   if(!a.hp||dist(a,me)>120&&arena.tick%15!==0||dist(a,me)>48&&arena.tick%6!==0&&arena.tick%15!==0)continue
   if(!a.action&&!a.rope&&q(a.x)===prev.x&&q(a.y)===prev.y&&q(a.z)===prev.z&&q(a.yaw,20)===prev.yaw)continue
  }
  last.set(a.id,{x:q(a.x),y:q(a.y),z:q(a.z),yaw:q(a.yaw,20),hp:a.hp,owner:a.owner})
  byte(a.id);byte(a.hp);byte(a.owner+1);byte((a.ground?1:0)|(a.wall?2:0)|(a.rope?4:0)|(a.hit?8:0)|(a.action<<4))
  short(q(a.x));short(q(a.y));short(q(a.z));byte(q(a.yaw,20))
  for(const k of ['vx','vy','vz'])byte(q(Math.min(63,Math.max(-63,a[k])),2))
  if(a.rope){short(q(a.rope.x));short(q(a.rope.y));short(q(a.rope.z));short(q(a.rope.len));byte(q(a.rope.age,30))}
  if(a.id===id){byte(a.energy);byte(a.kills);short(a.damage);byte(q(a.cd,30));byte(q(a.lock,30));byte(a.place||0);byte(q(a.stun,30));byte(a.air);byte(q(a.inv,30))}
 }
 return new Uint8Array(buf,0,n)
}
export function decode(buf,arena,id){
 let n=0;const v=new DataView(buf),byte=()=>v.getUint8(n++),signed=()=>v.getInt8(n++),short=()=>{n+=2;return v.getInt16(n-2,true)}
 arena.tick=short();arena.t=arena.tick/30;arena.ring={x:short()/20,z:short()/20,r:short()/20}
 while(n<buf.byteLength){
  const a=arena.actors[byte()];a.hp=byte();a.owner=byte()-1
  const f=byte();a.ground=!!(f&1);a.wall=!!(f&2);a.hit=f&8?.14:0
  if(a.action!==f>>4)a.anim=.33
  a.action=f>>4;a.x=short()/20;a.y=short()/20;a.z=short()/20;a.yaw=signed()/20
  a.vx=signed()/2;a.vy=signed()/2;a.vz=signed()/2
  a.rope=f&4?{x:short()/20,y:short()/20,z:short()/20,len:short()/20,age:byte()/30}:null
  if(a.id===id){a.energy=byte();a.kills=byte();a.damage=short();a.cd=byte()/30;a.lock=byte()/30;a.place=byte();a.stun=byte()/30;a.air=byte();a.inv=byte()/30}
 }
}
export function controls({mask,tap,yaw}){return new Int16Array([mask,tap||0,Math.round(Math.atan2(Math.sin(yaw),Math.cos(yaw))*1000)])}
