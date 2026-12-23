import {districts,battery,torch} from './island.js'
import {friendly} from './sim.js'
import {basemap,WIDTH,HEIGHT,OFFSET} from './cartography.js'
let map
export function atlas(canvas,game,me,yaw,large){
 map??=basemap(true);const c=canvas.getContext('2d'),w=canvas.width,r=game.ring,s=w/(large?5240:180)
 c.save();c.clearRect(0,0,w,w)
 c.translate(w/2,w/2);c.scale(s,s)
 if(!large){c.rotate(-yaw);c.translate(-me.x,-me.z)}
 if(large)c.translate(0,OFFSET)
 c.fillStyle='#163651';c.fillRect(-4000,-6000,8000,10000)
 c.drawImage(map,-WIDTH/2,-HEIGHT/2-OFFSET,WIDTH,HEIGHT)
 if(game.mode!=='roam'){
  c.fillStyle='#d733614c';c.strokeStyle='#ff7792';c.lineWidth=3/s
  c.beginPath();c.rect(-4000,-6000,8000,10000);c.arc(r.x,r.z,r.r,0,Math.PI*2,true);c.fill('evenodd')
  c.beginPath();c.arc(r.x,r.z,r.r,0,Math.PI*2);c.stroke()
 }
 if(large){
  c.font='800 111px "Barlow Condensed"';c.textAlign='center';c.fillStyle='#fff';c.strokeStyle='#171931';c.lineWidth=23;c.lineJoin='round'
  let last=-4000
  for(const [name,x,z] of [...districts].sort((a,b)=>a[2]-b[2])){
   const dx=x>20?1070:-1070,y=Math.max(last+143,z);last=y
   c.strokeStyle='#dbe8ea';c.lineWidth=5;c.beginPath();c.moveTo(x,z);c.lineTo(dx,y);c.stroke()
   c.strokeStyle='#171931';c.lineWidth=22;c.textAlign=dx>0?'left':'right';c.fillStyle='#ffffff'
   c.strokeText(name.toUpperCase(),dx,y+24);c.fillText(name.toUpperCase(),dx,y+24)
  }
  c.fillStyle='#a9d8fb';c.font='800 66px "Barlow Condensed"'
  c.fillText('H U D S O N',-1550,-2230);c.fillText('E A S T   R I V E R',1620,-2070)
  c.fillText('↖ N',1900,-2740)
 }
 c.lineWidth=2/s;c.strokeStyle='#13152b'
 for(const a of game.actors){
  if(a===me||!a.hp)continue
  c.fillStyle=friendly(me,a)?'#26ffbd':a.hench&&a.owner<0?'#ffcc53':'#ff424b'
  c.beginPath();c.arc(a.x,a.z,(a.hench?5:8)/s,0,Math.PI*2);c.fill();c.stroke()
 }
 c.translate(me.x,me.z);c.rotate(yaw)
 c.fillStyle='#a9ffff';c.strokeStyle='#122239';c.lineWidth=3/s
 c.beginPath();c.moveTo(0,-17/s);c.lineTo(12/s,13/s);c.lineTo(0,8/s);c.lineTo(-12/s,13/s);c.closePath();c.fill();c.stroke()
 c.restore()
}
