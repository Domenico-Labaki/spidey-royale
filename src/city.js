import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'
import {blocks,dice,bridges,floor,start,spawnLots} from './island.js'
import {roads,parks,basemap,WIDTH,HEIGHT,OFFSET} from './cartography.js'
import {skyline} from './skyline.js'
import {statue} from './statue.js'
const {sin,cos,PI}=Math
const rng=dice(731)
export function texture(w,h,paint){
 const c=document.createElement('canvas');c.width=w;c.height=h
 paint(c.getContext('2d'),w,h)
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t
}
export function halo(){
 return texture(128,128,g=>{const r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'#fff');r.addColorStop(.14,'#ffffffaa');r.addColorStop(.55,'#ffffff28');r.addColorStop(1,'#ffffff00');g.fillStyle=r;g.fillRect(0,0,128,128)})
}
const skyFragment=`
 varying vec3 ray;
 uniform float time;
 float rnd(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
 float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+vec2(1,1)),f.x),f.y);}
 float clouds(vec2 p){return noise(p)*.55+noise(p*2.4)*.26+noise(p*5.8)*.13+noise(p*13.)*.06;}
 void main(){
 vec3 d=normalize(ray);
 float h=max(0.,d.y);
 vec3 sun=normalize(vec3(.47,.19,-1.));
 float dist=length(d-sun);
 vec3 col=mix(vec3(1.,.44,.32),vec3(.56,.32,.60),smoothstep(0.,.24,h));
 col=mix(col,vec3(.075,.102,.29),smoothstep(.14,.65,h));
 col+=vec3(1.,.51,.13)*.5*exp(-3.9*dist);
 vec2 p=d.xz/(h+.055)*vec2(1.1,2.8)+time*.004;
 float v=clouds(p);
 col=mix(col, mix(vec3(1.,.47,.34),vec3(.24,.125,.39),smoothstep(.45,.71,v)),smoothstep(.47,.63,v)*smoothstep(.015,.15,h)*.64);
 col+=vec3(1.,.67,.34)*.32*exp(-9.*dist);
 col=mix(col,vec3(1.,.93,.68),1.-smoothstep(.077,.079,dist));
 col+=step(.998,rnd(floor(d.xy*520.)))*smoothstep(.24,.63,h)*.75;
 gl_FragColor=vec4(col,1.);
 }`
function facade(k){
 const colors=[
 ['#201e38','#484362','#ffbb70','#ff6660'],['#14273b','#2a5367','#9aeaea','#47a4ba'],
 ['#332137','#6c4151','#ffca8a','#fe8f77'],['#221e37','#54466a','#ffae8a','#84afff'],
 ['#151831','#373a58','#83a9ff','#e877af'],['#191933','#354069','#fff0c1','#f2855c']
 ][k]
 const tex=texture(512,1024,(g,w,h)=>{
  g.fillStyle=colors[0];g.fillRect(0,0,w,h)
  for(let row=0;row<32;row++){
   const lit=rng()>.88
   for(let col=0;col<16;col++){
    const x=32*col,y=32*row,l=rng(),inset=k%2?2:6
    g.fillStyle=colors[1];g.globalAlpha=.22+rng()*.44;g.fillRect(x+1,y,30,31)
    g.globalAlpha=1;g.fillStyle=colors[0];g.fillRect(x+inset-1,y+4,34-inset*2,24)
    const active=lit||l>.72
    g.fillStyle=active?colors[l>.9?2:3]:colors[1];g.globalAlpha=active?.65+rng()*.35:.2+rng()*.53
    g.fillRect(x+inset,y+5,32-inset*2,20)
    if(active){g.fillStyle='#fff4ce';g.fillRect(x+inset,y+5,32-inset*2,2)}
    g.fillStyle=colors[0];g.globalAlpha=.65;g.fillRect(x+15,y+5,2,22)
    if(rng()<.45)g.fillRect(x+inset,y+13,32-inset*2,2)
    if(rng()<.3)g.fillRect(x+inset,y+5,32-inset*2,rng()*15)
    g.globalAlpha=1
   }
   g.fillStyle=colors[1];g.fillRect(0,32*row+29,w,2)
   if(row%8===0){g.fillStyle=colors[0];g.fillRect(0,row*32-4,w,8)}
  }
 })
 tex.wrapS=tex.wrapT=T.RepeatWrapping
 const mat=new T.MeshBasicMaterial({map:tex})
 return mat
}
export function city(scene){
 const sky=new T.Mesh(new T.SphereGeometry(2150,36,22),new T.ShaderMaterial({
  uniforms:{time:{value:0}},side:T.BackSide,depthWrite:false,
  vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:skyFragment
 }))
 sky.renderOrder=-2;scene.add(sky)
 scene.fog=new T.FogExp2(0x9d668b,.00315)
 scene.add(new T.HemisphereLight(0xffdacd,0x7b79bd,1.8))
 const light=new T.DirectionalLight(0xffb477,3.2);light.position.set(8,7,-5);scene.add(light)
 const fill=new T.DirectionalLight(0x94dfff,1.7);fill.position.set(-4,5,5);scene.add(fill)
 const groups=new Map(),box=new T.BoxGeometry(),tube=new T.CylinderGeometry(.5,.5,1,10),leaf=new T.IcosahedronGeometry(.5,0),plane=new T.PlaneGeometry().rotateX(-PI/2)
 const wall=Array.from({length:6},(_,k)=>facade(k))
 const solid=new T.MeshStandardMaterial({roughness:.8}),trim=new T.MeshBasicMaterial()
 const d=new T.Object3D()
 function add(x,y,z,w,h,l,col,mat=solid,geo=box,angle=0,tilt=0){
  // Separate north/south clusters to cull remote traffic lights and props.
  const key=mat.uuid+geo.uuid+(mat.map&&mat!==beacon?'':Math.floor(z/480))
  if(!groups.has(key))groups.set(key,{mat,geo,items:[]})
  d.position.set(x,y,z);d.scale.set(w,h,l);d.rotation.set(0,angle,tilt);d.updateMatrix()
  groups.get(key).items.push([d.matrix.clone(),new T.Color(col)])
 }
 const signs=['NOVA','GHOST','24 : 7','NIGHT SHIFT','M O T O','421','RUSH','VELO','NEON','EAST','ZENITH']
 const signsM=signs.map((s,i)=>new T.MeshBasicMaterial({map:texture(512,160,g=>{
  g.fillStyle=['#fb5034','#19c7cd','#f24186','#ffc147'][i%4];g.fillRect(0,0,512,160)
  g.fillStyle='#251534';g.font='italic 900 105px Arial';g.textAlign='center';g.fillText(s,256,119,472)
  g.fillRect(0,145,512,6)
 })}))
 const updateSkyline=skyline(scene,wall)
 const geoMap=new T.CanvasTexture(basemap())
 geoMap.colorSpace=T.SRGBColorSpace;geoMap.anisotropy=8
 const ground=new T.Mesh(new T.PlaneGeometry(WIDTH,HEIGHT),new T.MeshBasicMaterial({map:geoMap,alphaTest:.4}))
 ground.rotation.x=-Math.PI/2;ground.position.z=-OFFSET;scene.add(ground)
 const updateStatue=statue(scene)
 const glowMap=halo(),beacon=new T.MeshBasicMaterial({map:glowMap,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
 const clearRoofs=new Set(spawnLots)
 for(const b of blocks){
  const {x,z,h,w,d:l,style:k,landmark}=b
  if(b.statue||b.torch||b===start)continue
 
  if(h>54&&!clearRoofs.has(b)){
    add(x,h+4.5,z,.11,9,.11,0x24142a)
    add(x,h+9,z,.24,.26,.24,0xff673f,trim)
    add(x,h+9,z,2.3,2.3,1,0xff4127,beacon,billboard)
  }
  if(landmark&&h>80){
   const levels=landmark==='Chrysler'?7:4
   for(let j=0;j<levels;j++){
    const size=Math.min(w,l,14)*(.76-j*.65/levels)
    if(landmark==='Chrysler')add(x,h+j*3+1.5,z,size,3,size,0xaaa4a1,solid,tube)
    else add(x,h+j*3+1.5,z,size,3,size,0x6b627f)
    add(x,h+(j+1)*3,z,size+.14,.31,size+.14,landmark==='Empire State'?[0x84deff,0x84deff,0xffe8c5,0xf64c49][j]:0xffd89e,trim,landmark==='Chrysler'?tube:box)
   }
   add(x,h+17,z,.61,33,.61,0xe8cad1);add(x,h+34,z,1,1,1,0xff6433,trim)
  }
  if(h>23&&(k===3||Math.hypot(x+121,z+66)<42)&&rng()<.42){
    let best=0,at=0
    for(let i=0;i<b.p.length;i+=2){
      const j=(i+2)%b.p.length,edge=Math.hypot(b.p[i]-b.p[j],b.p[i+1]-b.p[j+1])
      if(edge>best){best=edge;at=i}
    }
    const j=(at+2)%b.p.length,ang=-Math.atan2(b.p[at+1]-b.p[j+1],b.p[at]-b.p[j])
    const size=Math.min(best*.87,12)
    if(size>=4)add((b.p[at]+b.p[j])/2,h*.57,(b.p[at+1]+b.p[j+1])/2,size,size*.33,.3,0xffffff,signsM[Math.floor(rng()*signs.length)],box,ang)
  }
  if(clearRoofs.has(b)||w<6||l<6||h<15||rng()>.56)continue
  if(rng()<.54){
    add(x-1.4,h+.49,z,1.92,.96,1.47,0x52516b)
    add(x-1.4,h+1,z,.98,.12,.98,0x292539,solid,tube)
  }else{
    add(x+1,h+1.9,z,2.3,3.02,2.3,0x633f43,solid,tube)
    add(x+1,h+3.46,z,2.52,.32,2.52,0x212033,solid,tube)
  }

 }
 for(const [x,z,a,b] of bridges){
  const len=Math.hypot(x-a,z-b),ang=-Math.atan2(b-z,a-x)
  add((x+a)/2,3,(z+b)/2,len,2,9,0x5a5365,solid,box,ang)
  for(const side of [-4,4])for(let j=0;j<=24;j++){
   const f=.2+.6*j/24,xx=x+(a-x)*f+side*Math.sin(ang),zz=z+(b-z)*f+side*Math.cos(ang),ht=9+25*((j-12)/12)**2
   add(xx,(ht+4)/2,zz,j%24?.19:2.2,ht-4,j%24?.19:2.2,0x3b3449)
   add(xx,ht,zz,.6,.6,.6,0xffda9a,trim)
  }
 }
 for(const p of parks){
  if(p.length<6)continue
  for(let i=0;i<p.length;i+=4){
   const x=p[i]/10,z=p[i+1]/10
   if(floor(x,z)>0)continue
   add(x,1,z,.23,2,.23,0x483343);add(x,2.6,z,2.3,2.7,2.3,0x245555,solid,leaf)
  }
 }
 // Street posts follow the centerline tangent, facing the nearest traffic lane.
 const day=new T.MeshBasicMaterial()

 for(const [w,x,z,a,b] of roads){
   if(w<24||Math.hypot(a-x,b-z)<126||rng()>.69)continue
   const side=rng()>.5?1:-1,ang=-Math.atan2(b-z,a-x)
   const lx=(x+a)/20+side*sin(ang)*(w/20+.31),lz=(z+b)/20+side*cos(ang)*(w/20+.31)
   if(floor(lx,lz)>0)continue
   if(w>=30){
    const len=Math.hypot(x-a,z-b)/10
    for(let t=0;t<len-4;t+=3){
      const xx=x/10+(a-x)/10*(t+2)/len,zz=z/10+(b-z)/10*(t+2)/len
      add(xx,.037,zz,1.4,1,.11,0xe7a662,trim,plane,ang)
    }
    for(let i=-w/20+.32;i<w/20;i+=.69)add(x/10+cos(ang)*3.53+sin(ang)*i,.04,z/10-sin(ang)*3.53+cos(ang)*i,1.46,1,.35,0xbeb7bb,trim,plane,ang)
   }
   add(lx,1.57,lz,.075,3.14,.075,0x262339,trim)
   const px=lx-side*sin(ang)*.36,pz=lz-side*cos(ang)*.36
   add(px,3.14,pz,.19,.09,.86,0x363448,trim,box,ang)
   add(px,3.06,pz,.16,.082,.55,0xffdb80,day,box,ang)
   add(px,3.04,pz,1.82,1.82,1,0xff9535,beacon,billboard)
   add(px,.03,pz,3.9,1,4.7,0x99502e,beacon,plane)
 }
 // Central Park's canopy breaks up the grid while leaving space for traversal.
 for(let i=0;i<1470;i++){
  const x=-179+rng()*170,z=-1153+rng()*842
  const clump=sin(x*.13+z*.061)+sin(z*.074-x*.015)
  if(clump<-.38||floor(x,z)>0||Math.hypot((x+93)/64,(z+867)/59)<1)continue
  const size=3+rng()*4
  add(x,1.6,z,.38,3.2,.38,0x402d34,solid)
  add(x,3.2,z,size,size*1.04,size,[0x285c48,0x226561,0x52723d,0x53815a][i%4],solid,leaf)
 }
 for(let i=0;i<1700;i++){
  const x=(rng()<.5?-1:1)*(690+rng()*240),z=rng()*4400-2900,h=10+rng()**2*110
  add(x,h/2,z,17+rng()*21,h,22,0x473957)
 }
 const water=new T.Mesh(new T.PlaneGeometry(18000,18000),new T.ShaderMaterial({
  uniforms:{time:{value:0}},
  vertexShader:'varying vec3 pos;void main(){pos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);}',
  fragmentShader:`varying vec3 pos;uniform float time;
  void main(){
    vec3 ray=pos-cameraPosition;
    float r=length(ray);
    vec2 p=vec2(pos.x*.316,pos.z*1.06);
    float wriggle=sin(2.1*p.x+p.y*.23-time*.39)*1.53+sin(p.y*.75+p.x*.62+time*.82);
    float v=sin(p.y+sin(p.x*1.2+time)+cos(p.y*.37+time*.57)+wriggle)*.61+sin(p.x*.41+p.y*1.43-time*.8)*.41;
    v+=sin(3.4*p.x+2.7*p.y+wriggle)*.38+sin(3.7*p.x-2.3*p.y+wriggle*.49+time)*.18;
    v*=1.-.76*smoothstep(75.,500.,r);
    vec3 col=mix(vec3(.055,.13,.253),vec3(.34,.27,.45),.44+.3*v);
    float light=pow(max(dot(normalize(ray.xz),normalize(vec2(.47,-1.))),0.),22.);
    col+=vec3(1.,.42,.18)*(.4+.35*v)*light;
    col+=vec3(.5,.35,.28)*smoothstep(.97,1.21,v);
    gl_FragColor=vec4(mix(col,vec3(.84,.4,.45),smoothstep(40.,1380.,r)),1.);
  }`
 }))
 water.rotation.x=-Math.PI/2;water.position.y=-1.1;scene.add(water)
 for(let j=0;j<40;j++){
  const x=-290+rng()*15,z=1829+rng()*24
  add(x,1,z,.18,2,.18,0x54404a);add(x,2.3,z,2.8,2.6,2.8,0x397651,solid,leaf)
 }
 for(const [x,z] of [[-71,1581],[-200,1681],[-341,1823],[17,1807]]){
  add(x,.3,z,6,2,18,0xff8f26);add(x,2,z,5,2,12,0xd5c5af);add(x,3,z,5.2,.82,12.1,0x263953)
  add(x,4,z,5.3,.64,12.5,0xffebc4)
 }
 for(let i=0;i<4600;i++)add((rng()-.5)*1650,-1,rng()*5100-3100,1+rng()*12,1,.11,rng()<.7?0x886990:0xffad87,trim,plane)
 const clusters=[]
 for(const {geo,mat,items} of groups.values()){
  const m=new T.InstancedMesh(geo,mat,items.length)
  items.forEach(([matrix,c],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,c)})
  scene.add(m)
  if(!mat.map||mat===beacon)clusters.push([m,items[0][0].elements[14]])
 }
 const updateTraffic=traffic(scene)
 return (t,cam)=>{
  for(const [m,z] of clusters)m.visible=Math.abs(cam.position.z-z)<1190
  updateSkyline(cam);updateStatue(t);water.material.uniforms.time.value=t;sky.position.copy(cam.position);sky.material.uniforms.time.value=t
  updateTraffic(t,cam)
 }
}
const billboard=new T.PlaneGeometry()

// Each vehicle combines body, wheels, glazing and lights into a reusable mesh.
// Only animate those on streets close enough to be visible.
function traffic(scene){
 const tracks=roads.filter(r=>r[0]>=23&&Math.hypot(r[1]-r[3],r[2]-r[4])>125).map(([w,x,z,a,b],i)=>{
  let len=Math.hypot(a-x,b-z)/10,ang=-Math.atan2(b-z,a-x)
  const sign=i%2?1:-1
  if(sign<0){[x,z,a,b]=[a,b,x,z];ang+=PI}
  return {x:x/10,z:z/10,dx:(a-x)/10,dz:(b-z)/10,ang,offset:w*.022,speed:(4+i%6)/len,i}
 })
 const cars=[0xf8a709,0x283453,0x9a4345,0xe2e3eb].map((body,index)=>{
  const parts=[]
  function part(x,y,z,w,h,d,col,wheel=false){
   const g=wheel?new T.CylinderGeometry(w,w,d,8).rotateX(PI/2):new T.BoxGeometry(w,h,d)
   const colors=[],c=new T.Color(col)
   for(let i=0;i<g.attributes.position.count;i++)colors.push(c.r,c.g,c.b)
   g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
   parts.push(g.translate(x,y,z))
  }
  part(0,.29,0,2.05,.30,.86,body)
  part(0,.19,0,2.08,.1,.87,0x171528)
  part(-.07,.568,0,1.20,.27,.74,0x223149)
  part(-.12,.728,0,1.11,.082,.76,body)
  part(-.14,.581,0,.065,.28,.762,body)
  if(!index)part(0,.84,0,.23,.14,.41,0xffec9b)
  for(const s of [-1,1]){
   for(const end of [-1,1])part(.68*end,.158,.385*s,.155,.155,.123,0x151522,true)
   part(1.035,.34,s*.286,.052,.125,.24,0xffedb6)
   part(-1.033,.34,s*.286,.056,.113,.218,0xff352f)
  }
  const mesh=new T.InstancedMesh(mergeGeometries(parts),new T.MeshBasicMaterial({vertexColors:true}),120)
  mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh);return mesh
 })
 const o=new T.Object3D()
 return (t,cam)=>{
  for(const mesh of cars)mesh.count=0
  const {x:cx,z:cz}=cam.position
  for(const {x,z,dx,dz,ang,offset,speed,i} of tracks){
   if((cx-x)**2+(cz-z)**2>216**2)continue
   const mesh=cars[i%5===4?0:i%4]
   if(mesh.count>=120)continue
   const u=(t*speed+i*.6173)%1
   o.position.set(x+dx*u+sin(ang)*offset,.025,z+dz*u+cos(ang)*offset)
   o.rotation.y=ang;o.updateMatrix()
   mesh.setMatrixAt(mesh.count++,o.matrix)
  }
  for(const mesh of cars)mesh.instanceMatrix.needsUpdate=true
 }
}
