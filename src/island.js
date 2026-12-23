// A metre-based city shared by the renderer and the headless simulation.
export function dice(seed) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
}
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), pitch=54
const random=dice(421)
export const blocks=[], lots=new Map(), anchors=[], districts=[
 ['North Point',66,-502],['Highbridge',-205,-332],['Uptown',160,-292],
 ['Meridian Park',0,-118],['West End',-245,22],['Midtown',129,60],
 ['Neon Square',-130,196],['Eastside',196,262],['The Exchange',0,408],['Pier Nine',-66,558]]
export const district=(x,z)=>districts.reduce((a,d)=>Math.hypot(x-d[1],z-d[2])<Math.hypot(x-a[1],z-a[2])?d:a)[0]
export const coast=j=>Math.round(7.2-Math.pow(Math.abs(j)/12,2.8)*5.2)
export const bend=j=>Math.round(-j*.16)
export function land(x,z) {const j=Math.round(z/pitch);return Math.abs(j)<=12 && Math.abs(Math.round(x/pitch)-bend(j))<=coast(j)}
export const lot=(x,z)=>lots.get(Math.round(x/pitch)+100*Math.round(z/pitch))
export const inside=(b,x,z,m=0)=>b&&Math.abs(x-b.x)<b.w/2+m&&Math.abs(z-b.z)<b.d/2+m
export function floor(x,z,m=0){const b=lot(x,z);return inside(b,x,z,m)?b.h:0}
for(let j=-12;j<=12;j++) for(let i=bend(j)-coast(j);i<=bend(j)+coast(j);i++){
 const park=i>=-1&&i<=1&&j<0&&j>=-5
 const plaza=park||random()<.052
 const landmark=(i===3&&j===1)||(i===-3&&j===7)||(i===2&&j===-7)
 const h=plaza?0:landmark?172:Math.round(19+random()**1.85*(Math.abs(j)<5?105:70))
 const b={i,j,x:i*pitch,z:j*pitch,w:29+Math.floor(random()*11),d:30+Math.floor(random()*10),h,park,landmark,style:Math.floor(random()*6)}
 if(i===0&&j===3) Object.assign(b,{h:77,w:38,d:38})
 if(i===0&&j===4) b.h=36
 if(i===0&&j===2) b.h=93
 if(i===1&&j===3) b.h=109
 blocks.push(b);lots.set(i+j*100,b)
 if(!b.h)continue
 for(const u of [-1,1]) for(const v of [-1,1])anchors.push({x:b.x+u*b.w/2,y:b.h+.55,z:b.z+v*b.d/2})
 anchors.push({x:b.x,y:b.h+(landmark?42:18),z:b.z})
}
export function clear(a,b,offset=1.6){
 const n=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/3)
 for(let i=1;i<n;i++){const t=i/n
 if(floor(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t)>a.y+offset+(b.y-a.y-offset)*t)return false}
 return true
}
export function chooseAnchor(p,yaw,steer=0){
 const dx=Math.sin(yaw+steer*.35),dz=-Math.cos(yaw+steer*.35)
 let cost=1e9,best=null
 for(const a of anchors){
  const x=a.x-p.x,z=a.z-p.z,h=a.y-p.y,f=x*dx+z*dz
  if(h<6||f<4||f>112||Math.abs(x)>120||Math.abs(z)>120)continue
  const side=Math.abs(dx*z-dz*x)
  const score=side*1.3+Math.abs(f-44)*.66+Math.abs(h-44)*.5
  if(score<cost&&Math.hypot(x,h,z)<146&&clear(p,a)){best=a;cost=score}
 }
 return best
}
