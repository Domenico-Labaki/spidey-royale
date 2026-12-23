import * as T from 'three'
import {blocks} from './island.js'

// Standalone atlas for the shop windows on the lower levels. Original storefronts
// are shared by every district, without one mesh / material per business.
function storefronts() {
 const sheet=document.createElement('canvas');sheet.width=1024;sheet.height=1024
 const g=sheet.getContext('2d')
 const names=['DELI   •   24 HRS','C O F F E E','PIZZA','M A R K E T','SUBWAY','FLORIST','DINER  421','BOOKS']
 const awnings=['#2e766b','#171f3b','#d7422a','#192739','#36445a','#643767','#128d95','#68553e']
 for(let j=0;j<8;j++){
  g.save();g.translate(j%2*512,(j>>1)*256)
  g.fillStyle='#17172b';g.fillRect(0,0,512,256)
  const window=g.createLinearGradient(0,82,0,244)
  window.addColorStop(0,'#ffecaa');window.addColorStop(.42,j%3?'#c97b51':'#579aae');window.addColorStop(1,'#382645')
  for(let pane=0;pane<5;pane++){
   const x=18+pane*97
   g.fillStyle=window;g.fillRect(x,80,90,150)
   g.fillStyle='#15142c66';g.fillRect(x,104,90,5)
   g.fillStyle='#ffe7ae';g.fillRect(x+19,86,51,4)
   g.fillStyle='#261d33'
   if(pane!==2)for(let row=0;row<2;row++){
    g.fillRect(x,176+row*39,90,5)
    for(let k=0;k<6;k++){
     const h=7+((pane*59+row*17+k*31+j*27)%19)
     g.fillStyle=['#692f3e','#a8483a','#342e46','#54405a'][(k+row+j)%4]
     g.fillRect(x+5+k*14,176+row*39-h,11,h)
    }
   }else{
    g.fillStyle='#281e35';g.fillRect(x+8,111,74,4);g.fillRect(x+12,170,5,29)
    g.fillStyle='#ff6b4a';g.fillRect(x+18,128,52,19)
    g.fillStyle='#fff7e0';g.font='bold 15px Arial';g.fillText('OPEN',x+22,143)
   }
   g.fillStyle='#e3f9ff29';g.beginPath();g.moveTo(x+52,80);g.lineTo(x+84,80);g.lineTo(x+30,229);g.lineTo(x,229);g.fill()
  }
  g.fillStyle=awnings[j];g.fillRect(0,12,512,57)
  g.fillStyle='#fff7dd';g.fillRect(0,68,512,4)
  g.font='900 42px Arial';g.textAlign='center';g.fillText(names[j],256,55,464)
  g.restore()
 }
 const map=new T.CanvasTexture(sheet);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 return map
}
export function skyline(scene,wall){
 const sheet=document.createElement('canvas');sheet.width=1536;sheet.height=2048
 wall.forEach(({map},i)=>sheet.getContext('2d').drawImage(map.image,i%3*512,(i/3|0)*1024))
 const tex=new T.CanvasTexture(sheet);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
 const shopMap=storefronts()
 const mat=new T.MeshBasicMaterial({map:tex,side:T.DoubleSide,vertexColors:true})
 mat.onBeforeCompile=s=>{
  s.uniforms.shopMap={value:shopMap}
  s.vertexShader='attribute float tile; varying float style; varying vec3 world;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n style=tile;world=position;')
  s.fragmentShader='uniform sampler2D shopMap; varying float style; varying vec3 world;\n'+s.fragmentShader.replace('#include <map_fragment>',`
   if(style>-.1){
    vec2 uv0=(vec2(mod(style,3.),1.-floor(style/3.))+.008+.984*fract(vMapUv))/vec2(3.,2.);
    diffuseColor*=texture2D(map,uv0);
    // Concrete trim catches the last light, with cooler shaded alley walls.
    vec2 edge=abs(fract(vMapUv*vec2(4.,8.))-.5);
    float trim=smoothstep(.461,.49,edge.x)*.75+smoothstep(.453,.5,edge.y)*.25;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.066,.102),trim*.8);
    float level=smoothstep(3.,80.,world.y);
    diffuseColor.rgb*=.68+.55*level;
    vec3 view=normalize(cameraPosition-world);
    float light=pow(max(0.,dot(view.xz,normalize(vec2(-.47,1.)))),4.);
    diffuseColor.rgb+=vec3(.23,.072,.026)*light*level;
    if(world.y<3.45){
      float shop=mod(style*3.+floor(vMapUv.y*4.+.0005),8.);
      vec2 scroll=vec2(fract(vMapUv.x*4.),world.y/3.45);
      vec2 uvShop=(vec2(mod(shop,2.),3.-floor(shop/2.))+.005+.99*scroll)/vec2(2.,4.);
      diffuseColor.rgb=texture2D(shopMap,uvShop).rgb;
    }
   }else{
    vec2 tileDist=abs(fract(world.xz*.42)-.5);
    float seam=smoothstep(.461,.498,max(tileDist.x,tileDist.y));
    diffuseColor.rgb*=1.-.26*seam;
   }
  `)
 }
 const sectors=new Map(), meshes=[]
 for(const b of blocks){
  if(b.statue||b.torch)continue
  const key=Math.floor(b.x/112)+100*Math.floor(b.z/112)
  if(!sectors.has(key))sectors.set(key,[])
  sectors.get(key).push(b)
 }
 for(const group of sectors.values()){
  const v=[],uv=[],tile=[],color=[],ix=[]
  function pt(x,y,z,u,w,k,c){v.push(x,y,z);uv.push(u,w);tile.push(k);color.push(...c)}
  for(const b of group){
   const {p,h,style}=b
   const shape=[]
   // Landmark tops use setbacks; the full ground footprint remains unchanged.
   const empire=b.landmark==='Empire State', trade=b.landmark==='One World Trade',chrysler=b.landmark==='Chrysler'
   const tiers=empire?[[0,1,1],[.35,1,1],[.35,.71,.9],[.5,.71,.9],[.5,.48,.82],[.92,.48,.82],[.92,.32,.62],[1,.32,.62]]:trade?[[0,1,1],[1,.7,.7]]:chrysler?[[0,1,1],[.35,1,1],[.35,.67,.67],[.87,.67,.67],[.87,.55,.55],[1,.55,.55]]:[[0,1,1],[1,1,1]]
   for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length,x=p[i],z=p[i+1],a=p[j],d=p[j+1],len=Math.hypot(x-a,z-d)
    if(len===0)continue
    const l=.61+.49*Math.abs((a-x)/len),t=Math.max(.08,len/30),off=(Math.abs(Math.ceil(b.z))%6)*.25
    const tint=[l,l*.91,l*.96]
    for(let k=0;k<tiers.length;k++){
     const [f,sx,sz]=tiers[k],n=tile.length
     pt(b.x+(x-b.x)*sx,f*h,b.z+(z-b.z)*sz,0,f*h/60+off,style,tint)
     pt(b.x+(a-b.x)*sx,f*h,b.z+(d-b.z)*sz,t,f*h/60+off,style,tint)
     if(k)ix.push(n-2,n-1,n+1,n-2,n+1,n)
    }
    shape.push(new T.Vector2(v[v.length-6],v[v.length-4]))
   }
   const n=tile.length
   const faces=T.ShapeUtils.triangulateShape(shape,[])
   for(const p of shape)pt(p.x,h,p.y,0,0,-1,[.085+.006*style,.062+.006*style,.122+.008*style])
   for(const f of faces)ix.push(n+f[0],n+f[1],n+f[2])
  }
  const geo=new T.BufferGeometry()
  for(const [k,data,d] of [['position',v,3],['uv',uv,2],['tile',tile,1],['color',color,3]])geo.setAttribute(k,new T.Float32BufferAttribute(data,d))
  geo.setIndex(ix)
  const m=new T.Mesh(geo,mat);geo.computeBoundingSphere();scene.add(m);meshes.push(m)
 }
 return cam=>{
  for(const m of meshes){
   const {center,radius}=m.geometry.boundingSphere
   m.visible=center.distanceToSquared(cam.position)<(radius+800)**2
  }
 }
}
