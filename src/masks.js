import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
const {sin,cos,sqrt,PI}=Math
const V=T.Vector3
function build(q,g,c,rough=.45,metal=.19){
 const m=new T.Mesh(g,new T.MeshStandardMaterial({color:c,side:T.DoubleSide,roughness:rough,metalness:metal}))
 q.add(m);return m
}
function smooth(points,n=40){return new T.CatmullRomCurve3(points.map(a=>new V(...a))).getPoints(n)}
function wire(points,r,n=28){return new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new V(...p))),n,r,4,false)}
function patch(q,pts,depth,c,offset){
 const x0=pts.reduce((n,p)=>n+p[0],0)/pts.length,y0=pts.reduce((n,p)=>n+p[1],0)/pts.length
 const arr=[],ix=[],N=pts.length
 for(let j=0;j<=6;j++){
  const f=j/6
  for(let i=0;i<N;i++){
   const p=pts[i],x=x0+(p[0]-x0)*f,y=y0+(p[1]-y0)*f
   arr.push(x,y,depth(x,y)+offset+(1-f*f)*.004)
   const b=i+j*N,k=(i+1)%N+j*N
   if(j)ix.push(b-N,k-N,b,b,k-N,k)
  }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(arr,3));g.setIndex(ix);g.computeVertexNormals()
 return build(q,g,c,.33,.26)
}
export function webMask(head,detail){
 const shape=smooth([[0,-.125,.086],[.038,-.121,.073],[.069,-.098,.043],[.084,-.047,.017],[.096,.018,.005],[.092,.093,.004],[.071,.144,-.002],[.029,.173,-.008],[0,.177,-.01]],60)
 function ring(y){
  let n=1;while(n<shape.length-1&&shape[n].y<y)n++
  return shape[n-1].clone().lerp(shape[n],(y-shape[n-1].y)/(shape[n].y-shape[n-1].y))
 }
 function polar(a,y,e=0){
  const p=ring(y),r=p.x+e
  return [r*sin(a),y,p.z+r*1.29*cos(a)+Math.max(0,cos(a))**16*.009*Math.exp(-((y+.005)**2)/.0007)]
 }
 const depth=(x,y)=>polar(Math.asin(T.MathUtils.clamp(x/ring(y).x,-.995,.995)),y)[2]
 const arr=[],ix=[],N=detail?72:40
 for(let j=0;j<shape.length;j++)for(let i=0;i<N;i++){
  const a=i*2*PI/N,p=shape[j];arr.push(...polar(a,p.y))
  const b=i+j*N,k=(i+1)%N+j*N
  if(j)ix.push(b-N,k-N,b,b,k-N,k)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(arr,3));geo.setIndex(ix);geo.computeVertexNormals()
 const mask=build(head,geo,0xc61928,.48,.13)
 mask.material.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','diffuseColor.rgb*=.927+.113*fract(sin(dot(gl_FragCoord.xy,vec2(3.1899,12.744)))*18336.3);')}
 const web=[]
 for(let i=0;i<18;i++)web.push(wire(shape.slice(1,-1).map(p=>polar(i*PI/9,p.y,.00078)),.00124,detail?36:18))
 for(let j=-4;j<=5;j++){
  const pts=[]
  for(let i=0;i<=108;i++)pts.push(polar(i*PI/54,j*.028+.0055*cos(i*PI/3),.00072))
  web.push(wire(pts,.00124,detail?132:72))
 }
 build(head,mergeGeometries(web),0x28172a,.31,.62)
 for(const s of [-1,1]){
  const poly=[[.009,.034],[.028,.041],[.053,.057],[.079,.077],[.085,.082],[.082,.055],[.079,.032],[.069,.011],[.057,.002],[.04,-.002],[.025,.003],[.016,.015]].map(([x,y])=>[s*x,y])
  patch(head,poly,depth,0x060813,.0036)
  const glass=patch(head,poly.map(([x,y])=>[.046*s+(x-.046*s)*.793,.029+(y-.029)*.752]),depth,0xe9f8ff,.0074)
  glass.material.emissive.set(0x8194a0)
 }
}
function lock(points,width,depth){
 const path=smooth(points,16),v=[],ix=[]
 for(let j=0;j<=16;j++){
  const f=j/16,o=path[j],w=width*(.84+.16*sin(f*PI))*(1-f**3.3)
  for(let i=0;i<9;i++){
   const a=i*2*PI/9
   v.push(o.x+w*cos(a),o.y+.002*cos(a),o.z+depth*sin(a)*(1-f*f))
   const n=j*9+i,k=j*9+(i+1)%9
   if(j)ix.push(n-9,n,k,k,k-9,n-9)
  }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(ix);g.computeVertexNormals();return g
}
export function catGear(bones,detail){
 const head=bones.head,hair=new T.Group();head.add(hair)
 const white=[],silk=[],light=[],fur=[]
 for(const s of [-1,1]){
  const angle=s*.19
  const spot=(x,y,z,w,h,r,c)=>{
   const m=build(head,new T.SphereGeometry(1,24,16),c,.25,.04)
   m.position.set(s*x,y,z);m.scale.set(w,h,r);m.rotation.z=angle;return m
  }
  spot(.0358,.0397,.0876,.0156,.0148,.016,0xf9efea)
  spot(.035,.04,.103,.0063,.0072,.0025,0x2b777d)
  spot(.035,.04,.105,.0035,.005,.0014,0x101320)
  spot(.032,.043,.106,.0012,.0012,.0008,0xffffff)
  const mask=(x,y)=>.13-.52*Math.abs(x)-.12*Math.abs(.04-y)
  const pts=[[0,.024],[.017,.028],[.031,.023],[.043,.025],[.066,.054],[.081,.074],[.048,.062],[.023,.058],[0,.045]]
  const g=[]
  for(const [x,y] of pts)g.push([s*x,y,mask(s*x,y)])
  const path=(p)=>wire(p.map(([x,y,z])=>[s*x,y,z]),.0045,30)
  build(head,path([[0,.041,.13],[.024,.053,.117],[.052,.056,.099],[.083,.074,.078]]),0x0a0b16)
  build(head,path([[0,.025,.132],[.019,.028,.115],[.038,.022,.109],[.058,.035,.095],[.082,.073,.077]]),0x0a0b16)
  patch(head,[[.048,.052],[.085,.084],[.082,.047],[.039,.019],[.054,.041]].map(([x,y])=>[s*x,y]),mask,0x090b13,.005)
  for(let j=0;j<18;j++){
   const a=j/17*1.43,z=.09-.013*j
   const pts=[[s*.011,.173,-.01],[s*(.068+.038*sin(a)),.134,.011+z*.68],[s*(.097+.025*sin(a)),.035,z],[s*(.114+.02*cos(a)),.004-.105*sin(a),z-.019],[s*(.127+.025*cos(a)),-.15-.068*sin(a),z-.037],[s*(.135+.064*sin(a)),-.33-.16*sin(a)+.028*cos(j*5),z-.066]]
   ;[white,silk,light][j%3].push(lock(pts,.026,.027))
  }
  for(let j=0;j<26;j++){
   const dx=.055+.005*j,dy=.24+.0045*j
   fur.push(lock([[s*dx,dy,.136],[s*(dx+.014),dy+.013,.152-.0019*j],[s*(dx+.042),dy+.016+.012*cos(j*3),.151-.002*j]],.013,.012))
  }
 }
 for(let j=0;j<14;j++)[white,silk,light][j%3].push(lock([[.065,.139,-.026],[.032,.173,.039-j*.003],[-.02,.148+j*.002,.095-j*.004],[-.068,.103+j*.003,.108-j*.004],[-.103,.012+j*.005,.099-j*.007],[-.075,-.133+j*.007,.092-j*.006]],.023,.014))
 for(let i=0;i<3;i++)build(hair,mergeGeometries([white,silk,light][i]),[0xcfd1df,0x929bb3,0xffffff][i],.36,.12)
 build(bones.spine_03,mergeGeometries(fur),0xeeeef2)
 const top=build(head,new T.SphereGeometry(1,32,18,0,2*PI,0,1.95),0xc8cad7)
 top.position.set(0,.061,-.027);top.scale.set(.113,.122,.119)
 const lips=build(head,wire([[-.023,-.031,.121],[-.011,-.034,.128],[0,-.035,.13],[.011,-.034,.128],[.023,-.032,.122]],.0027),0x93203b)
 return (p,t)=>{hair.rotation.x=.035*sin(2*t)-.2*Math.min(1,Math.hypot(p.vx,p.vz)/32)}
}
