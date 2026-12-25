import * as T from 'three'
import { dice, shore } from './island.js'
import { sunlight } from './daylight.js'

// The wind texture is periodic. Two independently travelling copies add short
// ripples over the longer, vertex-displaced swells.
function wind() {
  const random = dice(2491),
    n = 256
  const h = new Float32Array(n * n),
    texels = new Uint8Array(n * n * 4)
  for (let k = 4; k <= 128; k *= 2) {
    const field = Float32Array.from({ length: k * k }, random)
    const at = (x, z) => field[(z % k) * k + (x % k)]
    for (let i = 0; i < h.length; i++) {
      const x = ((i % n) * k) / n,
        z = (((i / n) | 0) * k) / n,
        a = x | 0,
        b = z | 0
      let u = x - a,
        v = z - b
      u = u * u * (3 - 2 * u)
      v = v * v * (3 - 2 * v)
      h[i] +=
        (((at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) +
          (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v) *
          4) /
        k
    }
  }
  for (let i = 0; i < h.length; i++) {
    const x = i % n,
      z = (i / n) | 0
    texels[i * 4] = Math.min(
      255,
      Math.max(0, 128 + 1850 * (h[z * n + ((x + 1) % n)] - h[i])),
    )
    texels[i * 4 + 1] = Math.min(
      255,
      Math.max(0, 128 + 1850 * (h[(i + n) % h.length] - h[i])),
    )
    texels[i * 4 + 2] = Math.min(255, h[i] * 125)
    texels[i * 4 + 3] = 255
  }
  const tex = new T.DataTexture(texels, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}

const waves = `
uniform float time;
varying vec3 pos;
varying vec2 slope;
void wave(vec2 dir,float freq,float amp,float speed,inout float height,inout vec2 grad){
 float phase=dot(pos.xz,dir)*freq+speed*time;
 height+=amp*sin(phase);
 grad+=dir*(amp*freq*cos(phase));
}
void main(){
 vec2 q=position.xy;
 float reach=max(abs(q.x),abs(q.y));
 pos=vec3(cameraPosition.x,-1.1,cameraPosition.z);
 pos.xz+=q*(30.+135.*reach*reach+3400.*pow(reach,8.));
 float h=0.;
 slope=vec2(0.);
 wave(vec2(.35,.94),1.9,.049,1.39,h,slope);
 wave(vec2(-.61,.8),3.1,.031,-1.78,h,slope);
 wave(vec2(.86,.52),.71,.066,1.31,h,slope);
 pos.y+=h;
 gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
}`
const surface = `
uniform float time, storm;
uniform sampler2D wind;
uniform vec4 swimmer;
varying vec3 pos;
varying vec2 slope;
${sunlight}
void main(){
 vec3 v=cameraPosition-pos;
 float r=length(v);
 v/=r;
 vec3 a=texture2D(wind,pos.xz*vec2(.11,.18)+time*vec2(.021,.053)).rgb;
 vec3 b=texture2D(wind,pos.zx*vec2(.39,.16)+time*vec2(-.057,.018)).rgb;
 vec3 c=texture2D(wind,pos.xz*vec2(.012,.027)-time*vec2(.007,.003)).rgb;
 vec2 grad=slope+(a.xy+b.yx-1.)*.39+(c.xy-.5)*.29;
 vec2 delta=pos.xz-swimmer.xy;
 float dist=length(delta),foam=0.;
 if(dist<12.){
  float run=length(swimmer.zw);
  vec2 f=swimmer.zw/max(run,.01);
  float aft=-dot(delta,f),side=abs(dot(delta,vec2(f.y,-f.x)));
  float trail=smoothstep(-.1,.65,aft)*(1.-smoothstep(.2,8.,aft))*smoothstep(.1,4.,run);
  vec3 froth=texture2D(wind,pos.xz*.84+time*vec2(.061,.08)).rgb;
  float edge=abs(side-.14-.24*aft+.18*(a.y+b.x-1.));
  float ring=sin(dist*14.-time*7.+(a.y+b.x)*1.91);
  grad+=delta/max(.1,dist)*ring*.21*exp(-dist*.71);
  foam=smoothstep(.49,.96,froth.x*.75+a.y*.31+.09*ring)*(1.-smoothstep(.16,.71,dist))*.75;
  foam+=trail*exp(-edge*4.8)*smoothstep(.29,.91,froth.y*.8+b.x*.38);
 }
 vec3 n=normalize(vec3(-grad.x,1.,-grad.y));
 vec3 refl=reflect(-v,n);
 float fres=pow(1.-max(dot(n,v),0.),3.);
 vec3 deep=mix(vec3(.038,.235,.255),vec3(.105,.419,.444),c.z*.65+grad.y*.63);
 vec3 sky=mix(vec3(.738,.833,.872),vec3(.207,.477,.700),smoothstep(.0,.72,refl.y));
 // Sample the city elevation along the reflected ray. Broken silhouettes
 // move with wave normals and parallax as the camera crosses the channel.
 float tower=0.;
 if(refl.y<.58){
  for(int j=1;j<=7;j++){
   float d=float(j*j)*3.;
   vec3 p=pos+refl*d;
   p.y=max(1.,p.y);
   tower=max(tower,(1.-sunlight(p))*(1.-.0029*d));
  }
 }
 sky=mix(sky,vec3(.143,.238,.297)+c.y*.136,tower);
 vec3 col=mix(deep,sky,.19+.73*fres);
 vec3 sun=normalize(vec3(1,3,-2));
 float glint=max(0.,dot(sun,refl));
 col+=vec3(1.,.952,.809)*(pow(glint,65.)*.4+pow(glint,520.)*1.24);
 col=mix(col,vec3(.805,.964,.987),min(.96,foam));
 col*=mix(.76,1.,sunlight(pos+vec3(0.,2.,0.)));
 vec3 haze=mix(vec3(.753,.847,.898),vec3(.70,.286,.52),storm);
 vec3 overcast=col*vec3(.92,.52,.82)+vec3(.08,.018,.082);
 gl_FragColor=vec4(mix(mix(col,overcast,storm),haze,1.-exp(-.0000041*r*r)),1.);
}`
export function harbor(scene, shadow) {
  const uniforms = {
    time: { value: 0 },
    storm: { value: 0 },
    wind: { value: wind() },
    shadeMap: { value: shadow },
    swimmer: { value: new T.Vector4() },
  }
  const water = new T.Mesh(
    new T.PlaneGeometry(2, 2, 104, 104),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: waves,
      fragmentShader: surface,
      side: T.DoubleSide,
    }),
  )
  water.renderOrder = 12
  water.frustumCulled = false
  scene.add(water)
  const v = [],
    idx = []
  for (const ring of shore)
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length,
        a = v.length / 3
      v.push(
        ring[i],
        0.025,
        ring[i + 1],
        ring[j],
        0.025,
        ring[j + 1],
        ring[i],
        -1.5,
        ring[i + 1],
        ring[j],
        -1.5,
        ring[j + 1],
      )
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
    }
  const quay = new T.BufferGeometry()
  quay.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  quay.setIndex(idx)
  quay.computeVertexNormals()
  scene.add(
    new T.Mesh(
      quay,
      new T.MeshLambertMaterial({ color: 0x706c61, side: T.DoubleSide }),
    ),
  )
  const spray = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial({
      color: 0xd3f8fc,
      transparent: true,
      opacity: 0.79,
      depthWrite: false,
    }),
    54,
  )
  spray.frustumCulled = false
  scene.add(spray)
  const d = new T.Object3D()
  return (t, focus) => {
    uniforms.time.value = t
    uniforms.storm.value = scene.userData.storm || 0
    const wet = !!focus?.swimming
    spray.visible = wet
    if (!wet) {
      uniforms.swimmer.value.set(1e5, 1e5, 0, 0)
      return
    }
    const { x, z, vx, vz, yaw } = focus
    uniforms.swimmer.value.set(x, z, vx, vz)
    const move = Math.min(1, Math.hypot(vx, vz) / 6)
    for (let i = 0; i < 54; i++) {
      const u = (t * (1.7 + 0.19 * (i % 4)) + 0.618 * i) % 1,
        s = i % 2 ? 1 : -1
      const side = s * (0.136 + u * (0.194 + 0.133 * Math.sin(i * 38))),
        front = 0.26 - 0.38 * u
      d.position.set(
        x + Math.cos(yaw) * side + Math.sin(yaw) * front - vx * u * 0.17,
        -1.14 +
          4 *
            u *
            (1 - u) *
            (0.085 + 0.14 * move) *
            (0.68 + 0.33 * Math.cos(i * 7)),
        z + Math.sin(yaw) * side - Math.cos(yaw) * front - vz * u * 0.17,
      )
      d.scale.setScalar((0.006 + 0.012 * move) * (1 - 0.55 * u))
      d.scale.y *= 1.4
      d.updateMatrix()
      spray.setMatrixAt(i, d.matrix)
    }
    spray.instanceMatrix.needsUpdate = true
  }
}
