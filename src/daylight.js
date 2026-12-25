import * as T from 'three'
import { blocks } from './island.js'
import { WIDTH, HEIGHT, OFFSET } from './cartography.js'

// At this sun angle each metre north receives a shadow from the next row
// half a metre east and 1.5 metres higher. Sweep the roof height field once,
// then sample the resulting elevation of the shadow boundary on every floor.
export function daylight(scene) {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const g = canvas.getContext('2d', { willReadFrequently: true })
  g.translate(WIDTH / 2, HEIGHT / 2 + OFFSET)
  for (const { p, h } of blocks.slice().sort((a, b) => a.h - b.h)) {
    g.fillStyle = 'rgb(' + Math.min(255, Math.round(h)) + ',0,0)'
    g.beginPath()
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
    g.closePath()
    g.fill()
  }
  const raw = g.getImageData(0, 0, WIDTH, HEIGHT).data
  const height = new Uint8Array(WIDTH * HEIGHT)
  for (let z = 0, i = 0; z < HEIGHT; z++) {
    const offset = WIDTH - (z & 1)
    for (let x = 0; x < WIDTH; x++, i++) {
      const ray = z && x < WIDTH - 1 ? height[i - offset] - 1 - (z & 1) : 0
      height[i] = Math.max(raw[i * 4], ray)
    }
  }
  const shadow = new T.DataTexture(height, WIDTH, HEIGHT, T.RedFormat)
  shadow.magFilter = shadow.minFilter = T.LinearFilter
  shadow.needsUpdate = true
  scene.fog = new T.FogExp2(0xb4cfdf, 0.00194)
  scene.add(new T.HemisphereLight(0xe2f3ff, 0x92949c, 1.76))
  const light = new T.DirectionalLight(0xfff2d8, 2.43)
  light.position.set(1, 3, -2)
  scene.add(light)
  const rim = new T.DirectionalLight(0xadcfff, 1.04)
  rim.position.set(-4, 2, 4)
  scene.add(rim)
  return shadow
}

export const sunlight = `
uniform sampler2D shadeMap;
float sunlight(vec3 world){
  vec2 uv=(world.xz+vec2(${WIDTH / 2 + 0.45},${HEIGHT / 2 + OFFSET - 0.95}))/vec2(${WIDTH}.,${HEIGHT}.);
  float horizon=texture2D(shadeMap,uv).r*255.;
  return smoothstep(-2.6,.0, world.y-horizon);
}
vec3 solar(float lit){
  return mix(vec3(.51,.605,.718),vec3(1.09,1.03,.97),lit);
}
`

export function shaded(material, shadow) {
  material.onBeforeCompile = (s) => {
    s.uniforms.shadeMap = { value: shadow }
    s.vertexShader =
      'varying vec3 point;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
     #include <project_vertex>
     #ifdef USE_INSTANCING
     point=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
     #else
     point=(modelMatrix*vec4(transformed,1.)).xyz;
     #endif
   `,
      )
    s.fragmentShader =
      sunlight +
      'varying vec3 point;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
    #include <color_fragment>
    diffuseColor.rgb*=solar(sunlight(point));
   `,
      )
  }
  return material
}

export function atmosphere(scene) {
  const sky = new T.Mesh(
    new T.SphereGeometry(2900, 36, 22),
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, storm: { value: 0 } },
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `
   varying vec3 ray;
   uniform float time, storm;
   float hash(vec2 p){
    vec3 q=fract(p.xyx*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
   }
   float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
   }
   void main(){
    vec3 d=normalize(ray);
    float h=max(0.,d.y);
    vec3 sun=normalize(vec3(1,3,-2));
    float dist=length(d-sun);
    vec3 col=mix(vec3(.77,.86,.907),vec3(.31,.64,.881),smoothstep(-.06,.44,h));
    col=mix(col,vec3(.118,.374,.692),smoothstep(.2,1.,h));
    col+=vec3(1.,.97,.78)*(.22*exp(-2.8*dist)+.74*exp(-16.*dist));
    vec2 p=d.xz/(h+.067)*vec2(2.2,2.8)+time*vec2(.006,.002);
    float a=noise(p);
    float n=a*.49+noise(2.18*p)*.26+noise(5.6*p)*.14+noise(12.4*p)*.067+noise(28.1*p)*.035;
    vec3 clouds=mix(vec3(.98,.994,1),vec3(.676,.769,.848),smoothstep(.5,.89,n)*.83);
    col=mix(col,clouds,smoothstep(.46,.67,n)*smoothstep(.015,.23,h));
    col=mix(col,vec3(1.,1.,.99),1.-smoothstep(.025,.032,dist));
    if(storm>0.){
      float bank=smoothstep(.29,.72,n);
      vec3 cloud=mix(vec3(.09,.045,.17),vec3(.64,.23,.47),bank);
      vec3 front=mix(vec3(.70,.286,.52),cloud,smoothstep(.0,.31,h));
      col=mix(col,front,storm);
    }
    gl_FragColor=vec4(col,1.);
   }`,
    }),
  )
  sky.renderOrder = 20
  sky.frustumCulled = false
  scene.add(sky)
  return (t, cam) => {
    sky.position.copy(cam.position)
    sky.material.uniforms.time.value = t
    sky.material.uniforms.storm.value = scene.userData.storm || 0
  }
}
