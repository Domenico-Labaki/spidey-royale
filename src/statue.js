import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'
import {battery,liberty,torch} from './island.js'
export function statue(scene){
 const body=new T.Group();body.position.set(-264,0,1846);scene.add(body)
 const metal=0x4fa88f,pale=0x78c6a4,shadow=0x24695f,plinth=0xaba196
 function add(geo,col,x,y,z,glow=false){
  const mesh=new T.Mesh(geo,glow?new T.MeshBasicMaterial({color:col}):new T.MeshStandardMaterial({color:col,roughness:.82}))
  mesh.position.set(x,y,z);body.add(mesh);return mesh
 }
 const block=(x,y,z,w,h,d,col)=>add(new T.BoxGeometry(w,h,d),col,x,y,z)
 const pillar=(x,y,z,a,b,h,col,n=12)=>add(new T.CylinderGeometry(a,b,h,n),col,x,y,z)
 function limb(a,b,r1,r2,col){
  const start=new T.Vector3(...a),end=new T.Vector3(...b),d=end.clone().sub(start)
  const mesh=pillar(...start.clone().lerp(end,.5).toArray(),r2,r1,d.length(),col)
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return mesh
 }
 for(let i=0;i<11;i++)block(0,1,0,18,2,6,0x7a7574).rotation.y=i*Math.PI/11
 block(0,4,0,13,5,13,plinth);block(0,7,0,14,1,14,0x776b69)
 pillar(0,13,0,5.6,8.6,12,plinth,4).rotation.y=Math.PI/4
 block(0,19,0,10,1,10,0x746b64);block(0,20,0,9,2,9,plinth);block(0,21.6,0,11,.8,11,0x907f78)
 for(let j=-3;j<=3;j++)for(const side of [-1,1]){
  block(j,19.8,side*4.52,.48,1.7,.21,0x383847);block(side*4.52,19.8,j,.21,1.7,.48,0x383847)
 }
 pillar(0,28,0,2.45,4.5,12,metal)
 for(let k=0;k<24;k++){
  const a=k*Math.PI/12
  limb([4.22*Math.sin(a),22,4.22*Math.cos(a)],[2.3*Math.sin(a+.37),34,2.3*Math.cos(a+.37)],.46,.34,k%3?metal:shadow)
 }
 pillar(0,35.4,0,3.5,2.3,5,metal)
 for(let i=0;i<5;i++)limb([-2.4,33+i*.51,1.1],[2.25,35+i*.61,2.3],.5,.47,i%2?pale:metal)
 pillar(0,38,0,1.15,1.45,2.4,shadow)
 add(new T.SphereGeometry(1.87,16,14),pale,0,40,0).scale.y=1.26
 for(const s of [-1,1]){
  block(s*.688,40.1,1.69,.62,.155,.09,shadow)
  limb([s*1.46,41,0],[s*1.54,37.84,-.61],.61,.34,shadow)
 }
 pillar(0,39.87,1.83,.08,.276,1,pale);block(0,39.06,1.75,.65,.12,.1,shadow)
 pillar(0,41.26,0,2.13,1.94,.83,metal)
 for(let j=-3;j<=3;j++){
  const a=j*.485
  limb([Math.sin(a)*1.6,41.24+Math.cos(a)*.6,0],[Math.sin(a)*4.1,41.46+Math.cos(a)*4.15,-.2],.35,.01,pale)
 }
 limb([-2.76,36.5,0],[-4.71,40.3,0],1.85,.99,metal)
 limb([-4.71,40.3,0],[-5,45.63,0],.91,.6,pale)
 pillar(-5,46.1,0,.48,.61,3.18,shadow)
 pillar(-5,48,0,1.83,.54,1.62,metal)
 pillar(-5,48.96,0,2.13,2.13,.34,shadow)
 limb([2.76,36,0],[3.8,32,1],1.65,1.1,metal)
 limb([3.8,32,1],[2.79,34,2.47],1,.72,pale)
 block(3.5,35.5,2,2.66,4.98,.72,shadow).rotation.z=-.4
 // A balustrade surrounds the observation platform, and the copper crown
 // has a recessed rim with small viewing apertures.
 for(let i=0;i<24;i++){
   const a=i*Math.PI/12,x=Math.cos(a),z=Math.sin(a)
   pillar(-5+x*2,49.32,z*2,.041,.049,.65,shadow,5)
   block(x*2.045,41.24,z*2.045,.21,.39,.17,0x142c30).rotation.y=Math.PI/2-a
 }
 add(new T.TorusGeometry(2,.073,5,32),pale,-5,49.66,0).rotation.x=Math.PI/2
 for(const s of [-1,1]){
   for(let i=-4;i<=4;i++){
     block(i,13,4.65*s,.32,9,.36,0xb09d8d).rotation.x=-s*.18
     block(4.65*s,13,i,.36,9,.32,0xb09d8d).rotation.z=s*.18
   }
   limb([s*.3,40.4,1.78],[s*1.15,40.56,1.51],.128,.143,metal)
 }
 for(let i=-2;i<=2;i++)block(3.73+i*.177,35.55+i*.405,3.015,1.6,.06,.05,metal).rotation.z=-.4
 for(let i=0;i<4;i++){
   limb([-5.5,45.1+i*.26,.38],[-4.6,45.4+i*.26,.39],.16,.21,pale)
   limb([3.45+i*.19,33.46,2.51],[2.98+i*.19,34.22,3.15],.14,.16,pale)
 }
 // Only fire, rings and highlights animate. Use one draw for the sculpture.
 const parts=[]
 for(const m of body.children){
   m.updateMatrix()
   const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry
   g.applyMatrix4(m.matrix)
   const colors=new Float32Array(g.attributes.position.count*3)
   for(let i=0;i<colors.length;i+=3)m.material.color.toArray(colors,i)
   g.setAttribute('color',new T.BufferAttribute(colors,3));parts.push(g)
   m.material.dispose()
 }
 body.clear();body.add(new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({roughness:.71,vertexColors:true})))
 const flame=add(new T.OctahedronGeometry(1.03),0xffb22e,-5,51,0,true)
 const center=add(new T.OctahedronGeometry(.72),0xfffaac,-5,51.04,.37,true)
 const ember=add(new T.OctahedronGeometry(.52),0xff6e14,-5.38,52.2,.06,true)
 const haloCanvas=document.createElement('canvas');haloCanvas.width=haloCanvas.height=128
 const g=haloCanvas.getContext('2d'),grad=g.createRadialGradient(64,64,0,64,64,64)
 grad.addColorStop(0,'#ffe6b2');grad.addColorStop(.25,'#ff974382');grad.addColorStop(1,'#ff701000')
 g.fillStyle=grad;g.fillRect(0,0,128,128)
 const glow=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(haloCanvas),blending:T.AdditiveBlending,depthWrite:false,transparent:true}))
 glow.position.set(-5,51,0);body.add(glow)
 
 const pads=[battery,liberty,torch].map(p=>{
  const m=new T.Mesh(new T.TorusGeometry(p===torch?2:5,.18,7,60),new T.MeshBasicMaterial({color:0xffd644}))
  m.position.set(p.x,p.y+.38,p.z);m.rotation.x=Math.PI/2;scene.add(m);return m
 })
 return t=>{
  flame.rotation.y=t*3;flame.scale.y=1.85+.32*Math.sin(t*5)
  center.scale.y=1.4+.32*Math.cos(t*7)
  ember.position.x=-5.38+.31*Math.cos(t*6);ember.scale.y=1.5+.78*Math.sin(t*8)
  glow.scale.setScalar(11+1.4*Math.sin(t*8))
  for(let i=0;i<pads.length;i++)pads[i].position.y=[battery,liberty,torch][i].y+.38+Math.sin(t*4)*.14
 }
}
