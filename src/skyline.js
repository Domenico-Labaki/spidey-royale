import * as T from 'three'
import { tower, tiersFor, cladding, tradeTower } from './architecture.js'
import { blocks } from './island.js'
import { shopSpan, wallWinding } from './facades.js'
import { sunlight } from './daylight.js'

// Standalone atlas for the shop windows on the lower levels. Original storefronts
// are shared by every district, without one mesh / material per business.
function storefronts() {
  const sheet = document.createElement('canvas')
  sheet.width = 1024
  sheet.height = 1024
  const g = sheet.getContext('2d')
  const names = [
    'DELI   •   24 HRS',
    'C O F F E E',
    'PIZZA',
    'M A R K E T',
    'SUBWAY',
    'FLORIST',
    'DINER  421',
    'BOOKS',
  ]
  const awnings = [
    '#2e766b',
    '#171f3b',
    '#d7422a',
    '#192739',
    '#36445a',
    '#643767',
    '#128d95',
    '#68553e',
  ]
  for (let j = 0; j < 8; j++) {
    g.save()
    g.translate((j % 2) * 512, (j >> 1) * 256)
    g.fillStyle = '#17172b'
    g.fillRect(0, 0, 512, 256)
    const window = g.createLinearGradient(0, 82, 0, 244)
    window.addColorStop(0, '#ffecaa')
    window.addColorStop(0.42, j % 3 ? '#c97b51' : '#579aae')
    window.addColorStop(1, '#382645')
    for (let pane = 0; pane < 5; pane++) {
      const x = 18 + pane * 97
      g.fillStyle = window
      g.fillRect(x, 80, 90, 150)
      g.fillStyle = '#15142c66'
      g.fillRect(x, 104, 90, 5)
      g.fillStyle = '#ffe7ae'
      g.fillRect(x + 19, 86, 51, 4)
      g.fillStyle = '#261d33'
      if (pane !== 2)
        for (let row = 0; row < 2; row++) {
          g.fillRect(x, 176 + row * 39, 90, 5)
          for (let k = 0; k < 6; k++) {
            const h = 7 + ((pane * 59 + row * 17 + k * 31 + j * 27) % 19)
            g.fillStyle = ['#692f3e', '#a8483a', '#342e46', '#54405a'][
              (k + row + j) % 4
            ]
            g.fillRect(x + 5 + k * 14, 176 + row * 39 - h, 11, h)
          }
        }
      else {
        g.fillStyle = '#281e35'
        g.fillRect(x + 8, 111, 74, 4)
        g.fillRect(x + 12, 170, 5, 29)
        g.fillStyle = '#ff6b4a'
        g.fillRect(x + 18, 128, 52, 19)
        g.fillStyle = '#fff7e0'
        g.font = 'bold 15px Arial'
        g.fillText('OPEN', x + 22, 143)
      }
      g.fillStyle = '#e3f9ff29'
      g.beginPath()
      g.moveTo(x + 52, 80)
      g.lineTo(x + 84, 80)
      g.lineTo(x + 30, 229)
      g.lineTo(x, 229)
      g.fill()
    }
    g.fillStyle = awnings[j]
    g.fillRect(0, 12, 512, 57)
    g.fillStyle = '#fff7dd'
    g.fillRect(0, 68, 512, 4)
    g.font = '900 42px Arial'
    g.textAlign = 'center'
    g.fillText(names[j], 256, 55, 464)
    g.restore()
  }
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
export function skyline(scene, wall, shadow) {
  const sheet = document.createElement('canvas')
  sheet.width = 1536
  sheet.height = 2048
  wall.forEach(({ map }, i) =>
    sheet
      .getContext('2d')
      .drawImage(map.image, (i % 3) * 512, ((i / 3) | 0) * 1024),
  )
  const tex = new T.CanvasTexture(sheet)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  const shopMap = storefronts()
  const mat = new T.MeshBasicMaterial({
    map: tex,
    side: T.DoubleSide,
    vertexColors: true,
  })
  mat.onBeforeCompile = (s) => {
    s.uniforms.shopMap = { value: shopMap }
    s.uniforms.shadeMap = { value: shadow }
    s.vertexShader =
      'attribute float tile, frontage; varying float storefront; varying float style; varying vec3 world;\n' +
      s.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n style=tile;storefront=frontage;world=position;',
      )
    s.fragmentShader =
      sunlight +
      'uniform sampler2D shopMap; varying float storefront; varying float style; varying vec3 world;\n' +
      s.fragmentShader.replace(
        '#include <map_fragment>',
        `
   float sun=sunlight(world);
   float level=smoothstep(2.,49.,world.y);
   vec3 view=normalize(cameraPosition-world);
   if(style>-.1){
    float id=floor(style+.1);
    vec2 uv0=(vec2(mod(id,3.),1.-floor(id/3.))+.001+.998*fract(vMapUv))/vec2(3.,2.);
    vec2 scale=vMapUv/vec2(3.,2.);
    vec3 surface=textureGrad(map,uv0,dFdx(scale),dFdy(scale)).rgb;
    float glass=smoothstep(.006,.062,surface.b-surface.r);
    float reflection=smoothstep(-.48,.45,-view.y+.32*level);
    // Near glass picks up the silhouettes opposite it. Reuse the daylight
    // height map instead of rendering a second pass through the whole city.
    vec3 face=normalize(cross(dFdx(world),dFdy(world)));
    vec3 ray=reflect(-view,face);
    float proximity=1.-smoothstep(23.,102.,length(cameraPosition-world));
    vec3 glint=vec3(.132,.205,.272)*reflection;
    if(glass>.02&&proximity>0.){
      float shade=0.;
      for(int j=1;j<=3;j++){
        float dist=float(j*j)*3.9;
        vec3 probe=world+dist*ray;
        shade=max(shade,(1.-sunlight(probe))*(1.-dist*.006));
      }
      float fresnel=pow(1.-clamp(abs(dot(face,view)),0.,1.),3.);
      glint+=vec3(.107,.142,.16)*fresnel;
      glint=mix(glint,vec3(.019,.034,.056),proximity*.85*shade);
      float spec=max(0.,dot(ray,normalize(vec3(1.,3.,-2.))));
      glint+=vec3(.7,.61,.47)*pow(spec,96.)*proximity;
    }
    surface+=glass*glint;
    if(id>5.5){
      vec2 panel=fract(vMapUv*vec2(8.,16.));
      vec2 edge=abs(panel-.5);
      vec2 aa=min(fwidth(vMapUv)*vec2(8.,16.),vec2(.24))*.51+.001;
      if(id<6.5){
       float strip=1.-smoothstep(.286-aa.x,.286+aa.x,edge.x);
       float lite=1.-smoothstep(.336-aa.y,.336+aa.y,edge.y);
       vec3 stone=mix(vec3(.38,.325,.249),vec3(.75,.686,.537),smoothstep(.11,.86,panel.x));
       vec3 pane=vec3(.025,.055,.08)+glint*.31;
       surface=mix(stone,mix(vec3(.135,.142,.137),pane,lite),strip);
      }else{
       float bar=max(smoothstep(.47-aa.x,.47+aa.x,edge.x),smoothstep(.445-aa.y,.445+aa.y,edge.y));
       float reflected=smoothstep(.04,.96,world.y/235.)+.16*sin(5.7*ray.x+ray.y*12.);
       surface=mix(vec3(.028,.101,.163),vec3(.343,.63,.82),reflected)+.33*glint;
       surface=mix(surface,vec3(.248,.32,.354),.77*bar);
      }
    }
    if(world.y<2.04 && storefront>=0.){
      float shop=mod(id*3.+floor(vMapUv.y*2.+.0005)+floor(storefront),15.);
      if(shop<8.){
       vec2 scroll=vec2(fract(storefront),world.y/2.04);
       vec2 uvShop=(vec2(mod(shop,2.),3.-floor(shop/2.))+.005+.99*scroll)/vec2(2.,4.);
       surface=texture2D(shopMap,uvShop).rgb*1.34;
      }
    }
    diffuseColor.rgb*=surface*(.89+.2*level);
   }else{
    vec2 tileDist=abs(fract(world.xz*.47)-.5);
    float seam=smoothstep(.464,.497,max(tileDist.x,tileDist.y));
    vec3 seed=fract(floor(world.xzx*22.)*.1031);
    seed+=dot(seed,seed.yzx+33.33);
    float grit=fract((seed.x+seed.y)*seed.z);
    float near=1.-smoothstep(15.,78.,length(cameraPosition-world));
    diffuseColor.rgb*=1.-near*(.27*seam+.15*grit);
   }
   diffuseColor.rgb*=solar(sun);
  `,
      )
  }
  const sectors = new Map(),
    meshes = []
  for (const b of blocks) {
    if (b.statue || b.torch) continue
    const key = Math.floor(b.x / 112) + 100 * Math.floor(b.z / 112)
    if (!sectors.has(key)) sectors.set(key, [])
    sectors.get(key).push(b)
  }
  for (const group of sectors.values()) {
    const v = [],
      uv = [],
      tile = [],
      frontage = [],
      color = [],
      ix = []
    function pt(x, y, z, u, w, k, c) {
      v.push(x, y, z)
      uv.push(u, w)
      tile.push(k)
      frontage.push(shopSpan(u))
      color.push(...c)
    }
    for (const b of group) {
      const { p, h } = b,
        kind = tower(b),
        style = cladding(kind, b.style)
      if (kind === 'trade') {
        tradeTower(b, pt, ix, tile.length)
        continue
      }
      const direction = wallWinding(p)
      const shade = 0.9 + 0.14 * Math.sin(27 * b.x + 11 * b.z)
      const shape = []
      // Landmark tops use setbacks; the full ground footprint remains unchanged.
      const tiers = tiersFor(kind)
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length,
          x = p[i],
          z = p[i + 1],
          a = p[j],
          d = p[j + 1],
          len = Math.hypot(x - a, z - d)
        if (len === 0) continue
        const facing = (direction * ((d - z) * 0.45 + (a - x) * 0.89)) / len
        const l = (0.86 + 0.29 * facing) * shade,
          t = Math.max(1, Math.round(len / 1.48)) / 8,
          off = (Math.abs(Math.ceil(b.z)) % 4) * 0.5
        const tint = [l, l * (0.98 - 0.025 * facing), l * (1 - 0.073 * facing)]
        for (let k = 0; k < tiers.length; k++) {
          const [f, sx, sz] = tiers[k],
            n = tile.length
          pt(
            b.x +
              (x - b.x) * sx +
              (kind === 'vanderbilt' ? Math.max(0, f - 0.83) * 12 : 0),
            f * h,
            b.z + (z - b.z) * sz,
            direction < 0 ? 0 : t * (style === 6 ? 1.56 : 1),
            (f * h - 2.04) / 32 + off,
            style,
            tint,
          )
          pt(
            b.x +
              (a - b.x) * sx +
              (kind === 'vanderbilt' ? Math.max(0, f - 0.83) * 12 : 0),
            f * h,
            b.z + (d - b.z) * sz,
            direction < 0 ? t * (style === 6 ? 1.56 : 1) : 0,
            (f * h - 2.04) / 32 + off,
            style,
            tint,
          )
          if (k) ix.push(n - 2, n - 1, n + 1, n - 2, n + 1, n)
        }
        shape.push(new T.Vector2(v[v.length - 6], v[v.length - 4]))
      }
      const n = tile.length
      const faces = T.ShapeUtils.triangulateShape(shape, [])
      for (const p of shape)
        pt(p.x, h, p.y, 0, 0, -1, [
          0.177 + 0.034 * style,
          0.179 + 0.032 * style,
          0.175 + 0.03 * style,
        ])
      for (const f of faces) ix.push(n + f[0], n + f[1], n + f[2])
    }
    const geo = new T.BufferGeometry()
    for (const [k, data, d] of [
      ['position', v, 3],
      ['uv', uv, 2],
      ['tile', tile, 1],
      ['color', color, 3],
    ])
      geo.setAttribute(k, new T.Float32BufferAttribute(data, d))
    geo.setAttribute('frontage', new T.Int8BufferAttribute(frontage, 1))
    geo.setIndex(ix)
    const m = new T.Mesh(geo, mat)
    m.matrixAutoUpdate = false
    geo.computeBoundingSphere()
    scene.add(m)
    meshes.push(m)
  }
  const update = (cam) => {
    for (const m of meshes) {
      const { center, radius } = m.geometry.boundingSphere
      m.visible = center.distanceToSquared(cam.position) < (radius + 835) ** 2
    }
  }
  update.material = mat
  return update
}
