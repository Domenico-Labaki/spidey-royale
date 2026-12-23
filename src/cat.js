import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, PI } = Math
const V = T.Vector3

// Tapered elliptical strands with a moving frame for the swept fringe.
function strand(path, width, depth, steps = 16, ribs = 9, cut = 3) {
  const curve = new T.CatmullRomCurve3(path.map((p) => new V(...p)))
  const v = [],
    ix = [],
    shade = []
  let axis = new V(0, 0, 1)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      o = curve.getPoint(t),
      dir = curve.getTangent(t)
    if (Math.abs(axis.dot(dir)) > 0.985) axis = new V(0, 1, 0)
    const u = new V().crossVectors(dir, axis).normalize()
    axis.crossVectors(u, dir).normalize()
    const size = (0.76 + 0.24 * sin(PI * t)) * (1 - t ** cut)
    for (let j = 0; j < ribs; j++) {
      const a = (j * 2 * PI) / ribs
      const p = o
        .clone()
        .addScaledVector(u, width * size * cos(a))
        .addScaledVector(axis, depth * size * sin(a))
      v.push(...p.toArray())
      const b = (0.86 + 0.14 * cos(7 * a)) * (0.77 + 0.23 * sin(PI * t))
      shade.push(b * 0.95, b * 0.96, b)
      const n = i * ribs + j,
        k = i * ribs + ((j + 1) % ribs)
      if (i) ix.push(n - ribs, n, k, k, k - ribs, n - ribs)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(shade, 3))
  geo.setIndex(ix)
  geo.computeVertexNormals()
  return geo
}

function mount(q, geo, color, roughness = 0.46, metalness = 0.085) {
  const mat = new T.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    vertexColors: !!geo.attributes.color,
    side: T.DoubleSide,
  })
  const m = new T.Mesh(geo, mat)
  q.add(m)
  return m
}

// The skinned CC0 head already includes a connected face and neck. Adjust its
// cheekbones, jaw taper and nose bridge in bind space so the animation stays continuous.
function sculptFace(bones) {
  const skin = bones.Root.parent?.children.find((o) => o.isSkinnedMesh)
  if (!skin || skin.geometry.userData.felicia) return
  const geo = skin.geometry
  geo.userData.felicia = true
  const p = geo.attributes.position
  const gauss = (x) => Math.exp(-x * x)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i) - 1.8282,
      z = p.getZ(i) - 0.051
    if (y < -0.102 || y > 0.143 || z < -0.029) continue
    const focus = T.MathUtils.smoothstep(z, -0.029, 0.062)
    const a = Math.abs(x)
    const cheek = gauss((a - 0.049) / 0.026) * gauss((y - 0.009) / 0.025)
    const nose = gauss(x / 0.022) * gauss(y / 0.027)
    const jaw = gauss((y + 0.058) / 0.029)
    const chin = gauss((y + 0.071) / 0.021) * gauss(x / 0.032)
    const smile = gauss((a - 0.023) / 0.012) * gauss((y + 0.031) / 0.013)
    p.setXYZ(
      i,
      x * (1 + focus * (-0.151 * jaw - 0.12 * nose + 0.031 * cheek)),
      y + 1.8282 + focus * (0.002 * smile + 0.003 * nose + 0.001 * chin),
      z +
        0.051 +
        focus * (0.003 * cheek - 0.004 * nose + 0.002 * chin - 0.0012 * smile),
    )
  }
  p.needsUpdate = true
  geo.computeVertexNormals()
}

function grid(nx, ny, fn) {
  const verts = [],
    indices = [],
    uv = []
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const u = i / nx,
        v = j / ny
      verts.push(...fn(u, v))
      uv.push(u, v)
      if (i && j) {
        const a = j * (nx + 1) + i
        indices.push(a - nx - 2, a - nx - 1, a, a - nx - 2, a, a - 1)
      }
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function lips(head) {
  // The cupid's bow, lip seam, and lower highlight all share a curved smile.
  function coord(u, v) {
    const f = u * 2 - 1,
      q = Math.abs(f),
      w = 1 - q ** 1.85
    const x = 0.027 * f
    const y = -0.0297 + 0.003 * q * q + 0.0013 * f + 0.00062 * cos(f * 5)
    const z = 0.1351 - 0.0159 * q * q
    const m = 0.006 + 0.00132 * sin(q * PI * 2) - 0.00045 * cos(q * PI * 4)
    return [
      x,
      y + v * w * (v > 0 ? m : 0.0096),
      z + w * (0.0017 * sin(PI * Math.abs(v)) - 0.0026 * Math.abs(v) ** 2),
    ]
  }
  const lipstick = mount(
    head,
    grid(38, 12, (u, v) => coord(u, 2 * v - 1)),
    0xbd344a,
    0.39,
    0.035,
  )
  lipstick.material.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec2 lip;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n lip=uv;',
      )
    s.fragmentShader =
      'varying vec2 lip;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        'diffuseColor.rgb*=.59+.56*(1.-lip.y)+.14*sin(lip.x*155.)*sin(3.1415*lip.y); diffuseColor.rgb*=.35+.65*smoothstep(.02,.14,abs(lip.y-.5));',
      )
  }
}

function mask(head, s) {
  const rim = [
    [0, 50, 129],
    [17, 62, 128],
    [42, 67, 121],
    [64, 74, 101],
    [86, 91, 49],
    [81, 49, 78],
    [71, 27, 93],
    [49, 8, 113],
    [30, 15, 119],
    [16, 20, 128],
    [0, 25, 137],
  ]
  const edge = [
    [14, 39, 120],
    [22, 46, 119],
    [36, 52, 117],
    [49, 53, 113],
    [58, 55, 106],
    [53, 43, 110],
    [46, 37, 112],
    [36, 33, 115],
    [26, 33, 117],
    [19, 36, 119],
    [16, 38, 120],
  ]
  const points = (p) =>
    p.map(([x, y, z]) => new V(s * x * 0.001, y * 0.001, z * 0.001))
  const outline = new T.CatmullRomCurve3(points(rim), true, 'catmullrom', 0.12)
  const aperture = new T.CatmullRomCurve3(
    points(edge),
    true,
    'catmullrom',
    0.46,
  )
  const shell = grid(66, 5, (u, v) => {
    const p = aperture.getPoint(u).lerp(outline.getPoint(u), v)
    p.z += 0.0033 * sin(v * PI)
    return p.toArray()
  })
  mount(head, shell, 0x080a12, 0.27, 0.35)
  mount(
    head,
    new T.TubeGeometry(outline, 80, 0.001, 5, true),
    0x191b25,
    0.33,
    0.53,
  )
  mount(head, new T.TubeGeometry(aperture, 48, 0.0011, 5, true), 0x11121a)
}

function eye(head, s) {
  // An almond corneal surface with a gently raised outer corner.
  const lid = (u, v) => {
    const x = 0.014 + 0.042 * u,
      h = sin(u * PI) ** 0.84
    const y = 0.0384 + 0.0094 * u + (0.00615 + s * 0.0003) * h * v
    const z = 0.119 - 0.012 * u + 0.004 * h - 0.001 * v * v
    return [s * x, y, z]
  }
  const cornea = mount(
    head,
    grid(35, 12, (u, v) => lid(u, 2 * v - 1)),
    0xe8f0fa,
    0.28,
    0,
  )
  cornea.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 pupil;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n pupil=uv;',
      )
    shader.fragmentShader =
      'varying vec2 pupil;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        [
          'vec2 delta=(pupil-vec2(.47,.57))*vec2(2.2,.71);',
          'float r=length(delta),theta=atan(delta.y,delta.x);',
          'vec3 iris=mix(vec3(.015,.24,.42),vec3(.04,.58,.79),.35-.47*delta.y+.09*sin(29.*theta)+.115*cos(43.*theta));',
          'iris*=1.-.84*smoothstep(.345,.42,r);',
          'iris=mix(vec3(.005,.009,.018),iris,smoothstep(.193,.238,r));',
          'diffuseColor.rgb=mix(iris,diffuseColor.rgb,smoothstep(.404,.438,r));',
          'diffuseColor.rgb*=mix(.98,.27,smoothstep(.35,1.,pupil.y));',
          'diffuseColor.rgb+=vec3(2.)*(1.-smoothstep(.044,.073,length(delta-vec2(-.105,.152))));',
        ].join('\n'),
      )
  }
  for (const sign of [-1, 1]) {
    const liner = grid(29, 2, (u, v) => {
      const p = lid(u, sign)
      p[1] += sign * (0.0017 + (sign === 1 ? 0.0046 : 0.00075) * u) * v
      p[2] += 0.0005
      return p
    })
    mount(head, liner, 0x130d1c, 0.63, 0.03)
    if (sign === 1) {
      const lashes = []
      for (let j = 0; j < 9; j++) {
        const t = 0.44 + j * 0.063
        const [x, y, z] = lid(t, 1)
        lashes.push(
          strand(
            [
              [x, y, z],
              [x + s * 0.002, y + 0.0038, z + 0.002],
              [x + s * (0.005 + t * 0.002), y + 0.005 + t * 0.002, z + 0.0035],
            ],
            0.0014,
            0.00075,
            5,
            5,
            1.4,
          ),
        )
      }
      mount(head, mergeGeometries(lashes), 0x181322, 0.56, 0.04)
    }
  }
}

// Hair is built in layers from the offset part down toward the shoulder
// blades. Each lock has a root-to-tip coordinate for silk highlights and wind.
function locksGeometry(detail) {
  const locks = []
  const add = (path, w, d, cut = 2.55) => {
    const sides = detail ? 17 : 9,
      n = detail ? 51 : 14
    const geo = strand(path, w, d, n, sides, cut)
    const uv = []
    for (let j = 0; j <= n; j++)
      for (let i = 0; i < sides; i++) uv.push(i / sides, j / n)
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    locks.push(geo)
  }
  // Outer mantle. The back flows in crossing waves of different lengths.
  const count = detail ? 30 : 20
  for (let j = 0; j < count; j++) {
    const u = j / (count - 1),
      a = 0.95 + u * (PI * 2 - 1.9),
      x = sin(a),
      z = cos(a)
    const phase = sin(j * 3.82),
      long = 0.509 + 0.119 * sin(PI * u) + 0.079 * phase
    add(
      [
        [0.023, 0.134, 0.019],
        [0.031 + 0.042 * x, 0.168 + 0.005 * phase, 0.033 * z],
        [0.112 * x, 0.129 + 0.014 * phase, 0.112 * z - 0.01],
        [0.118 * x + 0.011 * phase, 0.042 + 0.016 * phase, 0.117 * z - 0.029],
        [
          0.119 * x + 0.014 * phase,
          -0.063 + 0.022 * cos(j),
          0.115 * z - 0.058 + 0.011 * sin(j),
        ],
        [
          0.152 * x - 0.013,
          -0.177 + 0.028 * phase,
          0.126 * z - 0.121 + 0.013 * phase,
        ],
        [
          0.175 * x - 0.028,
          -0.303 + 0.032 * cos(j),
          0.128 * z - 0.166 + 0.021 * cos(j * 1.8),
        ],
        [
          0.187 * x + 0.014 * phase,
          -long * 0.731,
          0.125 * z - 0.177 + 0.037 * sin(j),
        ],
        [
          0.192 * x + 0.047 * phase + 0.018,
          -long * 0.901,
          0.098 * z - 0.201 + 0.043 * sin(j),
        ],
        [
          0.211 * x + 0.045 * phase + 0.015,
          -long,
          0.076 * z - 0.222 + 0.049 * sin(j),
        ],
      ],
      0.044 + 0.005 * phase,
      0.035,
      2.75,
    )
  }
  // A large asymmetric sweep across the forehead, with progressively
  // smaller parts breaking away to follow the cheek.
  for (let j = 0; j < 9; j++) {
    const t = (j + 0.25 * sin(j * 2.1)) / 8
    add(
      [
        [0.036, 0.135, 0.046 - 0.028 * t],
        [0.015 + 0.015 * t, 0.136 + 0.045 * t, 0.115 - 0.055 * t],
        [-0.023 - 0.051 * t, 0.099 + 0.07 * t, 0.139 - 0.048 * t],
        [-0.073 - 0.041 * t, 0.055 + 0.058 * t, 0.127 - 0.068 * t],
        [-0.101 - 0.048 * t, 0.011 + 0.024 * t, 0.09 - 0.067 * t],
        [-0.084 - 0.054 * t, -0.061, 0.061 - 0.071 * t],
        [-0.066 - 0.071 * t, -0.12 - 0.105 * t, 0.115 - 0.107 * t],
        [-0.072 - 0.073 * t, -0.179 - 0.11 * t, 0.125 - 0.103 * t],
        [
          -0.095 - 0.063 * t,
          -0.221 - 0.104 * t + 0.021 * sin(j),
          0.133 - 0.093 * t,
        ],
      ],
      0.027 + 0.004 * sin(j),
      0.023 + 0.008 * sin(j * 3),
      2.1,
    )
  }
  for (let j = 0; j < 6; j++) {
    const t = (j + 0.24 * sin(j * 2.1)) / 5
    add(
      [
        [0.034, 0.124, 0.044],
        [0.057, 0.138 + 0.033 * t, 0.096 - 0.051 * t],
        [0.089 + 0.025 * t, 0.082 + 0.053 * t, 0.097 - 0.032 * t],
        [0.107 + 0.02 * t, 0.016, 0.063 - 0.065 * t],
        [0.082 + 0.042 * t, -0.052, 0.061 - 0.09 * t],
        [0.069 + 0.074 * t, -0.127 - 0.074 * t, 0.107 - 0.144 * t],
        [0.076 + 0.073 * t, -0.19 - 0.087 * t, 0.128 - 0.174 * t],
        [
          0.093 + 0.076 * t,
          -0.227 - 0.122 * t + 0.019 * sin(j * 2),
          0.128 - 0.2 * t,
        ],
      ],
      0.022,
      0.025,
      2.05,
    )
  }
  if (detail)
    for (const s of [-1, 1])
      for (let i = 0; i < 8; i++) {
        const j = i * 0.003
        add(
          [
            [s * 0.07, 0.122, 0.053],
            [s * (0.117 + j), 0.065, 0.023 - j],
            [s * (0.117 + 0.5 * j), -0.117, 0.01 - j * 4],
            [s * 0.208, -0.285, -0.09 - j * 3],
            [s * (0.24 - j * 2), -0.331 - j * 3, -0.19],
          ],
          0.004,
          0.003,
          1.4,
        )
      }
  if (detail) {
    for (let j = 0; j < 8; j++) {
      const f = j / 8,
        r = 0.0007 + 0.0012 * sin(PI * f)
      add(
        [
          [0.033, 0.136, 0.082],
          [0.007, 0.128 + 0.047 * f, 0.137 - 0.06 * f],
          [-0.047, 0.094 + 0.054 * f, 0.148 - 0.042 * f],
          [-0.105, 0.036 + 0.054 * f, 0.117 - 0.062 * f],
          [-0.122, -0.034 + 0.042 * f, 0.053],
        ],
        r,
        r * 0.89,
        2.1,
      )
    }
  }
  return mergeGeometries(locks)
}
function silverHair(head, geometry) {
  const hair = mount(head, geometry, 0xe6edff, 0.39, 0.19)
  const material = hair.material
  const time = { value: 0 },
    speed = { value: 0 }
  hair.material.onBeforeCompile = (s) => {
    s.uniforms.hairTime = time
    s.uniforms.hairLift = speed
    s.vertexShader =
      'varying vec2 silk;uniform float hairTime;uniform float hairLift;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        [
          '#include <begin_vertex>',
          'silk=uv;float w=smoothstep(.012,.48,-position.y);',
          'float t=hairTime*1.86+position.y*13.+position.x*6.;',
          'transformed.x+=w*(.014+.03*hairLift)*sin(t);',
          'transformed.z-=w*(.015*sin(t*.55)+.315*hairLift);',
          'transformed.y+=w*(.011*cos(t)+.24*hairLift);',
        ].join('\n'),
      )
    s.fragmentShader =
      'varying vec2 silk;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        [
          '#include <color_fragment>',
          'float strand=6.28318*silk.x+sin(5.*silk.y)*.074;',
          'float grain=.045*cos(strand*41.)+.035*cos(strand*34.);',
          'float shine=.92+.1*cos(strand*5.)+.06*sin(strand*13.)+grain;',
          'diffuseColor.rgb*=shine*mix(vec3(.55,.6,.76),vec3(.98,1.03,1.14),smoothstep(.04,.38,silk.y));',
        ].join('\n'),
      )
  }
  const update = (p, t) => {
    time.value = t
    speed.value = Math.min(1, Math.hypot(p.vx, p.vz) / 36)
  }
  update.dispose = () => material.dispose()
  return update
}

// Only the hair uniforms vary per fighter. The dense static meshes and
// their materials can be shared by portraits, players and their echoes.
const outfits = new Map()
export function catGear(bones, detail) {
  sculptFace(bones)
  if (!outfits.has(detail)) {
    const parts = {}
    for (const name of ['head', 'hand_l', 'hand_r', 'spine_03']) {
      parts[name] = new T.Group()
      parts[name].position.copy(bones[name].position)
    }
    buildGear(parts, detail)
    outfits.set(detail, { parts, locks: locksGeometry(detail) })
  }
  const { parts, locks } = outfits.get(detail)
  for (const [name, group] of Object.entries(parts))
    for (const part of group.children) bones[name].add(part.clone())
  return silverHair(bones.head, locks)
}
function buildGear(bones, detail) {
  const head = bones.head,
    fur = []
  lips(head)
  for (const s of [-1, 1]) {
    mask(head, s)
    eye(head, s)
    // Sculpt along the neckline rather than hanging a strip in front of it.
    const edge = [
      [s * 0.018, 0.222, 0.132],
      [s * 0.049, 0.264, 0.107],
      [s * 0.078, 0.312, 0.073],
      [s * 0.099, 0.347, 0.023],
      [s * 0.081, 0.351, -0.061],
      [s * 0.025, 0.346, -0.084],
    ]
    fur.push(strand(edge, 0.036, 0.031, 15, 12, 5))
    const neckline = new T.CatmullRomCurve3(edge.map((p) => new V(...p)))
    const tufts = detail ? 104 : 22
    for (let j = 0; j < tufts; j++) {
      const t = j / tufts,
        o = neckline.getPoint(t)
      const r = 0.017 + 0.009 * cos(j * 8.4)
      fur.push(
        strand(
          [
            o.toArray(),
            [o.x + s * r * 0.6, o.y + 0.01, o.z + 0.014],
            [
              o.x + s * (r + 0.018 + 0.009 * sin(j * 11)),
              o.y + 0.014 + 0.011 * cos(j * 4.455),
              o.z + 0.023 + 0.016 * sin(j * 0.86),
            ],
          ],
          0.019,
          0.019,
          5,
          7,
          1.8,
        ),
      )
    }
    // Blend tuft normals with their underlying collar surface, creating a soft
    // diffuse edge while preserving the outer silhouette.
    for (const g of fur.slice(-tufts)) {
      const normal = g.attributes.normal,
        pos = g.attributes.position
      const root = new V()
      for (let i = 0; i < 7; i++) root.add(new V().fromBufferAttribute(pos, i))
      root.multiplyScalar(1 / 7)
      for (let i = 0; i < pos.count; i++) {
        const n = new V().fromBufferAttribute(normal, i)
        const outward = new V()
          .fromBufferAttribute(pos, i)
          .sub(root)
          .normalize()
        if (n.dot(outward) < 0) n.negate()
        const smooth = n.lerp(outward, 0.76).normalize()
        normal.setXYZ(i, smooth.x, smooth.y, smooth.z)
      }
    }
    const hand = bones[s === 1 ? 'hand_l' : 'hand_r']
    const wrist = [],
      dir = hand.position.clone().normalize(),
      h = new V(0, 0, 1).cross(dir).normalize(),
      k = dir.clone().cross(h).normalize()
    const point = (a, r, z) =>
      h
        .clone()
        .multiplyScalar(cos(a) * r)
        .addScaledVector(k, sin(a) * r)
        .addScaledVector(dir, z)
        .toArray()
    for (let j = 0; j < 23; j++) {
      const a = (j / 23) * 2 * PI
      wrist.push(
        strand(
          [
            point(a, 0.025, -0.072),
            point(a, 0.052, -0.041),
            point(
              a + 0.08,
              0.068 + 0.013 * cos(j * 2),
              0.006 + 0.026 * sin(j * 4),
            ),
          ],
          0.019,
          0.022,
          6,
          7,
          2.35,
        ),
      )
    }
    mount(hand, mergeGeometries(wrist), 0xf4f8ff)
  }
  mount(bones.spine_03, mergeGeometries(fur), 0xf7fbff, 0.55, 0.05)
  const pull = mount(
    bones.spine_03,
    new T.TorusGeometry(0.02, 0.0034, 8, 32),
    0xc4c9d0,
    0.25,
    0.74,
  )
  pull.position.set(0, 0.207, 0.153)
  mount(
    bones.spine_03,
    new T.BoxGeometry(0.011, 0.021, 0.014),
    0xd1d2d6,
    0.21,
    0.75,
  ).position.set(0, 0.229, 0.151)
}
