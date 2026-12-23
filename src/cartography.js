import {blocks,bridges,shore} from './island.js'
import streets from './roads.json' with {type:'json'}
export const {parks,roads}=streets
export const WIDTH=1536,HEIGHT=5120,OFFSET=600
export function basemap(atlas=false){
 const map=document.createElement('canvas')
 const resolution=atlas?1:1.5
 map.width=WIDTH*resolution;map.height=HEIGHT*resolution
 const c=map.getContext('2d')
 c.scale(resolution,resolution);c.translate(WIDTH/2,HEIGHT/2+OFFSET)
 function polygon(p,scale=1){
 c.beginPath();for(let i=0;i<p.length;i+=2)c.lineTo(p[i]*scale,p[i+1]*scale);c.closePath();c.fill()
 }
 if(atlas){
 c.fillStyle='#163651';c.fillRect(-768,-3160,1536,5120)
 c.fillStyle='#96efff21';for(let x=-3150;x<1980;x+=105){c.fillRect(x,-3160,1,5120);c.fillRect(-768,x,1536,1)}
 }
 c.lineJoin='round';c.lineCap='round'
 for(const p of shore){c.fillStyle=atlas?'#99c2cf':'#555165';polygon(p);c.lineWidth=2;c.strokeStyle='#b4b7b6';c.stroke()}
 c.save();c.beginPath()
 for(const p of shore){c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath()}
 c.clip()
 for(const p of parks){c.fillStyle=atlas?'#329572':'#1d5145';polygon(p,.1)}
 // Reservoir, lake and pond. Positioned within the real park footprint.
 for(const [x,z,a,b] of [[-93,-867,64,59],[-110,-568,42,25],[-52,-331,22,9]]){
  c.beginPath();c.ellipse(x,z,a,b,-.2,0,Math.PI*2)
  c.fillStyle=atlas?'#163651':'#28486a';c.fill()
  c.lineWidth=1.8;c.strokeStyle='#8e9682';c.stroke()
 }
 const lines=roads.map(([w,...p])=>{const l=new Path2D();for(let i=0;i<p.length;i+=2)l.lineTo(p[i]/10,p[i+1]/10);return [w/10,l]})
 for(const [col,d] of atlas?[['#314365',0]]:[['#847987',1.4],['#21223a',.27],['#171927',0]]){
  c.strokeStyle=col;for(const [w,l] of lines){c.lineWidth=w+d;c.stroke(l)}
 }
 if(!atlas){
 c.strokeStyle='#ebc481';c.setLineDash([1.5,2]);c.lineWidth=.23
 for(const [w,l] of lines)if(w>=3)c.stroke(l)
 }
 if(!atlas){
  c.setLineDash([]);c.lineCap='butt';c.lineWidth=.52;c.strokeStyle='#c1b2af'
  for(const [w,x,z,a,b] of roads){
   const len=Math.hypot(x-a,z-b)
   if(w<29||len<124)continue
   c.save();c.translate(x/10,z/10);c.rotate(Math.atan2(b-z,a-x))
   c.beginPath();for(let i=-w/20+.42;i<w/20;i+=.98){c.moveTo(2.81,i);c.lineTo(4.46,i)}
   c.stroke();c.restore()
  }
 }
 c.restore()
 if(atlas){
 for(const [x,z,a,b] of bridges){c.beginPath();c.moveTo(x,z);c.lineTo(a,b);c.strokeStyle='#d3b790';c.lineWidth=4;c.stroke()}
 for(const b of blocks){c.fillStyle=b.landmark?'#ffca40':b.h>55?'#ecddce':'#758eac';polygon(b.p)}
 }
 return map
}
