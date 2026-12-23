import {blocks,dice,chooseAnchor,floor,lot,land,inside,clear,clamp} from './island.js'
import {heroes,move} from './fighters.js'
const {sin,cos,hypot,abs,min,max,atan2,round,exp}=Math
export const dt=1/30,DURATION=230
export const dist=(p,q)=>hypot(p.x-q.x,p.y-q.y,p.z-q.z)
export const angle=(p,q)=>atan2(q.x-p.x,p.z-q.z)
export const friendly=(a,b)=>a.id===b.id||a.id===b.owner||a.owner===b.id||(a.owner>=0&&a.owner===b.owner)
export function actor(id,name,k,b,bot=false,hench=false){
 return {id,name,k,bot,hench,owner:-1,x:b.x,y:b.h,z:b.z,yaw:0,vx:0,vy:0,vz:0,hp:hench?42:heroes[k].hp,energy:40,ground:true,wall:false,rope:null,held:0,action:0,anim:0,lock:0,stun:0,inv:0,cd:0,combo:'',window:0,kills:0,damage:0,buffer:0,delay:0,hit:0,score:0,air:1,casts:0,brain:0,target:-1,respawn:0}
}
const rivals=['Echo','Vandal','Noon','Kite','Glitch','Onyx','Drift','Clutch','Wisp','Jinx']
export class Arena{
 constructor(players=[],mode='royale',seed=421,fill=true){
  this.mode=mode;this.random=dice(seed);this.t=0;this.tick=0;this.actors=[];this.events=[];this.done=false;this.winner=-1
  const start=lot(0,162)
  const occupied=new Set([start])
  const spawn=(range)=>{let b
   do b=blocks[Math.floor(this.random()*blocks.length)];while(!b.h||occupied.has(b)||hypot(b.x,b.z)>range)
   occupied.add(b);return b}
  this.ring={x:0,z:0,r:740}
  this.finish={x:Math.round(this.random()*4-2)*54,z:Math.round(this.random()*6-3)*54}
  for(let i=0;i<(mode==='roam'?1:fill?10:players.length);i++){
   const user=players[i],b=i===0?start:spawn(370)
   const a=actor(i,user?.name||rivals[i],user?.k??i%3,b,!user)
   if(i)a.yaw=angle(a,this.ring)
   this.actors.push(a)
  }
  if(mode!=='roam')for(let j=0;j<15;j++){
   const b=j===0?start:spawn(490),a=actor(this.actors.length,'Bandit '+(j+1),j%3,b,true,true)
   if(!j){a.z-=9;a.x+=4}
   this.actors.push(a)
  }
 }
 event(type,a,b=a,value=0,label=''){this.events.push({type,a:a.id,b:b.id,value,label})}
 hurt(p,q,amount){
  if(!q.hp||q.inv>0&&p!==q)return
  const hit=min(q.hp,amount);q.hp-=hit;q.hit=.14
  const credit=p.owner>=0?this.actors[p.owner]:p
  if(p!==q){credit.damage+=hit;this.event('hit',p,q,hit)}
  if(q.hp<=0){
   q.hp=0;q.rope=null;q.place=this.actors.filter(a=>!a.hench&&a.hp>0).length+1
   if(p!==q){if(!q.hench)credit.kills++;credit.hp=min(heroes[credit.k].hp,credit.hp+16);credit.energy=min(100,credit.energy+25)}
   for(const a of this.actors)if(a.owner===q.id)a.owner=-1
   this.event('ko',credit,q)
  }
 }
 strike(p,key){
  const special=key==='Q',hero=heroes[p.k]
  if(special&&p.energy<100)return
  const [seq,dmg,up,push,range,type]=special?['',26,14,20,26,7]:move(p.combo,key)
  const targets=this.actors.filter(q=>q.hp>0&&!friendly(p,q)&&q.inv<=0&&dist(p,q)<range&&clear(p,{...q,y:q.y+1.1}))
  const cost=q=>dist(p,q)*(1.4-.65*cos(angle(p,q)-p.yaw))*(q.hench?1.45:1)
  targets.sort((a,b)=>cost(a)-cost(b))
  p.action=type;p.anim=type===7?.62:.33;p.lock=p.hench?.96:p.bot?.61:type===7?.52:type===5?.38:.215
  p.combo=seq;p.window=.92
  if(special){p.energy=0;p.inv=p.k===1?1.45:.54;this.event('power',p,p,0,hero.skill)}
  if(!targets.length)return
  p.rope=null
  const first=targets[0]
  p.yaw=angle(p,first)
  if(!special&&type!==6||special&&p.k!==2){
   const gap=type===7&&p.k===1?-2:1.75
   const nx=first.x-sin(p.yaw)*gap,nz=first.z+cos(p.yaw)*gap
   if(floor(nx,nz,.48)<=first.y+.2){p.x=nx;p.z=nz;p.y=first.y}
   if(gap<0)p.yaw+=Math.PI
   p.vx=p.vz=0;p.vy=up>7?up-.6:up<0?-16:p.ground?0:up
  }
  for(const q of targets.slice(0,special?3:1)){
   const a=angle(p,q),mag=special&&p.k===2?-24:push
   q.vx=sin(a)*mag;q.vz=-cos(a)*mag;q.vy=up;q.rope=null;q.stun=p.hench?.14:.25
   if(type===6){q.vx=(p.x-q.x)*4;q.vz=(p.z-q.z)*4;q.vy=(p.y-q.y)*4+4}
   this.hurt(p,q,round(dmg*hero.power*(p.hench?.42:p.bot?.7:1)))
   if(special&&p.k===2)p.hp=min(hero.hp,p.hp+12)
   if(!special||p.k===0)p.energy=min(100,p.energy+12)
  }
  if(!special)this.event('combo',p,first,0,seq)
 }
 ai(p){
  const owner=this.actors[p.owner],r=this.ring
  if(--p.brain<=0){
   p.brain=5+round(this.random()*5)
   let best=p.hench?36:1e6;p.target=-1
   for(const q of this.actors){
    if(!q.hp||friendly(p,q)||q.hench&&q.owner<0)continue
    const cost=dist(p,q)*(q.hench?1.7:1)
    if(cost<best){p.target=q.id;best=cost}
   }
  }
  let q=this.actors[p.target]
  if(!q?.hp||friendly(p,q))q=null
  if(owner&&(!q||dist(p,owner)>45))q=owner
  if(!q&&p.hench)return {mask:0,yaw:p.yaw}
  const danger=hypot(p.x-r.x,p.z-r.z)>r.r-12
  if(danger||!q)q={...r,y:0}
  const d=dist(p,q),yaw=angle(p,q),attack=q.hp&&q!==owner
  let mask=d>(q===owner?6:2.2)?1:0
  if(d>25&&!p.hench&&this.tick%46<34)mask|=16
  if((q.y-p.y>3||p.wall||d>38)&&this.tick%28===0)mask|=32
  if(p.hench&&!owner&&d>20)mask=0
  if(attack&&d<(p.hench?6:15)&&!p.lock&&this.random()<.25)mask|=p.energy>=100?1024:this.random()<.7?64:128
  else if(attack&&!p.hench&&d>=15&&d<34&&this.random()<.055)mask|=256
  return {mask,yaw}
 }
 step(inputs=[]){
  this.tick++;this.t=this.tick*dt;this.events.length=0
  const f=clamp((this.t-30)/(DURATION-30),0,1)
  if(this.mode!=='roam')this.ring={x:this.finish.x*f,z:this.finish.z*f,r:740*(1-f)**1.45+4}
  for(const p of this.actors){
   if(!p.hp)continue
   const input=p.bot?this.ai(p):inputs[p.id]||{mask:0,yaw:p.yaw}
   const tap=(input.mask&~p.held)|(input.tap||0)
   if(!p.stun){
    p.yaw=input.yaw
    if(tap&512&&!p.hench){
     const crew=this.actors.filter(a=>a.hp&&a.owner===p.id)
     const free=this.actors.find(a=>a.hench&&a.hp&&a.owner<0&&dist(a,p)<15)
     if(free&&crew.length<3){free.owner=p.id;free.brain=0;free.inv=.45;this.event('join',p,free)}
    }
    if(tap&1472){p.buffer=tap&1472;p.delay=.25}
    if(p.buffer&&p.delay>0&&!p.lock){
     this.strike(p,p.buffer&1024?'Q':p.buffer&256?'C':p.buffer&128?'X':'Z');p.buffer=0
    }
   }
   integrate(p,input)
   if(this.mode!=='roam'&&this.tick%15===0&&hypot(p.x-this.ring.x,p.z-this.ring.z)>this.ring.r)this.hurt(p,p,this.t>DURATION?20:5)
  }
  const alive=this.actors.filter(a=>!a.hench&&a.hp>0)
  if(this.mode!=='roam'&&(alive.length<2||this.t>=DURATION+6)){
   this.done=true;this.winner=alive.sort((a,b)=>b.hp-a.hp||b.damage-a.damage)[0]?.id??-1
  }
 }
}
export function integrate(p,input){
 const mask=p.stun?0:input.mask,tap=p.stun?0:((mask&~p.held)|(input.tap||0))
 p.held=mask
 for(const k of ['inv','lock','anim','stun','cd','window','delay','hit'])p[k]=max(0,p[k]-dt)
 if(!p.window)p.combo=''
 if(!p.anim)p.action=0
 const side=Number(!!(mask&8))-Number(!!(mask&4)),gas=Number(!!(mask&1))-Number(!!(mask&2))
 const yaw=input.yaw,s=sin(yaw),c=cos(yaw),dx=s*gas+c*side,dz=-c*gas+s*side
 const speed=heroes[p.k].speed*(p.hench?.72:1)
 if(p.ground||p.wall)p.air=1
 if(tap&32&&p.air&&!p.lock){
  p.rope=null;p.vy=p.ground?23:14
  p.vx=p.vx*.48+s*33*speed;p.vz=p.vz*.48-c*33*speed
  if(!p.ground&&!p.wall)p.air=0
  p.ground=false
 }
 if(tap&2048&&!p.cd&&!p.lock){
  p.inv=.29;p.cd=1.16;p.vx=(dx||dz?dx:s)*41;p.vz=(dx||dz?dz:-c)*41;p.vy=7
  p.action=8;p.anim=.32;p.rope=null
 }
 if((mask&16)&&!p.stun&&!p.lock){
  if(!p.rope){
   const a=chooseAnchor(p,yaw,side)
   if(a){
    p.rope={...a,len:dist(a,p),age:0};p.casts++;p.air=1
    p.vy=max(p.vy,p.ground?22:6);p.vx+=s*11;p.vz-=c*11
   }else if(p.ground||p.wall){p.vy=24;p.vx+=s*4;p.vz-=c*4}
  }
 }else if(p.rope){
  p.rope=null;p.vy=max(7,p.vy+7);p.vx+=s*7;p.vz-=c*7
 }
 let r=p.rope
 if(r){
  r.age+=dt
  const len=dist(r,p)||1
  const pull=24+max(0,len-r.len)*40
  r.len=max(10,r.len-dt*(mask&4096?0:7))
  p.vx+=((r.x-p.x)/len*pull+s*16+dx*28)*dt
  p.vz+=((r.z-p.z)/len*pull-c*16+dz*28)*dt
  p.vy+=((r.y-p.y)/len*pull+6)*dt
  if(r.age>1.7||r.age>.32&&((r.x-p.x)*s-(r.z-p.z)*c<-6||p.y>r.y-1)){
   p.rope=null;p.vy=max(p.vy,14);r=null
  }
 }else if(!p.stun&&p.action!==8){
  const force=p.ground?10:1.32,cap=p.ground?17:37
  p.vx+=(dx*cap*speed-p.vx)*dt*force;p.vz+=(dz*cap*speed-p.vz)*dt*force
 }
 p.vy=clamp(p.vy-((mask&4096)?86:28)*dt,-62,52)
 const factor=min(1,62/max(1,hypot(p.vx,p.vz)))
 p.vx*=factor;p.vz*=factor
 let x=p.x+p.vx*dt,y=p.y+p.vy*dt,z=p.z+p.vz*dt
 if(r){
  const len=hypot(x-r.x,y-r.y,z-r.z)
  if(len>r.len){
   const u=(x-r.x)/len,v=(y-r.y)/len,w=(z-r.z)/len,radial=max(0,p.vx*u+p.vy*v+p.vz*w)
   x=r.x+u*r.len;y=r.y+v*r.len;z=r.z+w*r.len
   p.vx-=u*radial;p.vy-=v*radial;p.vz-=w*radial
  }
 }
 p.wall=false;p.ground=false
 const b=lot(x,z)
 if(inside(b,x,z,.44)&&p.y<b.h-.08&&y<b.h){
  if(!inside(b,p.x,z,.44)){x=p.x;p.vx=0}
  else if(!inside(b,x,p.z,.44)){z=p.z;p.vz=0}
  else if(abs(x-b.x)-b.w/2>abs(z-b.z)-b.d/2)x=b.x+Math.sign(x-b.x||1)*(b.w/2+.47)
  else z=b.z+Math.sign(z-b.z||1)*(b.d/2+.47)
  p.wall=true
  if((gas>0||r)&&!p.stun){p.vy=max(p.vy,r?31:23);y=p.y+p.vy*dt}
 }
 if(!land(x,z)&&y<1){
  const n=hypot(x,z)||1;p.vy=27;p.vx=-x/n*36;p.vz=-z/n*36;y=1
 }
 if(abs(x)>520||abs(z)>710){p.vx=-p.x*.09;p.vz=-p.z*.09;x=clamp(x,-520,520);z=clamp(z,-710,710)}
 const ground=floor(x,z,.43)
 if(y<=ground){p.ground=true;p.vy=0;y=ground}
 p.x=x;p.y=y;p.z=z
}
